-- EHS One · 0057 · V1 comercial, Etapa 8: APR
-- 1. Fluxo: Rascunho → Em revisão → Aprovada → Em execução → Encerrada; também Cancelada (com motivo) e Expirada.
-- 2. Validade em horas definida pela empresa (padrão 24 h, contadas do início da vigência).
-- 3. Etapa da APR ligada ao risco do PGR; APR usa o tamanho da matriz da empresa.
-- 4. EPIs do cadastro da empresa contam como EPI da APR.
-- Não apaga nada. Pode rodar mais de uma vez. Precisa do 0056 rodado antes.
begin;
set local client_min_messages = warning;
do $guarda$
begin
  if to_regclass('public.ppe_risks') is null then raise exception 'Rode antes o 0056_v1_epi.sql.'; end if;
end
$guarda$;

alter type public.apr_status add value if not exists 'em_execucao';
alter type public.apr_status add value if not exists 'cancelada';
alter type public.apr_status add value if not exists 'expirada';

-- Validade da APR por empresa
create table if not exists public.apr_settings (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  validity_hours smallint not null default 24 check (validity_hours between 1 and 720),
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.apr_settings enable row level security;
drop policy if exists apr_settings_select on public.apr_settings;
create policy apr_settings_select on public.apr_settings for select using (public.is_member(organization_id));
drop policy if exists apr_settings_write on public.apr_settings;
create policy apr_settings_write on public.apr_settings
  using (public.has_role(organization_id, array['proprietario', 'admin_ehs']::public.member_role[]))
  with check (public.has_role(organization_id, array['proprietario', 'admin_ehs']::public.member_role[]));
revoke all on public.apr_settings from anon, authenticated;
grant select, insert, update on public.apr_settings to authenticated;
drop trigger if exists apr_settings_audit on public.apr_settings;
create trigger apr_settings_audit after insert or update or delete on public.apr_settings
  for each row execute function public.audit_row('organization_id');
drop trigger if exists apr_settings_estado_empresa on public.apr_settings;
create trigger apr_settings_estado_empresa before insert or update or delete on public.apr_settings
  for each row execute function public.guard_org_write('apr_pt');

create or replace function public.apr_validade_horas(p_org uuid) returns integer
language sql stable security definer set search_path = public as $$
  select coalesce((select validity_hours from public.apr_settings where organization_id = p_org), 24)::integer;
$$;

alter table public.aprs
  add column if not exists matrix_size smallint not null default 5 check (matrix_size between 3 and 5),
  add column if not exists expires_at timestamptz,
  add column if not exists started_at timestamptz,
  add column if not exists started_by uuid references auth.users(id) on delete set null,
  add column if not exists ended_at timestamptz,
  add column if not exists ended_by uuid references auth.users(id) on delete set null,
  add column if not exists end_reason text;
alter table public.apr_steps add column if not exists risk_id uuid references public.risks(id) on delete set null;
create index if not exists apr_steps_risk_idx on public.apr_steps(risk_id) where risk_id is not null;

-- Quem conduz a APR (iniciar, encerrar, cancelar)
create or replace function public.apr_pode_conduzir(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.aprs a where a.id = p_id and (
    public.has_role(a.organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[])
    or a.created_by = auth.uid() or public.can_finalize_apr(p_id)
    or exists (select 1 from public.task_signatures s where s.apr_id = p_id
               and s.role in ('emitente', 'responsavel') and public.owns_worker(s.worker_id))));
$$;

create or replace function public.apr_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare n smallint;
begin
  if tg_op = 'INSERT' then
    new.revision := 0; new.revision_reason := null; new.revision_answers := null;
    n := public.matriz_tamanho(new.organization_id);
    new.matrix_size := n; new.matrix_version := format('empresa_%sx%s', n, n);
    new.expires_at := null; new.started_at := null; new.started_by := null;
    new.ended_at := null; new.ended_by := null; new.end_reason := null;
    return new;
  end if;
  if not public.apr_rpc_ativo() then
    if new.status is distinct from old.status and not (
         (old.status::text in ('rascunho', 'reprovada') and new.status::text = 'aguardando_aprovacao')
         or (old.status::text = 'aguardando_aprovacao' and new.status::text = 'rascunho')) then
      raise exception 'A situação da APR muda pelos botões do fluxo (finalizar, iniciar, encerrar, cancelar ou nova revisão).';
    end if;
    if old.status::text not in ('rascunho', 'reprovada') and
       (new.title, new.description, new.sector_id, new.location, new.planned_on, new.window_start, new.window_end,
        new.equipment_tag, new.simultaneous_activities, new.interfaces, new.matrix_version, new.blocos)
       is distinct from
       (old.title, old.description, old.sector_id, old.location, old.planned_on, old.window_start, old.window_end,
        old.equipment_tag, old.simultaneous_activities, old.interfaces, old.matrix_version, old.blocos) then
      raise exception 'APR fora do rascunho não muda: volte para rascunho ou abra uma nova revisão.';
    end if;
    if old.revision > 0 and
       (new.title, new.description, new.sector_id, new.location, new.equipment_tag, new.blocos -> 'geral')
       is distinct from
       (old.title, old.description, old.sector_id, old.location, old.equipment_tag, old.blocos -> 'geral') then
      raise exception 'A aba Geral não muda em uma nova versão: é a mesma atividade.';
    end if;
    if (new.revision, new.revision_reason, new.revision_answers, new.reviewed_by, new.reviewed_at, new.matrix_size,
        new.expires_at, new.started_at, new.started_by, new.ended_at, new.ended_by, new.end_reason)
       is distinct from (old.revision, old.revision_reason, old.revision_answers, old.reviewed_by, old.reviewed_at, old.matrix_size,
        old.expires_at, old.started_at, old.started_by, old.ended_at, old.ended_by, old.end_reason) then
      raise exception 'Revisão, validade, início e encerramento só mudam pelos botões do fluxo.';
    end if;
  end if;
  if new.status::text = 'aguardando_aprovacao' and old.status::text is distinct from 'aguardando_aprovacao'
     and exists (select 1 from public.apr_steps where apr_id = new.id and validation_status = 'afetada') then
    raise exception 'Há etapas marcadas como afetadas pela revisão. Revise cada uma antes de enviar.';
  end if;
  return new;
end $$;

create or replace function public.apr_step_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare st text; apr uuid; o uuid; tam smallint;
begin
  apr := case when tg_op = 'DELETE' then old.apr_id else new.apr_id end;
  select status::text, matrix_size into st, tam from public.aprs where id = apr;
  if not public.apr_rpc_ativo() then
    if st not in ('rascunho', 'reprovada') then
      raise exception 'APR fora do rascunho não muda: volte para rascunho ou abra uma nova revisão.';
    end if;
    if tg_op = 'INSERT' then
      new.validation_status := 'pendente';
    elsif tg_op = 'UPDATE' then
      if (new.step, new.hazard, new.harm, new.exposed, new.controls, new.additional_controls, new.implement_owner_id,
          new.verify_owner_id, new.evidence_before_start, new.severity, new.probability, new.residual_severity,
          new.residual_probability, new.stop_condition, new.position, new.risk_id)
         is distinct from
         (old.step, old.hazard, old.harm, old.exposed, old.controls, old.additional_controls, old.implement_owner_id,
          old.verify_owner_id, old.evidence_before_start, old.severity, old.probability, old.residual_severity,
          old.residual_probability, old.stop_condition, old.position, old.risk_id) then
        new.validation_status := 'pendente';
      elsif new.validation_status is distinct from old.validation_status then
        raise exception 'A situação da validação da etapa muda pela aprovação.';
      end if;
    end if;
  end if;
  if tg_op <> 'DELETE' then
    if greatest(new.severity, new.probability, coalesce(new.residual_severity, 1), coalesce(new.residual_probability, 1)) > coalesce(tam, 5) then
      raise exception 'Esta APR usa a matriz %x% da empresa: severidade e probabilidade vão de 1 a %.', tam, tam, tam;
    end if;
    foreach o in array array[new.implement_owner_id, new.verify_owner_id] loop
      if o is not null and (select organization_id from public.workers where id = o) is distinct from new.organization_id then
        raise exception 'registro de outra empresa';
      end if;
    end loop;
    if new.risk_id is not null and (select organization_id from public.risks where id = new.risk_id) is distinct from new.organization_id then
      raise exception 'registro de outra empresa';
    end if;
    return new;
  end if;
  return old;
end $$;

-- Pendências da APR (corrige o acréscimo à lista) e aceita EPIs do cadastro (blocos.epis.cadastro)
create or replace function public.apr_blocos_falta(p_id uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare a public.aprs; b jsonb; f text[] := '{}'; k text; v jsonb;
begin
  select * into a from public.aprs where id = p_id;
  if not found then return 'APR não encontrada.'; end if;
  b := a.blocos;
  if length(trim(coalesce(a.title, ''))) = 0 then f := f || 'tarefa'::text; end if;
  if length(trim(coalesce(a.description, ''))) = 0 then f := f || 'operação a realizar'::text; end if;
  if length(trim(coalesce(a.location, ''))) = 0 then f := f || 'localização técnica'::text; end if;
  if length(trim(coalesce(b #>> '{geral,posto_emergencia}', ''))) = 0 then f := f || 'posto de emergência'::text; end if;
  foreach k in array array['aptidao', 'treinamento', 'escopo'] loop
    if b #>> array['limitacoes', k] is distinct from 'true' then f := f || ('condições pessoais (' || k || ') precisa estar como Sim'); end if;
  end loop;
  if length(coalesce(b #>> '{ambiente,condicao}', '')) = 0 then f := f || 'condição do tempo'::text; end if;
  if b #>> '{ambiente,existe_risco}' is null then f := f || 'risco pelo tempo (Sim ou Não)'::text;
  elsif b #>> '{ambiente,existe_risco}' = 'true' and length(trim(coalesce(b #>> '{ambiente,medidas}', ''))) = 0 then
    f := f || 'medidas para o risco do tempo'::text;
  end if;
  foreach k in array array['altura','eletrico','quente','confinado','movel','carga','quimico','mecanico',
                           'escavacao','ruido_calor','ergonomia','biologico','outros'] loop
    v := b -> 'perigos' -> k;
    if v is null or v ->> 'presente' is null then f := f || ('perigo ' || k || ' sem resposta'); continue; end if;
    if v ->> 'presente' <> 'true' then continue; end if;
    if k = 'outros' then
      if length(trim(coalesce(v ->> 'descricao', ''))) = 0 or length(trim(coalesce(v ->> 'risco_texto', ''))) = 0
         or length(trim(coalesce(v ->> 'controle_texto', ''))) = 0 then f := f || 'outros perigos incompleto'::text; end if;
    else
      if coalesce(jsonb_array_length(v -> 'riscos'), 0) = 0 and length(trim(coalesce(v ->> 'outro_risco', ''))) = 0 then
        f := f || ('perigo ' || k || ' sem risco'); end if;
      if coalesce(jsonb_array_length(v -> 'controles'), 0) = 0 and length(trim(coalesce(v ->> 'outro_controle', ''))) = 0 then
        f := f || ('perigo ' || k || ' sem controle'); end if;
    end if;
  end loop;
  if not (coalesce((b #>> '{epis,nenhum}') = 'true', false)
          or coalesce(jsonb_typeof(b #> '{epis,selecionados}') = 'array' and jsonb_array_length(b #> '{epis,selecionados}') > 0, false)
          or coalesce(jsonb_typeof(b #> '{epis,cadastro}') = 'array' and jsonb_array_length(b #> '{epis,cadastro}') > 0, false)
          or length(trim(coalesce(b #>> '{epis,outros}', ''))) > 0) then
    f := f || 'EPI específico (ou "não requer")'::text;
  end if;
  if b #>> '{energias,precisa}' is null then f := f || 'bloqueios (Sim ou Não)'::text;
  elsif b #>> '{energias,precisa}' = 'true' then
    if length(trim(coalesce(b #>> '{energias,fonte}', ''))) = 0 then f := f || 'energia ou equipamento a bloquear'::text; end if;
    if b #>> '{energias,executado}' is distinct from 'true' then f := f || 'bloqueio ainda não executado'::text; end if;
    if b #>> '{energias,residual}' is null then f := f || 'energia remanescente (Sim ou Não)'::text;
    elsif b #>> '{energias,residual}' = 'true' and length(trim(coalesce(b #>> '{energias,residual_descricao}', ''))) = 0 then
      f := f || 'como a energia remanescente foi controlada'::text;
    end if;
  end if;
  return array_to_string(f, '; ');
end $$;

create or replace function public.finalize_apr(p_id uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare a public.aprs; falta text; sig_emit uuid; sig_resp uuid; snap jsonb; rev integer; ate timestamptz;
begin
  select * into a from public.aprs where id = p_id for update;
  if not found then raise exception 'APR não encontrada.'; end if;
  select worker_id into sig_emit from public.task_signatures
    where apr_id = p_id and role = 'emitente' and signed_at is not null order by signed_at limit 1;
  select worker_id into sig_resp from public.task_signatures
    where apr_id = p_id and role = 'responsavel' and signed_at is not null and worker_id is distinct from sig_emit
    order by signed_at limit 1;
  if not public.can_finalize_apr(p_id) then
    raise exception 'Sem permissão para finalizar esta APR. Quem finaliza: o Emissor ou o Responsável que assinaram, ou quem tem a permissão "Aprovar e finalizar APR" (Administração › Permissões).';
  end if;
  if a.status::text not in ('rascunho', 'reprovada', 'aguardando_aprovacao') then
    raise exception 'Só APR em rascunho ou em revisão pode ser finalizada.';
  end if;
  falta := public.apr_blocos_falta(p_id);
  if length(falta) > 0 then raise exception 'Falta antes de finalizar: %.', falta; end if;
  if sig_emit is null then raise exception 'Falta a assinatura do Emissor.'; end if;
  if sig_resp is null then raise exception 'Falta a assinatura do Responsável pela atividade (uma pessoa diferente do Emissor).'; end if;
  ate := coalesce(a.window_start, now()) + make_interval(hours => public.apr_validade_horas(a.organization_id));
  if ate <= now() then
    raise exception 'O início da vigência mais a validade da APR (% h) já passou. Ajuste o início da vigência antes de finalizar.',
      public.apr_validade_horas(a.organization_id);
  end if;
  perform set_config('ehs.apr_rpc', '1', true);
  update public.apr_steps set validation_status = 'validada' where apr_id = p_id;
  rev := a.revision + 1;
  update public.aprs set status = 'aprovada', reviewed_by = auth.uid(), reviewed_at = now(),
    review_notes = null, revision = rev, revision_reason = null, revision_answers = null,
    expires_at = ate, started_at = null, started_by = null, ended_at = null, ended_by = null, end_reason = null
  where id = p_id;
  snap := public.apr_snapshot(p_id);
  insert into public.apr_revisions (organization_id, apr_id, revision, snapshot, reason, questions, approved_by, hash)
  values (a.organization_id, p_id, rev, snap,
          coalesce(a.revision_reason, case when rev = 1 then 'Finalização (Emissor e Responsável)' else 'Nova versão finalizada' end),
          a.revision_answers, auth.uid(), encode(sha256(convert_to(snap::text, 'UTF8')), 'hex'));
  perform set_config('ehs.apr_rpc', '', true);
  return rev;
end $$;

-- Enviar para revisão (aguardando as assinaturas) e voltar para rascunho
create or replace function public.enviar_apr(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a public.aprs; falta text;
begin
  select * into a from public.aprs where id = p_id for update;
  if not found or not public.apr_pode_conduzir(p_id) then raise exception 'Sem permissão para enviar esta APR.'; end if;
  if a.status::text not in ('rascunho', 'reprovada') then raise exception 'Só APR em rascunho vai para revisão.'; end if;
  falta := public.apr_blocos_falta(p_id);
  if length(falta) > 0 then raise exception 'Falta antes de enviar: %.', falta; end if;
  perform set_config('ehs.apr_rpc', '1', true);
  update public.aprs set status = 'aguardando_aprovacao' where id = p_id;
  perform set_config('ehs.apr_rpc', '', true);
end $$;

create or replace function public.voltar_apr_rascunho(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a public.aprs;
begin
  select * into a from public.aprs where id = p_id for update;
  if not found or not public.apr_pode_conduzir(p_id) then raise exception 'Sem permissão para alterar esta APR.'; end if;
  if a.status::text <> 'aguardando_aprovacao' then raise exception 'Só APR em revisão volta para rascunho.'; end if;
  perform set_config('ehs.apr_rpc', '1', true);
  update public.aprs set status = 'rascunho' where id = p_id;
  perform set_config('ehs.apr_rpc', '', true);
end $$;

create or replace function public.iniciar_apr(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a public.aprs;
begin
  select * into a from public.aprs where id = p_id for update;
  if not found or not public.apr_pode_conduzir(p_id) then raise exception 'Sem permissão para iniciar esta APR.'; end if;
  if a.status::text <> 'aprovada' then raise exception 'Só APR aprovada pode ser iniciada.'; end if;
  if a.expires_at <= now() then raise exception 'Esta APR expirou: abra uma nova versão.'; end if;
  if a.window_start > now() then
    raise exception 'A vigência desta APR começa em %.', to_char(a.window_start at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI');
  end if;
  if exists (select 1 from public.task_signatures where apr_id = p_id and signed_at is null) then
    raise exception 'Toda a equipe da lista precisa assinar (confirmar a APR) antes de iniciar.';
  end if;
  perform set_config('ehs.apr_rpc', '1', true);
  update public.aprs set status = 'em_execucao', started_at = now(), started_by = auth.uid() where id = p_id;
  perform set_config('ehs.apr_rpc', '', true);
end $$;

create or replace function public.cancelar_apr(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare a public.aprs;
begin
  select * into a from public.aprs where id = p_id for update;
  if not found or not public.apr_pode_conduzir(p_id) then raise exception 'Sem permissão para cancelar esta APR.'; end if;
  if a.status::text not in ('rascunho', 'reprovada', 'aguardando_aprovacao', 'aprovada', 'em_execucao') then
    raise exception 'Esta APR já terminou e não pode ser cancelada.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo do cancelamento.'; end if;
  if exists (select 1 from public.work_permits where apr_id = p_id and status = 'liberada') then
    raise exception 'Há PT liberada ligada a esta APR: encerre ou cancele a PT antes.';
  end if;
  perform set_config('ehs.apr_rpc', '1', true);
  update public.aprs set status = 'cancelada', ended_at = now(), ended_by = auth.uid(), end_reason = trim(p_motivo) where id = p_id;
  perform set_config('ehs.apr_rpc', '', true);
end $$;

-- Encerrar = entrega da tarefa
create or replace function public.deliver_apr(p_id uuid, p_local_seguro boolean, p_area_limpa boolean, p_recebido_por text)
returns void language plpgsql security definer set search_path = public as $$
declare a public.aprs;
begin
  select * into a from public.aprs where id = p_id for update;
  if not found or not public.apr_pode_conduzir(p_id) then raise exception 'Sem permissão para entregar esta tarefa.'; end if;
  if a.status::text not in ('aprovada', 'em_execucao') then raise exception 'Só APR aprovada ou em execução pode ser encerrada.'; end if;
  if a.expires_at <= now() then raise exception 'Esta APR expirou: abra uma nova versão.'; end if;
  if p_local_seguro is distinct from true then raise exception 'Só entregue a tarefa com o local em condição segura.'; end if;
  if p_area_limpa is distinct from true then raise exception 'Só entregue a tarefa com a área limpa.'; end if;
  if length(trim(coalesce(p_recebido_por, ''))) = 0 then raise exception 'Informe quem recebeu a tarefa.'; end if;
  if exists (select 1 from public.work_permits where apr_id = p_id and status = 'liberada') then
    raise exception 'Há PT liberada ligada a esta APR: encerre a PT antes.';
  end if;
  perform set_config('ehs.apr_rpc', '1', true);
  update public.aprs set status = 'encerrada', ended_at = now(), ended_by = auth.uid(),
    end_reason = 'Tarefa entregue a ' || trim(p_recebido_por),
    blocos = blocos || jsonb_build_object('entrega', jsonb_build_object(
      'local_seguro', true, 'area_limpa', true, 'recebido_por', trim(p_recebido_por), 'entregue_por', auth.uid(), 'em', now()))
  where id = p_id;
  perform set_config('ehs.apr_rpc', '', true);
end $$;

-- Marca como Expirada as APRs com a validade vencida (chamada pelas telas)
create or replace function public.expirar_aprs(p_org uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer := 0;
begin
  if not public.is_member(p_org) then return 0; end if;
  begin
    perform set_config('ehs.apr_rpc', '1', true);
    update public.aprs set status = 'expirada', ended_at = expires_at,
      end_reason = format('Validade de %s h vencida', round(extract(epoch from expires_at - coalesce(window_start, reviewed_at)) / 3600))
    where organization_id = p_org and status::text in ('aprovada', 'em_execucao') and expires_at <= now();
    get diagnostics n = row_count;
    perform set_config('ehs.apr_rpc', '', true);
  exception when others then
    perform set_config('ehs.apr_rpc', '', true);
    return 0;
  end;
  return n;
end $$;

create or replace function public.start_apr_revision(p_id uuid, p_reason text, p_answers jsonb, p_affected uuid[] default '{}')
returns integer language plpgsql security definer set search_path = public as $$
declare a public.aprs; k text; snap jsonb;
begin
  select * into a from public.aprs where id = p_id for update;
  if not found then raise exception 'APR não encontrada.'; end if;
  if not (public.has_role(a.organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[])
          or a.created_by = auth.uid()) then
    raise exception 'Sem permissão para revisar esta APR.';
  end if;
  if a.status::text not in ('aprovada', 'em_execucao', 'expirada') then
    raise exception 'Só APR aprovada, em execução ou expirada pode ganhar nova revisão.';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then raise exception 'Informe o motivo da revisão.'; end if;
  foreach k in array array['escopo_local', 'equipamento_equipe', 'atividade_simultanea', 'controle_nao_confirmado'] loop
    if jsonb_typeof(p_answers->k->'resposta') is distinct from 'boolean' then
      raise exception 'Responda todas as perguntas da revisão.';
    end if;
    if (p_answers->k->>'resposta')::boolean and length(trim(coalesce(p_answers->k->>'justificativa', ''))) = 0 then
      raise exception 'Toda resposta "sim" precisa de justificativa.';
    end if;
  end loop;
  if exists (select 1 from unnest(p_affected) x where not exists (
               select 1 from public.apr_steps e where e.id = x and e.apr_id = p_id)) then
    raise exception 'Etapa afetada não pertence a esta APR.';
  end if;
  perform set_config('ehs.apr_rpc', '1', true);
  if not exists (select 1 from public.apr_revisions where apr_id = p_id) then
    snap := public.apr_snapshot(p_id);
    insert into public.apr_revisions (organization_id, apr_id, revision, snapshot, reason, approved_by, approved_at, hash)
    values (a.organization_id, p_id, greatest(a.revision, 1), snap,
            'Versão aprovada antes do controle de revisões', a.reviewed_by, coalesce(a.reviewed_at, now()),
            encode(sha256(convert_to(snap::text, 'UTF8')), 'hex'));
    update public.aprs set revision = greatest(a.revision, 1) where id = p_id;
  end if;
  perform public.apr_reset_assinaturas(p_id, greatest(a.revision, 1));
  update public.apr_steps set validation_status = case when id = any(p_affected) then 'afetada' else 'pendente' end
  where apr_id = p_id;
  update public.aprs set status = 'rascunho', revision_reason = trim(p_reason), revision_answers = p_answers,
    expires_at = null, started_at = null, started_by = null, ended_at = null, ended_by = null, end_reason = null
  where id = p_id;
  perform set_config('ehs.apr_rpc', '', true);
  return (select revision from public.aprs where id = p_id) + 1;
end $$;

-- PT: APR ligada precisa estar aprovada ou em execução, e dentro da validade
create or replace function public.issue_permit(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare w public.work_permits; apr public.aprs;
begin
  select * into w from public.work_permits where id = p_id for update;
  if not found or not public.is_member(w.organization_id) then raise exception 'PT não encontrada.'; end if;
  if not public.can_issue_permit(p_id) then
    raise exception 'Sem permissão para liberar PT. Quem libera: proprietário, administrador EHS ou quem tem a permissão "Emitir e liberar PT" (Administração › Permissões).';
  end if;
  if w.status <> 'solicitada' then raise exception 'Só PT solicitada pode ser liberada.'; end if;
  if w.valid_until <= now() then raise exception 'O fim desta PT já passou. Crie uma PT nova ou ajuste o fim antes de liberar.'; end if;
  if exists (select 1 from public.permit_checks where permit_id = p_id and answer is null) then
    raise exception 'Responda todo o checklist antes de liberar.';
  end if;
  if exists (select 1 from public.permit_checks where permit_id = p_id and answer = 'nao') then
    raise exception 'Há itens do checklist com "Não". Corrija a condição antes de liberar.';
  end if;
  if not exists (select 1 from public.task_signatures where permit_id = p_id) then raise exception 'Inclua quem vai executar o serviço.'; end if;
  if exists (select 1 from public.task_signatures where permit_id = p_id and signed_at is null) then
    raise exception 'Todos os participantes precisam assinar antes da liberação.';
  end if;
  if w.apr_id is not null then
    select * into apr from public.aprs where id = w.apr_id;
    if apr.id is null or apr.status::text not in ('aprovada', 'em_execucao') then
      raise exception 'A APR ligada a esta PT precisa estar aprovada ou em execução para liberar.';
    end if;
    if apr.expires_at <= now() then raise exception 'A APR ligada a esta PT expirou: abra uma nova versão da APR.'; end if;
  end if;
  perform set_config('ehs.pt_rpc', '1', true);
  update public.work_permits set status = 'liberada', issued_by = auth.uid(), issued_at = now(), apr_revision = apr.revision
  where id = p_id;
  perform set_config('ehs.pt_rpc', '', true);
end $$;

-- Consulta pública (QR): situações novas; empresa suspensa ou cancelada não mostra nada
create or replace function public.apr_public_view(p_token uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare l public.apr_public_links; a public.aprs; r public.apr_revisions; b jsonb; situacao text;
begin
  select * into l from public.apr_public_links where token = p_token and enabled;
  if not found then return null; end if;
  select * into a from public.aprs where id = l.apr_id;
  if (select status from public.organizations where id = a.organization_id) in ('suspenso', 'cancelado') then return null; end if;
  select * into r from public.apr_revisions where apr_id = l.apr_id order by revision desc limit 1;
  if r.apr_id is null then return null; end if;
  b := coalesce(r.snapshot -> 'blocos', '{}'::jsonb);
  situacao := case
    when a.status::text in ('encerrada', 'cancelada', 'expirada') then a.status::text
    when a.status::text in ('aprovada', 'em_execucao') and a.expires_at <= now() then 'expirada'
    when a.status::text in ('aprovada', 'em_execucao') and a.revision = r.revision then 'vigente'
    else 'nova_versao' end;
  return jsonb_build_object(
    'empresa', (select o.name from public.organizations o where o.id = a.organization_id),
    'numero', a.number,
    'tarefa', r.snapshot #>> '{cabecalho,title}',
    'operacao', r.snapshot #>> '{cabecalho,description}',
    'setor', r.snapshot #>> '{cabecalho,sector}',
    'local', r.snapshot #>> '{cabecalho,location}',
    'equipamento', r.snapshot #>> '{cabecalho,equipment_tag}',
    'inicio', r.snapshot #>> '{cabecalho,window_start}',
    'valida_ate', a.expires_at,
    'versao', r.revision,
    'finalizada_em', r.approved_at,
    'codigo', left(r.hash, 16),
    'situacao', situacao,
    'entregue_em', case when a.status::text = 'encerrada' then a.blocos #>> '{entrega,em}' end,
    'posto_emergencia', b #>> '{geral,posto_emergencia}',
    'perigos', coalesce((select jsonb_object_agg(k, jsonb_build_object(
          'riscos', coalesce(v -> 'riscos', '[]'::jsonb), 'outro_risco', v ->> 'outro_risco',
          'controles', coalesce(v -> 'controles', '[]'::jsonb), 'outro_controle', v ->> 'outro_controle',
          'descricao', v ->> 'descricao', 'risco_texto', v ->> 'risco_texto', 'controle_texto', v ->> 'controle_texto'))
        from jsonb_each(coalesce(b -> 'perigos', '{}'::jsonb)) as p(k, v)
        where jsonb_typeof(v) = 'object' and v ->> 'presente' = 'true'), '{}'::jsonb),
    'epis', jsonb_build_object('nenhum', coalesce((b #>> '{epis,nenhum}') = 'true', false),
          'selecionados', coalesce(b #> '{epis,selecionados}', '[]'::jsonb), 'outros', b #>> '{epis,outros}',
          'cadastro', coalesce((select jsonb_agg(jsonb_build_object('nome', e ->> 'nome', 'ca', e ->> 'ca'))
            from jsonb_array_elements(case when jsonb_typeof(b #> '{epis,cadastro}') = 'array' then b #> '{epis,cadastro}' else '[]'::jsonb end) e),
            '[]'::jsonb)),
    'bloqueio', jsonb_build_object('precisa', (b #>> '{energias,precisa}') = 'true',
          'fonte', b #>> '{energias,fonte}', 'executado', (b #>> '{energias,executado}') = 'true'),
    'assinaturas', coalesce((select jsonb_agg(jsonb_build_object(
          'nome', public.nome_curto(s ->> 'nome'), 'papel', s ->> 'papel', 'assinada_em', s ->> 'assinada_em'))
        from jsonb_array_elements(coalesce(r.snapshot -> 'assinaturas', '[]'::jsonb)) s
        where s ->> 'assinada_em' is not null), '[]'::jsonb));
end $$;

revoke all on function public.apr_pode_conduzir(uuid), public.enviar_apr(uuid), public.voltar_apr_rascunho(uuid),
  public.iniciar_apr(uuid), public.cancelar_apr(uuid, text), public.expirar_aprs(uuid), public.apr_validade_horas(uuid) from public, anon;
grant execute on function public.apr_pode_conduzir(uuid), public.enviar_apr(uuid), public.voltar_apr_rascunho(uuid),
  public.iniciar_apr(uuid), public.cancelar_apr(uuid, text), public.expirar_aprs(uuid), public.apr_validade_horas(uuid) to authenticated;
grant execute on function public.apr_public_view(uuid) to anon, authenticated;
grant execute on function public.apr_blocos_falta(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
