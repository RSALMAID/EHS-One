-- EHS One · 0060 · V1 comercial, Etapa 11: Plano de ação
-- 1. Situação muda só pelos botões: iniciar, enviar para validação, validar (concluir), devolver, cancelar e reabrir (com motivo).
--    Concluir exige evidência (foto ou texto) e quem valida não pode ser o responsável. Concluída ou cancelada fica travada.
-- 2. Prazo só muda com motivo, e cada reprogramação fica no histórico.
-- 3. Eficácia: data de verificação (30 dias depois de concluir); se não for eficaz, nasce uma ação nova ligada.
-- 4. Plano: situação calculada pelas ações (fecha sozinho quando todas terminam).
-- 5. Origens das ações novas: eventos, checklists e inventário de riscos (PGR).
-- Não apaga dados. Pode rodar mais de uma vez. Precisa do 0059 rodado antes.
begin;
set local client_min_messages = warning;
do $guarda$
begin
  if to_regprocedure('public.concluir_evento(uuid, text)') is null then raise exception 'Rode antes o 0059_v1_eventos.sql.'; end if;
end
$guarda$;

alter table public.actions
  add column if not exists submitted_at timestamptz,
  add column if not exists validated_at timestamptz,
  add column if not exists validated_by uuid references auth.users(id) on delete set null,
  add column if not exists return_reason text,
  add column if not exists cancel_reason text,
  add column if not exists reopened_at timestamptz,
  add column if not exists reopen_reason text,
  add column if not exists due_original date,
  add column if not exists due_changes integer not null default 0,
  add column if not exists efficacy_due date,
  add column if not exists followup_of uuid references public.actions(id) on delete set null;

create table if not exists public.action_due_changes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  action_id uuid not null references public.actions(id) on delete cascade,
  old_due date,
  new_due date not null,
  reason text not null,
  changed_by uuid default auth.uid() references auth.users(id) on delete set null,
  changed_at timestamptz not null default now()
);
create index if not exists action_due_changes_idx on public.action_due_changes(action_id, changed_at);
alter table public.action_due_changes enable row level security;
drop policy if exists action_due_changes_select on public.action_due_changes;
create policy action_due_changes_select on public.action_due_changes for select
  using (public.is_staff(organization_id) or exists (select 1 from public.actions x where x.id = action_id and public.owns_worker(x.responsible_id)));
drop policy if exists action_due_changes_estado_empresa on public.action_due_changes;
create policy action_due_changes_estado_empresa on public.action_due_changes as restrictive for select to authenticated
  using (organization_id in (select public.orgs_com_modulo('acoes')) or (select public.is_platform_admin()));
revoke all on public.action_due_changes from anon, authenticated;
grant select on public.action_due_changes to authenticated;
drop trigger if exists action_due_changes_audit on public.action_due_changes;
create trigger action_due_changes_audit after insert or update or delete on public.action_due_changes
  for each row execute function public.audit_row();

create or replace function public.acao_rpc_ativo() returns boolean language sql stable as $$
  select coalesce(current_setting('ehs.acao_rpc', true), '') = '1';
$$;

