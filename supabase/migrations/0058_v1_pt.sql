-- EHS One · 0058 · V1 comercial, Etapa 9: PT
-- 1. Situações novas: Suspensa (com motivo; checklist conferido de novo para retomar) e Expirada (fim passou sem encerrar).
-- 2. APR obrigatória para liberar: aprovada ou em execução, dentro da validade; a PT não passa da validade da APR.
-- 3. Medições de gás (O2, LIE, H2S, CO) em espaço confinado e trabalho a quente; vigia obrigatório em espaço confinado.
-- 4. Encerramento com checklist e quem recebeu; quem suspendeu, encerrou ou cancelou fica registrado.
-- Não apaga nada. Pode rodar mais de uma vez. Precisa do 0057 rodado antes.
begin;
set local client_min_messages = warning;
do $guarda$
begin
  if to_regprocedure('public.iniciar_apr(uuid)') is null then raise exception 'Rode antes o 0057_v1_apr.sql.'; end if;
end
$guarda$;

alter type public.permit_status add value if not exists 'suspensa';
alter type public.permit_status add value if not exists 'expirada';

alter table public.work_permits
  add column if not exists suspended_at timestamptz,
  add column if not exists suspended_by uuid references auth.users(id) on delete set null,
  add column if not exists suspend_reason text,
  add column if not exists closed_by uuid references auth.users(id) on delete set null,
  add column if not exists closing_checks jsonb,
  add column if not exists received_by text;

-- Medições de gás: registro imutável
create table if not exists public.permit_gas_readings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  permit_id uuid not null references public.work_permits(id) on delete cascade,
  measured_at timestamptz not null default now(),
  measured_by uuid default auth.uid() references auth.users(id) on delete set null,
  instrument text,
  o2 numeric(4,1) not null check (o2 between 0 and 100),
  lel numeric(4,1) not null check (lel between 0 and 100),
  h2s numeric(6,1) check (h2s >= 0),
  co numeric(6,1) check (co >= 0),
  within_limits boolean not null default false
);
create index if not exists permit_gas_readings_idx on public.permit_gas_readings(permit_id, measured_at desc);
alter table public.permit_gas_readings enable row level security;
drop policy if exists permit_gas_select on public.permit_gas_readings;
create policy permit_gas_select on public.permit_gas_readings for select using (public.is_member(organization_id));
drop policy if exists permit_gas_estado_empresa on public.permit_gas_readings;
create policy permit_gas_estado_empresa on public.permit_gas_readings as restrictive for select to authenticated
  using (organization_id in (select public.orgs_com_modulo('apr_pt')) or (select public.is_platform_admin()));
drop policy if exists permit_gas_insert on public.permit_gas_readings;
create policy permit_gas_insert on public.permit_gas_readings for insert with check (public.is_member(organization_id));
revoke all on public.permit_gas_readings from anon, authenticated;
grant select, insert on public.permit_gas_readings to authenticated;

-- Limites padrão (requerem validação local pelo responsável técnico)
create or replace function public.pt_gas_ok(o2 numeric, lel numeric, h2s numeric, co numeric) returns boolean
language sql immutable as $$
  select o2 between 19.5 and 23.0 and lel < 10 and coalesce(h2s, 0) < 8 and coalesce(co, 0) < 39;
$$;

create or replace function public.permit_gas_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare w public.work_permits;
begin
  select * into w from public.work_permits where id = new.permit_id;
  if w.id is null or w.organization_id is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
  if w.status::text not in ('solicitada', 'liberada', 'suspensa') then raise exception 'PT encerrada não recebe medição.'; end if;
  new.measured_at := clock_timestamp(); new.measured_by := auth.uid();
  new.within_limits := public.pt_gas_ok(new.o2, new.lel, new.h2s, new.co);
  return new;
end $$;
drop trigger if exists permit_gas_check on public.permit_gas_readings;
create trigger permit_gas_check before insert on public.permit_gas_readings for each row execute function public.permit_gas_check();
drop trigger if exists permit_gas_estado_empresa on public.permit_gas_readings;
create trigger permit_gas_estado_empresa before insert or update or delete on public.permit_gas_readings
  for each row execute function public.guard_org_write('apr_pt');
drop trigger if exists permit_gas_audit on public.permit_gas_readings;
create trigger permit_gas_audit after insert or update or delete on public.permit_gas_readings
  for each row execute function public.audit_row();

create or replace function public.permit_status_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.pt_rpc_ativo() then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_op = 'INSERT' then
    new.status := 'solicitada'; new.issued_by := null; new.issued_at := null; new.closed_at := null; new.apr_revision := null;
    new.suspended_at := null; new.suspended_by := null; new.suspend_reason := null;
    new.closed_by := null; new.closing_checks := null; new.received_by := null;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if auth.uid() is not null and old.status::text <> 'solicitada' then
      raise exception 'PT liberada, encerrada ou cancelada não pode ser apagada: ela é registro.';
    end if;
    return old;
  end if;
  if (new.status, new.issued_by, new.issued_at, new.closed_at, new.apr_revision, new.suspended_at, new.suspended_by,
      new.suspend_reason, new.closed_by, new.closing_checks, new.received_by)
     is distinct from (old.status, old.issued_by, old.issued_at, old.closed_at, old.apr_revision, old.suspended_at, old.suspended_by,
      old.suspend_reason, old.closed_by, old.closing_checks, old.received_by) then
    raise exception 'Liberar, suspender, encerrar ou cancelar a PT é feito pelos botões da tela.';
  end if;
  if old.status::text <> 'solicitada' then
    raise exception 'PT liberada, encerrada ou cancelada não muda. Para mudar, use "Criar nova versão".';
  end if;
  return new;
end $$;

-- Suspensa: o checklist volta a ser respondido antes de retomar
create or replace function public.permit_child_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare pid uuid; st text;
begin
  if public.pt_rpc_ativo() then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_op = 'DELETE' and auth.uid() is null then return old; end if;
  pid := case when tg_op = 'DELETE' then old.permit_id else new.permit_id end;
  if pid is null then return case when tg_op = 'DELETE' then old else new end; end if;
  select status::text into st from public.work_permits where id = pid;
  if st is not null and st <> 'solicitada' then
    if tg_table_name = 'task_signatures' and tg_op = 'UPDATE' then
      if old.signed_at is null and new.signed_at is not null
         and (new.permit_id, new.worker_id, new.role) is not distinct from (old.permit_id, old.worker_id, old.role) then
        return new;
      end if;
    end if;
    if tg_table_name = 'permit_checks' and tg_op = 'UPDATE' and st = 'suspensa' then
      if (new.permit_id, new.position, new.question) is not distinct from (old.permit_id, old.position, old.question) then
        return new;
      end if;
    end if;
    raise exception 'PT liberada, encerrada ou cancelada não muda. Para mudar, use "Criar nova versão".';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;