create or replace function public.acao_gestao(p_org uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role(p_org, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[]);
$$;

-- Regras da ação (gravadas pelo banco)
create or replace function public.actions_fluxo_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.origin::text not in ('ocorrencia', 'inspecao', 'pgr') then
      raise exception 'A ação nasce de um evento, de um checklist ou do inventário de riscos (PGR).';
    end if;
    if not public.acao_rpc_ativo() then
      new.status := 'aberta'; new.closed_at := null; new.submitted_at := null; new.validated_at := null; new.validated_by := null;
      new.return_reason := null; new.cancel_reason := null; new.reopened_at := null; new.reopen_reason := null;
      new.due_changes := 0; new.efficacy_due := null; new.efficacy_result := null; new.efficacy_notes := null;
      new.efficacy_checked_at := null; new.efficacy_checked_by := null;
    end if;
    new.due_original := new.due_date;
    return new;
  end if;
  if public.acao_rpc_ativo() or auth.uid() is null then return new; end if;
  if old.status::text in ('concluida', 'cancelada') then
    raise exception 'Ação concluída ou cancelada não muda. Para mudar, reabra a ação.';
  end if;
  if (new.status, new.closed_at, new.submitted_at, new.validated_at, new.validated_by, new.return_reason, new.cancel_reason,
      new.reopened_at, new.reopen_reason, new.due_original, new.due_changes, new.efficacy_due, new.efficacy_result,
      new.efficacy_notes, new.efficacy_checked_at, new.efficacy_checked_by, new.followup_of, new.origin, new.origin_ref)
     is distinct from (old.status, old.closed_at, old.submitted_at, old.validated_at, old.validated_by, old.return_reason,
      old.cancel_reason, old.reopened_at, old.reopen_reason, old.due_original, old.due_changes, old.efficacy_due,
      old.efficacy_result, old.efficacy_notes, old.efficacy_checked_at, old.efficacy_checked_by, old.followup_of, old.origin, old.origin_ref) then
    raise exception 'A situação da ação muda pelos botões da tela (iniciar, enviar, validar, devolver, cancelar ou reabrir).';
  end if;
  if new.due_date is distinct from old.due_date and old.due_date is not null then
    raise exception 'Para mudar o prazo, use "Reprogramar prazo" e informe o motivo.';
  end if;
  if old.due_date is null and new.due_date is not null then new.due_original := new.due_date; end if;
  return new;
end $$;
drop trigger if exists actions_aa_fluxo on public.actions;
create trigger actions_aa_fluxo before insert or update on public.actions for each row execute function public.actions_fluxo_guard();

-- Evidência: só com a ação aberta; apagar só antes de concluir
create or replace function public.action_evidence_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare st text;
begin
  if public.acao_rpc_ativo() or auth.uid() is null then return case when tg_op = 'DELETE' then old else new end; end if;
  select status::text into st from public.actions where id = case when tg_op = 'DELETE' then old.action_id else new.action_id end;
  if st in ('concluida', 'cancelada') then raise exception 'Ação concluída ou cancelada não muda. Para mudar, reabra a ação.'; end if;
  if tg_op = 'INSERT' and length(trim(coalesce(new.note, ''))) = 0 and new.file_path is null then
    raise exception 'A evidência precisa de uma foto, um arquivo ou um texto.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
drop trigger if exists action_evidences_fluxo on public.action_evidences;
create trigger action_evidences_fluxo before insert or update or delete on public.action_evidences
  for each row execute function public.action_evidence_guard();

-- Situação do plano calculada pelas ações
create or replace function public.recalcular_plano(p_plan uuid) returns void
language plpgsql security definer set search_path = public as $$
declare total int; fim int; feitas int; andando int; novo text;
begin
  if p_plan is null then return; end if;
  select count(*), count(*) filter (where status::text in ('concluida', 'cancelada')), count(*) filter (where status::text = 'concluida'),
         count(*) filter (where status::text in ('em_andamento', 'aguardando_validacao') or submitted_at is not null)
    into total, fim, feitas, andando from public.actions where plan_id = p_plan;
  novo := case when total > 0 and fim = total and feitas > 0 then 'concluido'
               when total > 0 and fim = total then 'cancelado'
               when andando > 0 or fim > 0 then 'em_andamento'
               else 'aberto' end;
  perform set_config('ehs.acao_rpc', '1', true);
  update public.action_plans set status = novo::public.plan_status where id = p_plan and status::text is distinct from novo;
  perform set_config('ehs.acao_rpc', '', true);
end $$;

create or replace function public.actions_plano_sync() returns trigger
language plpgsql security definer set search_path = public as $$
declare rpc text := current_setting('ehs.acao_rpc', true);
begin
  if tg_op = 'INSERT' then
    perform public.recalcular_plano(new.plan_id);
  elsif tg_op = 'DELETE' then
    perform public.recalcular_plano(old.plan_id);
  else
    perform public.recalcular_plano(old.plan_id);
    if new.plan_id is distinct from old.plan_id then perform public.recalcular_plano(new.plan_id); end if;
  end if;
  perform set_config('ehs.acao_rpc', coalesce(rpc, ''), true);
  return null;
end $$;
drop trigger if exists actions_plano_sync on public.actions;
create trigger actions_plano_sync after insert or update or delete on public.actions for each row execute function public.actions_plano_sync();

create or replace function public.action_plans_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.origin::text not in ('ocorrencia', 'inspecao', 'pgr') then
      raise exception 'O plano nasce de eventos, de checklists ou do inventário de riscos (PGR).';
    end if;
    new.status := 'aberto';
  elsif not public.acao_rpc_ativo() and auth.uid() is not null and new.status is distinct from old.status then
    raise exception 'A situação do plano é calculada pelas ações.';
  end if;
  return new;
end $$;
drop trigger if exists action_plans_guard on public.action_plans;
create trigger action_plans_guard before insert or update on public.action_plans for each row execute function public.action_plans_guard();

-- Carrega a ação para uma mudança, conferindo empresa e situação
create or replace function public.acao_carregar(p_id uuid, p_de text[]) returns public.actions
language plpgsql security definer set search_path = public as $$
declare a public.actions;
begin
  select * into a from public.actions where id = p_id for update;
  if not found or not public.is_member(a.organization_id) then raise exception 'Ação não encontrada.'; end if;
  if not (a.status::text = any (p_de)) then raise exception 'Esta ação não pode ir para essa situação agora.'; end if;
  return a;
end $$;

create or replace function public.acao_tem_evidencia(p_id uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.action_evidences where action_id = p_id and (file_path is not null or length(trim(coalesce(note, ''))) > 0));
$$;

create or replace function public.iniciar_acao(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a public.actions;
begin
  a := public.acao_carregar(p_id, array['aberta']);
  if not (public.acao_gestao(a.organization_id) or public.owns_worker(a.responsible_id)) then raise exception 'Sem permissão para iniciar esta ação.'; end if;
  perform set_config('ehs.acao_rpc', '1', true);
  update public.actions set status = 'em_andamento' where id = p_id;
  perform set_config('ehs.acao_rpc', '', true);
end $$;

-- Enviar para validação: responsável ou gestão, sempre com evidência
create or replace function public.submit_action(p_id uuid, p_note text default null) returns boolean
language plpgsql security definer set search_path = public as $$
declare a public.actions;
begin
  a := public.acao_carregar(p_id, array['aberta', 'em_andamento']);
  if not (public.acao_gestao(a.organization_id) or public.owns_worker(a.responsible_id)) then raise exception 'Sem permissão para enviar esta ação.'; end if;
  if length(trim(coalesce(p_note, ''))) > 0 then
    insert into public.action_evidences (organization_id, action_id, note) values (a.organization_id, a.id, trim(p_note));
  end if;
  if not public.acao_tem_evidencia(p_id) then raise exception 'Anexe uma evidência (foto ou texto do que foi feito) antes de enviar.'; end if;
  perform set_config('ehs.acao_rpc', '1', true);
  update public.actions set status = 'aguardando_validacao', submitted_at = now(), return_reason = null where id = p_id;
  perform set_config('ehs.acao_rpc', '', true);
  return true;
end $$;

-- Validar (concluir): gestão, nunca o próprio responsável, sempre com evidência
create or replace function public.validar_acao(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a public.actions;
begin
  a := public.acao_carregar(p_id, array['aberta', 'em_andamento', 'aguardando_validacao']);
  if not public.acao_gestao(a.organization_id) then raise exception 'Quem valida: proprietário, Profissional EHS ou gestor.'; end if;
  if a.responsible_id is not null and public.owns_worker(a.responsible_id) then raise exception 'O responsável não valida a própria ação.'; end if;
  if not public.acao_tem_evidencia(p_id) then raise exception 'Sem evidência não há conclusão: anexe uma foto ou um texto do que foi feito.'; end if;
  perform set_config('ehs.acao_rpc', '1', true);
  update public.actions set status = 'concluida', closed_at = now(), validated_at = now(), validated_by = auth.uid(),
    efficacy_due = (now() at time zone 'America/Sao_Paulo')::date + 30 where id = p_id;
  perform set_config('ehs.acao_rpc', '', true);
end $$;

create or replace function public.devolver_acao(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare a public.actions;
begin
  a := public.acao_carregar(p_id, array['aguardando_validacao']);
  if not public.acao_gestao(a.organization_id) then raise exception 'Quem devolve: proprietário, Profissional EHS ou gestor.'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo da devolução.'; end if;
  perform set_config('ehs.acao_rpc', '1', true);
  update public.actions set status = 'em_andamento', return_reason = trim(p_motivo) where id = p_id;
  perform set_config('ehs.acao_rpc', '', true);
end $$;

create or replace function public.cancelar_acao(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare a public.actions;
begin
  a := public.acao_carregar(p_id, array['aberta', 'em_andamento', 'aguardando_validacao']);
  if not public.acao_gestao(a.organization_id) then raise exception 'Quem cancela: proprietário, Profissional EHS ou gestor.'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo do cancelamento.'; end if;
  perform set_config('ehs.acao_rpc', '1', true);
  update public.actions set status = 'cancelada', closed_at = now(), cancel_reason = trim(p_motivo) where id = p_id;
  perform set_config('ehs.acao_rpc', '', true);
end $$;

create or replace function public.reabrir_acao(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare a public.actions;
begin
  a := public.acao_carregar(p_id, array['concluida', 'cancelada']);
  if not public.has_role(a.organization_id, array['proprietario', 'admin_ehs']::public.member_role[]) then
    raise exception 'Quem reabre: proprietário ou Profissional EHS.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo da reabertura.'; end if;
  perform set_config('ehs.acao_rpc', '1', true);
  update public.actions set status = 'em_andamento', closed_at = null, validated_at = null, validated_by = null, cancel_reason = null,
    efficacy_due = null, efficacy_result = null, efficacy_notes = null, efficacy_checked_at = null, efficacy_checked_by = null,
    reopened_at = now(), reopen_reason = trim(p_motivo)
  where id = p_id;
  perform set_config('ehs.acao_rpc', '', true);
end $$;

-- Reprogramar prazo: gestão, com motivo; fica no histórico
create or replace function public.reprogramar_acao(p_id uuid, p_prazo date, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare a public.actions;
begin
  a := public.acao_carregar(p_id, array['aberta', 'em_andamento', 'aguardando_validacao']);
  if not public.acao_gestao(a.organization_id) then raise exception 'Quem reprograma: proprietário, Profissional EHS ou gestor.'; end if;
  if p_prazo is null then raise exception 'Informe o novo prazo.'; end if;
  if p_prazo is not distinct from a.due_date then raise exception 'O novo prazo é igual ao atual.'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo da mudança de prazo.'; end if;
  insert into public.action_due_changes (organization_id, action_id, old_due, new_due, reason)
    values (a.organization_id, a.id, a.due_date, p_prazo, trim(p_motivo));
  perform set_config('ehs.acao_rpc', '1', true);
  update public.actions set due_date = p_prazo, due_changes = due_changes + 1, due_original = coalesce(due_original, a.due_date, p_prazo)
  where id = p_id;
  perform set_config('ehs.acao_rpc', '', true);
end $$;

-- Eficácia: não eficaz gera ação nova ligada (mesmo plano e origem)
create or replace function public.avaliar_eficacia(p_id uuid, p_resultado text, p_obs text, p_nova_acao text default null, p_prazo date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare a public.actions; novo uuid;
begin
  a := public.acao_carregar(p_id, array['concluida']);
  if not public.acao_gestao(a.organization_id) then raise exception 'Quem avalia a eficácia: proprietário, Profissional EHS ou gestor.'; end if;
  if a.efficacy_result is not null then raise exception 'A eficácia desta ação já foi avaliada.'; end if;
  if p_resultado not in ('eficaz', 'nao_eficaz') then raise exception 'Escolha eficaz ou não eficaz.'; end if;
  if length(trim(coalesce(p_obs, ''))) < 3 then raise exception 'Conte como a eficácia foi verificada.'; end if;
  if p_resultado = 'nao_eficaz' and length(trim(coalesce(p_nova_acao, ''))) < 3 then
    raise exception 'Ação não eficaz: descreva a nova ação.';
  end if;
  perform set_config('ehs.acao_rpc', '1', true);
  update public.actions set efficacy_result = p_resultado, efficacy_notes = trim(p_obs), efficacy_checked_at = now(),
    efficacy_checked_by = auth.uid() where id = p_id;
  if p_resultado = 'nao_eficaz' then
    insert into public.actions (organization_id, plan_id, origin, origin_ref, problem, action, responsible_id, due_date, followup_of)
    values (a.organization_id, a.plan_id, a.origin, a.origin_ref, 'Não eficaz: ' || a.problem, trim(p_nova_acao), a.responsible_id, p_prazo, a.id)
    returning id into novo;
  end if;
  perform set_config('ehs.acao_rpc', '', true);
  return novo;
end $$;

-- Planos atuais: recalcula a situação uma vez
do $r$
declare p uuid;
begin
  for p in select id from public.action_plans loop perform public.recalcular_plano(p); end loop;
end
$r$;

revoke all on function public.acao_carregar(uuid, text[]), public.recalcular_plano(uuid) from public, anon, authenticated;
revoke all on function public.iniciar_acao(uuid), public.submit_action(uuid, text), public.validar_acao(uuid),
  public.devolver_acao(uuid, text), public.cancelar_acao(uuid, text), public.reabrir_acao(uuid, text),
  public.reprogramar_acao(uuid, date, text), public.avaliar_eficacia(uuid, text, text, text, date),
  public.acao_tem_evidencia(uuid), public.acao_gestao(uuid) from public, anon;
grant execute on function public.iniciar_acao(uuid), public.submit_action(uuid, text), public.validar_acao(uuid),
  public.devolver_acao(uuid, text), public.cancelar_acao(uuid, text), public.reabrir_acao(uuid, text),
  public.reprogramar_acao(uuid, date, text), public.avaliar_eficacia(uuid, text, text, text, date),
  public.acao_tem_evidencia(uuid), public.acao_gestao(uuid), public.acao_rpc_ativo() to authenticated;

notify pgrst, 'reload schema';
commit;