-- Condições para liberar ou retomar (texto vazio = pode)
create or replace function public.pt_falta_liberar(p_id uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare w public.work_permits; a public.aprs; g public.permit_gas_readings;
begin
  select * into w from public.work_permits where id = p_id;
  if w.valid_until <= now() then return 'O fim desta PT já passou. Crie uma PT nova ou ajuste o fim antes de liberar.'; end if;
  if w.apr_id is null then return 'Toda PT precisa de uma APR ligada (aprovada ou em execução).'; end if;
  if exists (select 1 from public.permit_checks where permit_id = p_id and answer is null) then return 'Responda todo o checklist antes de liberar.'; end if;
  if exists (select 1 from public.permit_checks where permit_id = p_id and answer = 'nao') then
    return 'Há itens do checklist com "Não". Corrija a condição antes de liberar.';
  end if;
  if not exists (select 1 from public.task_signatures where permit_id = p_id) then return 'Inclua quem vai executar o serviço.'; end if;
  if exists (select 1 from public.task_signatures where permit_id = p_id and signed_at is null) then
    return 'Todos os participantes precisam assinar antes da liberação.';
  end if;
  if w.kind::text = 'espaco_confinado' and not exists (select 1 from public.task_signatures where permit_id = p_id and role = 'vigia') then
    return 'Espaço confinado exige vigia na equipe.';
  end if;
  select * into a from public.aprs where id = w.apr_id;
  if a.status::text not in ('aprovada', 'em_execucao') then
    return 'A APR ligada a esta PT precisa estar aprovada ou em execução para liberar.';
  end if;
  if a.expires_at <= now() then return 'A APR ligada a esta PT expirou: abra uma nova versão da APR.'; end if;
  if a.expires_at < w.valid_until then
    return format('O fim da PT passa da validade da APR (%s). Ajuste o fim da PT.',
      to_char(a.expires_at at time zone 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI'));
  end if;
  if w.kind::text in ('espaco_confinado', 'quente') then
    select * into g from public.permit_gas_readings where permit_id = p_id order by measured_at desc limit 1;
    if g.id is null or g.measured_at < now() - interval '60 minutes' then
      return 'Registre a medição de gás (feita há no máximo 60 minutos) antes de liberar.';
    end if;
    if not g.within_limits then return 'A última medição de gás está fora dos limites. Não libere: ventile e meça de novo.'; end if;
  end if;
  return '';
end $$;

create or replace function public.issue_permit(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare w public.work_permits; falta text;
begin
  select * into w from public.work_permits where id = p_id for update;
  if not found or not public.is_member(w.organization_id) then raise exception 'PT não encontrada.'; end if;
  if not public.can_issue_permit(p_id) then
    raise exception 'Sem permissão para liberar PT. Quem libera: proprietário, administrador EHS ou quem tem a permissão "Emitir e liberar PT" (Administração › Permissões).';
  end if;
  if w.status::text <> 'solicitada' then raise exception 'Só PT solicitada pode ser liberada.'; end if;
  falta := public.pt_falta_liberar(p_id);
  if falta <> '' then raise exception '%', falta; end if;
  perform set_config('ehs.pt_rpc', '1', true);
  update public.work_permits set status = 'liberada', issued_by = auth.uid(), issued_at = now(),
    apr_revision = (select revision from public.aprs where id = w.apr_id)
  where id = p_id;
  perform set_config('ehs.pt_rpc', '', true);
end $$;

-- Quem para o serviço: equipe da PT, quem libera e a gestão
create or replace function public.pt_pode_parar(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.work_permits w where w.id = p_id and (
    public.has_role(w.organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[])
    or public.can_issue_permit(p_id) or w.issued_by = auth.uid() or w.requested_by = auth.uid()
    or exists (select 1 from public.task_signatures s where s.permit_id = p_id and public.owns_worker(s.worker_id))));
$$;

create or replace function public.suspender_pt(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare w public.work_permits;
begin
  select * into w from public.work_permits where id = p_id for update;
  if not found or not public.pt_pode_parar(p_id) then raise exception 'Sem permissão para suspender esta PT.'; end if;
  if w.status::text <> 'liberada' then raise exception 'Só PT liberada pode ser suspensa.'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo da suspensão.'; end if;
  perform set_config('ehs.pt_rpc', '1', true);
  update public.permit_checks set answer = null where permit_id = p_id;
  update public.work_permits set status = 'suspensa', suspended_at = now(), suspended_by = auth.uid(), suspend_reason = trim(p_motivo)
  where id = p_id;
  perform set_config('ehs.pt_rpc', '', true);
end $$;

create or replace function public.retomar_pt(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare w public.work_permits; falta text;
begin
  select * into w from public.work_permits where id = p_id for update;
  if not found or not public.can_issue_permit(p_id) then
    raise exception 'Sem permissão para retomar a PT. Quem retoma: quem pode liberar PT.';
  end if;
  if w.status::text <> 'suspensa' then raise exception 'Só PT suspensa pode ser retomada.'; end if;
  falta := public.pt_falta_liberar(p_id);
  if falta <> '' then raise exception '%', falta; end if;
  perform set_config('ehs.pt_rpc', '1', true);
  update public.work_permits set status = 'liberada', suspended_at = null, suspended_by = null,
    closing_notes = concat_ws(' · ', nullif(trim(closing_notes), ''),
      format('Suspensa em %s (%s), retomada em %s', to_char(w.suspended_at at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'),
        w.suspend_reason, to_char(now() at time zone 'America/Sao_Paulo', 'DD/MM HH24:MI'))),
    suspend_reason = null
  where id = p_id;
  perform set_config('ehs.pt_rpc', '', true);
end $$;

-- Encerrar com checklist de encerramento; cancelar com motivo
create or replace function public.encerrar_pt(p_id uuid, p_checks jsonb, p_recebido_por text, p_notes text default null) returns void
language plpgsql security definer set search_path = public as $$
declare w public.work_permits; k text;
begin
  select * into w from public.work_permits where id = p_id for update;
  if not found or not public.is_member(w.organization_id) then raise exception 'PT não encontrada.'; end if;
  if not (public.has_role(w.organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[])
          or public.can_issue_permit(p_id) or w.issued_by = auth.uid()) then
    raise exception 'Sem permissão para encerrar esta PT.';
  end if;
  if w.status::text not in ('liberada', 'suspensa') then raise exception 'Só PT liberada ou suspensa pode ser encerrada.'; end if;
  foreach k in array array['area_liberada', 'ferramentas_retiradas', 'bloqueios_removidos', 'equipe_avisada'] loop
    if coalesce(p_checks ->> k, '') <> 'true' then raise exception 'Confirme todo o checklist de encerramento.'; end if;
  end loop;
  if length(trim(coalesce(p_recebido_por, ''))) = 0 then raise exception 'Informe quem recebeu a área.'; end if;
  perform set_config('ehs.pt_rpc', '1', true);
  update public.work_permits set status = 'encerrada', closed_at = now(), closed_by = auth.uid(),
    closing_checks = p_checks, received_by = trim(p_recebido_por),
    closing_notes = concat_ws(' · ', nullif(trim(closing_notes), ''), nullif(trim(coalesce(p_notes, '')), ''))
  where id = p_id;
  perform set_config('ehs.pt_rpc', '', true);
end $$;

create or replace function public.close_permit(p_id uuid, p_cancel boolean, p_notes text) returns void
language plpgsql security definer set search_path = public as $$
declare w public.work_permits;
begin
  select * into w from public.work_permits where id = p_id for update;
  if not found or not public.is_member(w.organization_id) then raise exception 'PT não encontrada.'; end if;
  if not coalesce(p_cancel, false) then raise exception 'Para encerrar, use "Encerrar" com o checklist de encerramento.'; end if;
  if not (public.has_role(w.organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[])
          or public.can_issue_permit(p_id) or w.issued_by = auth.uid()
          or (w.requested_by = auth.uid() and w.status::text = 'solicitada')) then
    raise exception 'Sem permissão para encerrar ou cancelar esta PT.';
  end if;
  if w.status::text not in ('solicitada', 'liberada', 'suspensa') then raise exception 'Só PT solicitada, liberada ou suspensa pode ser cancelada.'; end if;
  if length(trim(coalesce(p_notes, ''))) < 3 then raise exception 'Informe o motivo do cancelamento.'; end if;
  perform set_config('ehs.pt_rpc', '1', true);
  update public.work_permits set status = 'cancelada', closed_at = now(), closed_by = auth.uid(), closing_notes = trim(p_notes)
  where id = p_id;
  perform set_config('ehs.pt_rpc', '', true);
end $$;

-- Marca vencidas e suspende PT cuja APR deixou de valer (chamada pelas telas)
create or replace function public.expirar_pts(p_org uuid) returns integer
language plpgsql security definer set search_path = public as $$
declare n integer := 0; m integer := 0;
begin
  if not public.is_member(p_org) then return 0; end if;
  perform public.expirar_aprs(p_org);
  begin
    perform set_config('ehs.pt_rpc', '1', true);
    update public.work_permits set status = 'expirada', closed_at = valid_until,
      closing_notes = concat_ws(' · ', nullif(trim(closing_notes), ''), 'O fim da PT passou sem encerramento')
    where organization_id = p_org and status::text in ('liberada', 'suspensa') and valid_until <= now();
    get diagnostics n = row_count;
    update public.permit_checks c set answer = null from public.work_permits w, public.aprs a
    where c.permit_id = w.id and a.id = w.apr_id and w.organization_id = p_org and w.status::text = 'liberada'
      and (a.status::text not in ('aprovada', 'em_execucao') or a.expires_at <= now());
    update public.work_permits w set status = 'suspensa', suspended_at = now(), suspended_by = null,
      suspend_reason = 'A APR ligada deixou de valer (' || replace(a.status::text, '_', ' ') || ')'
    from public.aprs a
    where a.id = w.apr_id and w.organization_id = p_org and w.status::text = 'liberada'
      and (a.status::text not in ('aprovada', 'em_execucao') or a.expires_at <= now());
    get diagnostics m = row_count;
    perform set_config('ehs.pt_rpc', '', true);
  exception when others then
    perform set_config('ehs.pt_rpc', '', true);
    return 0;
  end;
  return n + m;
end $$;

-- Nova versão também a partir de suspensa ou expirada
create or replace function public.new_permit_version(p_id uuid, p_reason text, p_from timestamptz, p_until timestamptz) returns uuid
language plpgsql security definer set search_path = public as $$
declare w public.work_permits; novo uuid; num integer;
begin
  select * into w from public.work_permits where id = p_id for update;
  if not found then raise exception 'PT não encontrada.'; end if;
  if not (public.has_role(w.organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[])
          or w.requested_by = auth.uid()) then
    raise exception 'Sem permissão para criar nova versão desta PT.';
  end if;
  if w.status::text not in ('liberada', 'suspensa', 'encerrada', 'expirada') then
    raise exception 'Só PT liberada, suspensa, encerrada ou expirada ganha nova versão. Uma PT solicitada ainda pode ser ajustada.';
  end if;
  if exists (select 1 from public.work_permits x where x.previous_id = p_id) then raise exception 'Esta PT já tem uma versão mais nova.'; end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then raise exception 'Informe o motivo da nova versão.'; end if;
  if p_from is null or p_until is null or p_until <= p_from then
    raise exception 'Informe o início e o fim da nova versão (o fim depois do início).';
  end if;
  perform set_config('ehs.pt_rpc', '1', true);
  insert into public.work_permits (organization_id, kind, apr_id, sector_id, location, description,
                                   valid_from, valid_until, status, requested_by, form_version_id, extra,
                                   previous_id, version, version_reason)
  values (w.organization_id, w.kind, w.apr_id, w.sector_id, w.location, w.description,
          p_from, p_until, 'solicitada', auth.uid(), w.form_version_id, w.extra, p_id, w.version + 1, trim(p_reason))
  returning id, number into novo, num;
  insert into public.permit_checks (organization_id, permit_id, position, question)
  select organization_id, novo, position, question from public.permit_checks where permit_id = p_id;
  insert into public.task_signatures (organization_id, permit_id, worker_id, role)
  select organization_id, novo, worker_id, role from public.task_signatures where permit_id = p_id
  on conflict do nothing;
  if w.status::text in ('liberada', 'suspensa') then
    update public.work_permits set status = 'encerrada', closed_at = now(), closed_by = auth.uid(),
      closing_notes = concat_ws(' · ', nullif(trim(closing_notes), ''),
                                'Substituída pela versão ' || (w.version + 1) || ' (PT-' || lpad(num::text, 4, '0') || ')')
    where id = p_id;
  end if;
  perform set_config('ehs.pt_rpc', '', true);
  return novo;
end $$;

revoke all on function public.pt_falta_liberar(uuid), public.pt_pode_parar(uuid), public.suspender_pt(uuid, text),
  public.retomar_pt(uuid), public.encerrar_pt(uuid, jsonb, text, text), public.expirar_pts(uuid) from public, anon;
grant execute on function public.pt_falta_liberar(uuid), public.pt_pode_parar(uuid), public.suspender_pt(uuid, text),
  public.retomar_pt(uuid), public.encerrar_pt(uuid, jsonb, text, text), public.expirar_pts(uuid),
  public.pt_gas_ok(numeric, numeric, numeric, numeric) to authenticated;

notify pgrst, 'reload schema';
commit;
