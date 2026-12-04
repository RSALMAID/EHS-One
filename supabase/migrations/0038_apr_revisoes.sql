-- EHS One · 0038 · APR por etapas com revisões (Passo 4)
--
-- O que muda:
--   1. Cabeçalho da APR ganha: ativo (equipment_tag), executante (contractor_id), janela prevista
--      (window_start/window_end), atividades simultâneas, interfaces, versão da matriz de risco e número
--      da revisão vigente. A matriz 5×5 atual fica registrada como "padrão, não validada" (requer validação local).
--   2. Cada etapa ganha: pessoas expostas, controles adicionais, quem implementa e quem verifica,
--      evidência antes de iniciar, risco residual (depois dos controles), condição de parada e
--      situação da validação (pendente, validada, afetada pela revisão).
--   3. Aprovar e devolver passam a ser funções do banco (approve_apr, return_apr). Quem aprova:
--      proprietário, administrador de SSMA ou quem recebeu a permissão "aprovar_apr". Gestor sem essa
--      permissão deixa de aprovar.
--   4. Cada aprovação grava uma revisão congelada (apr_revisions): retrato completo do cabeçalho e das
--      etapas, motivo, respostas das perguntas, quem aprovou, quando e um código de verificação (hash).
--      A revisão gravada não muda nem é excluída.
--   5. APR aprovada não muda mais direto: "Nova revisão" (start_apr_revision) pede as quatro perguntas,
--      marca as etapas afetadas e volta a APR para rascunho. Etapa afetada precisa ser editada antes
--      de enviar de novo. As avaliações copiadas voltam como "pendente".
--
-- Precisa do 0037 rodado antes. Para desfazer: 0038_reverter.sql. Pode rodar mais de uma vez.

do $migracao$
begin
  if to_regclass('public.risk_refusals') is null then
    raise exception 'Rode antes o 0037_recusa.sql (e o 0035 e o 0036 antes dele).';
  end if;
  if to_regclass('public.apr_revisions') is not null then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;
  execute $sql$

/* ======================= Colunas novas ======================= */

alter table public.aprs
  add column equipment_tag text,
  add column contractor_id uuid references public.contractors(id) on delete set null,
  add column window_start timestamptz,
  add column window_end timestamptz,
  add column simultaneous_activities text,
  add column interfaces text,
  add column matrix_version text not null default 'padrao_5x5_nao_validada',
  add column revision integer not null default 0,          -- última revisão aprovada (0 = nunca)
  add column revision_reason text,                          -- motivo da revisão em andamento
  add column revision_answers jsonb,                        -- as quatro perguntas da revisão em andamento
  add constraint aprs_window_check check (window_end is null or window_start is null or window_end > window_start);

alter table public.apr_steps
  add column exposed text,
  add column additional_controls text,
  add column implement_owner_id uuid references public.workers(id) on delete set null,
  add column verify_owner_id uuid references public.workers(id) on delete set null,
  add column evidence_before_start text,
  add column residual_severity smallint check (residual_severity between 1 and 5),
  add column residual_probability smallint check (residual_probability between 1 and 5),
  add column residual_level smallint generated always as (residual_severity * residual_probability) stored,
  add column stop_condition text,
  add column validation_status text not null default 'pendente'
    check (validation_status in ('pendente', 'validada', 'afetada'));

-- APRs aprovadas antes do 0038: as etapas já passaram pela aprovação.
update public.apr_steps s set validation_status = 'validada'
  from public.aprs a where a.id = s.apr_id and a.status in ('aprovada', 'encerrada');

create table public.apr_revisions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  apr_id           uuid not null references public.aprs(id) on delete restrict,
  revision         integer not null,
  snapshot         jsonb not null,
  reason           text not null,
  questions        jsonb,
  approved_by      uuid references auth.users(id),
  approved_at      timestamptz not null default now(),
  hash             text not null,
  unique (apr_id, revision)
);

/* ======================= Quem aprova ======================= */

create or replace function public.can_approve_apr(p_org uuid, p_unit uuid default null)
returns boolean language sql stable security definer set search_path = public as $f$
  select public.has_role(p_org, array['proprietario', 'admin_ehs']::public.member_role[])
      or public.has_capability(p_org, 'aprovar_apr', p_unit);
$f$;

/* ======================= Retrato completo ======================= */

create or replace function public.apr_snapshot(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $f$
  select jsonb_build_object(
    'cabecalho', jsonb_build_object(
      'number', a.number, 'title', a.title, 'description', a.description,
      'sector', (select s.name from public.sectors s where s.id = a.sector_id), 'location', a.location,
      'planned_on', a.planned_on, 'window_start', a.window_start, 'window_end', a.window_end,
      'equipment_tag', a.equipment_tag,
      'contractor', (select c.name from public.contractors c where c.id = a.contractor_id),
      'front', (select f.number from public.work_fronts f where f.id = a.front_id),
      'simultaneous_activities', a.simultaneous_activities, 'interfaces', a.interfaces,
      'matrix_version', a.matrix_version),
    'etapas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', e.id, 'position', e.position, 'step', e.step, 'hazard', e.hazard, 'harm', e.harm,
        'exposed', e.exposed, 'controls', e.controls, 'additional_controls', e.additional_controls,
        'implement_owner', (select w.full_name from public.workers w where w.id = e.implement_owner_id),
        'verify_owner', (select w.full_name from public.workers w where w.id = e.verify_owner_id),
        'evidence_before_start', e.evidence_before_start,
        'severity', e.severity, 'probability', e.probability, 'level', e.level,
        'residual_severity', e.residual_severity, 'residual_probability', e.residual_probability,
        'residual_level', e.residual_level, 'stop_condition', e.stop_condition) order by e.position, e.created_at)
      from public.apr_steps e where e.apr_id = a.id), '[]'::jsonb))
  from public.aprs a where a.id = p_id;
$f$;

/* ======================= Regras gravadas no banco ======================= */

-- Aprovar, devolver e abrir revisão só pelas funções (que ligam esta marca durante a transação).
create or replace function public.apr_rpc_ativo()
returns boolean language sql stable as $f$
  select coalesce(current_setting('ehs.apr_rpc', true), '') = '1';
$f$;

create or replace function public.apr_guard()
returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if tg_op = 'INSERT' then
    new.revision := 0; new.revision_reason := null; new.revision_answers := null;
    return new;
  end if;
  if not public.apr_rpc_ativo() then
    if new.status is distinct from old.status and new.status in ('aprovada', 'reprovada') then
      raise exception 'Aprovar ou devolver APR é feito pela tela de aprovação.';
    end if;
    if old.status = 'aprovada' and new.status not in ('aprovada', 'encerrada') then
      raise exception 'APR aprovada não volta direto: abra uma nova revisão.';
    end if;
    if old.status = 'encerrada' and new.status <> 'encerrada' then
      raise exception 'APR encerrada não reabre.';
    end if;
    if old.status in ('aprovada', 'encerrada') and
       (new.title, new.description, new.sector_id, new.location, new.planned_on, new.window_start, new.window_end,
        new.equipment_tag, new.contractor_id, new.front_id, new.simultaneous_activities, new.interfaces, new.matrix_version)
       is distinct from
       (old.title, old.description, old.sector_id, old.location, old.planned_on, old.window_start, old.window_end,
        old.equipment_tag, old.contractor_id, old.front_id, old.simultaneous_activities, old.interfaces, old.matrix_version) then
      raise exception 'APR aprovada não muda: abra uma nova revisão.';
    end if;
    if (new.revision, new.revision_reason, new.revision_answers, new.reviewed_by, new.reviewed_at)
       is distinct from (old.revision, old.revision_reason, old.revision_answers, old.reviewed_by, old.reviewed_at) then
      raise exception 'Revisão e aprovação só mudam pela tela de aprovação.';
    end if;
  end if;
  if new.status = 'aguardando_aprovacao' and old.status is distinct from 'aguardando_aprovacao'
     and exists (select 1 from public.apr_steps where apr_id = new.id and validation_status = 'afetada') then
    raise exception 'Há etapas marcadas como afetadas pela revisão. Revise cada uma antes de enviar.';
  end if;
  if new.contractor_id is not null and (select organization_id from public.contractors where id = new.contractor_id)
       is distinct from new.organization_id then
    raise exception 'registro de outra empresa';
  end if;
  return new;
end;
$f$;
create trigger aprs_guard before insert or update on public.aprs
  for each row execute function public.apr_guard();

create or replace function public.apr_step_guard()
returns trigger language plpgsql security definer set search_path = public as $f$
declare st public.apr_status; apr uuid; o uuid;
begin
  apr := case when tg_op = 'DELETE' then old.apr_id else new.apr_id end;
  select status into st from public.aprs where id = apr;
  if not public.apr_rpc_ativo() then
    if st in ('aprovada', 'encerrada') then
      raise exception 'APR aprovada não muda: abra uma nova revisão.';
    end if;
    if tg_op = 'INSERT' then
      new.validation_status := 'pendente';
    elsif tg_op = 'UPDATE' then
      if (new.step, new.hazard, new.harm, new.exposed, new.controls, new.additional_controls, new.implement_owner_id,
          new.verify_owner_id, new.evidence_before_start, new.severity, new.probability, new.residual_severity,
          new.residual_probability, new.stop_condition, new.position)
         is distinct from
         (old.step, old.hazard, old.harm, old.exposed, old.controls, old.additional_controls, old.implement_owner_id,
          old.verify_owner_id, old.evidence_before_start, old.severity, old.probability, old.residual_severity,
          old.residual_probability, old.stop_condition, old.position) then
        new.validation_status := 'pendente';   -- editada: volta a precisar de aprovação
      elsif new.validation_status is distinct from old.validation_status then
        raise exception 'A situação da validação da etapa muda pela aprovação.';
      end if;
    end if;
  end if;
  if tg_op <> 'DELETE' then
    foreach o in array array[new.implement_owner_id, new.verify_owner_id] loop
      if o is not null and (select organization_id from public.workers where id = o) is distinct from new.organization_id then
        raise exception 'registro de outra empresa';
      end if;
    end loop;
    return new;
  end if;
  return old;
end;
$f$;
create trigger apr_steps_guard before insert or update or delete on public.apr_steps
  for each row execute function public.apr_step_guard();

/* ======================= Funções de decisão ======================= */

create or replace function public.approve_apr(p_id uuid, p_notes text default null)
returns integer language plpgsql security definer set search_path = public as $f$
declare
  a public.aprs;
  unidade uuid;
  falta text;
  snap jsonb;
  rev integer;
begin
  select * into a from public.aprs where id = p_id for update;
  if not found then raise exception 'APR não encontrada.'; end if;
  select unit_id into unidade from public.sectors where id = a.sector_id;
  if not public.can_approve_apr(a.organization_id, unidade) then
    raise exception 'Sem permissão para aprovar APR (é preciso ser proprietário, administrador de SSMA ou ter a permissão "aprovar APR").';
  end if;
  if a.status <> 'aguardando_aprovacao' then raise exception 'Só APR aguardando aprovação pode ser aprovada.'; end if;
  if a.window_start is null or a.window_end is null then raise exception 'Informe a janela prevista (início e fim) antes de aprovar.'; end if;
  if not exists (select 1 from public.apr_steps where apr_id = p_id) then raise exception 'A APR não tem etapas.'; end if;
  select string_agg(format('etapa %s: %s', e.position, x.motivo), '; ' order by e.position) into falta
  from public.apr_steps e
  cross join lateral (values
    (case when length(trim(coalesce(e.exposed, ''))) = 0 then 'pessoas expostas' end),
    (case when e.residual_severity is null or e.residual_probability is null then 'risco residual' end),
    (case when length(trim(coalesce(e.additional_controls, ''))) > 0 and (e.implement_owner_id is null or e.verify_owner_id is null)
          then 'quem implementa e quem verifica o controle adicional' end),
    (case when e.validation_status = 'afetada' then 'etapa afetada ainda não revisada' end)) as x(motivo)
  where e.apr_id = p_id and x.motivo is not null;
  if falta is not null then raise exception 'Falta antes de aprovar: %.', falta; end if;

  perform set_config('ehs.apr_rpc', '1', true);
  update public.apr_steps set validation_status = 'validada' where apr_id = p_id;
  rev := a.revision + 1;
  update public.aprs set status = 'aprovada', reviewed_by = auth.uid(), reviewed_at = now(),
    review_notes = nullif(trim(p_notes), ''), revision = rev, revision_reason = null, revision_answers = null
  where id = p_id;
  snap := public.apr_snapshot(p_id);
  insert into public.apr_revisions (organization_id, apr_id, revision, snapshot, reason, questions, approved_by, hash)
  values (a.organization_id, p_id, rev, snap,
          coalesce(a.revision_reason, case when rev = 1 then 'Primeira aprovação' else 'Revisão' end),
          a.revision_answers, auth.uid(), encode(sha256(convert_to(snap::text, 'UTF8')), 'hex'));
  perform set_config('ehs.apr_rpc', '', true);
  return rev;
end;
$f$;

create or replace function public.return_apr(p_id uuid, p_notes text)
returns void language plpgsql security definer set search_path = public as $f$
declare a public.aprs; unidade uuid;
begin
  select * into a from public.aprs where id = p_id for update;
  if not found then raise exception 'APR não encontrada.'; end if;
  select unit_id into unidade from public.sectors where id = a.sector_id;
  if not public.can_approve_apr(a.organization_id, unidade) then raise exception 'Sem permissão para devolver esta APR.'; end if;
  if a.status <> 'aguardando_aprovacao' then raise exception 'Só APR aguardando aprovação pode ser devolvida.'; end if;
  if length(trim(coalesce(p_notes, ''))) = 0 then raise exception 'Explique o que precisa ser ajustado.'; end if;
  perform set_config('ehs.apr_rpc', '1', true);
  update public.aprs set status = 'reprovada', reviewed_by = auth.uid(), reviewed_at = now(), review_notes = trim(p_notes)
  where id = p_id;
  perform set_config('ehs.apr_rpc', '', true);
end;
$f$;

-- Nova revisão de uma APR aprovada.
-- p_answers: {escopo_local, equipamento_equipe, atividade_simultanea, controle_nao_confirmado},
-- cada um {"resposta": true|false, "justificativa": "..."}. Qualquer "sim" exige justificativa.
create or replace function public.start_apr_revision(p_id uuid, p_reason text, p_answers jsonb, p_affected uuid[] default '{}')
returns integer language plpgsql security definer set search_path = public as $f$
declare
  a public.aprs;
  k text;
  snap jsonb;
begin
  select * into a from public.aprs where id = p_id for update;
  if not found then raise exception 'APR não encontrada.'; end if;
  if not (public.has_role(a.organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[])
          or a.created_by = auth.uid()) then
    raise exception 'Sem permissão para revisar esta APR.';
  end if;
  if a.status <> 'aprovada' then raise exception 'Só APR aprovada pode ganhar nova revisão.'; end if;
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
  -- Aprovada antes do 0038 e sem retrato: guarda a versão vigente como revisão 1 antes de abrir a nova.
  if not exists (select 1 from public.apr_revisions where apr_id = p_id) then
    snap := public.apr_snapshot(p_id);
    insert into public.apr_revisions (organization_id, apr_id, revision, snapshot, reason, approved_by, approved_at, hash)
    values (a.organization_id, p_id, greatest(a.revision, 1), snap,
            'Versão aprovada antes do controle de revisões', a.reviewed_by, coalesce(a.reviewed_at, now()),
            encode(sha256(convert_to(snap::text, 'UTF8')), 'hex'));
    update public.aprs set revision = greatest(a.revision, 1) where id = p_id;
  end if;
  update public.apr_steps set validation_status = case when id = any(p_affected) then 'afetada' else 'pendente' end
  where apr_id = p_id;
  update public.aprs set status = 'rascunho', revision_reason = trim(p_reason), revision_answers = p_answers
  where id = p_id;
  perform set_config('ehs.apr_rpc', '', true);
  return (select revision from public.aprs where id = p_id) + 1;
end;
$f$;

/* ======================= Acesso ======================= */

alter table public.apr_revisions enable row level security;
create policy apr_revisions_select on public.apr_revisions for select to authenticated
  using (public.can_see_task(apr_id, null));
revoke all on public.apr_revisions from anon, authenticated;
grant select on public.apr_revisions to authenticated;

revoke all on function public.can_approve_apr(uuid, uuid), public.apr_snapshot(uuid), public.approve_apr(uuid, text),
  public.return_apr(uuid, text), public.start_apr_revision(uuid, text, jsonb, uuid[]) from public, anon;
grant execute on function public.can_approve_apr(uuid, uuid), public.approve_apr(uuid, text),
  public.return_apr(uuid, text), public.start_apr_revision(uuid, text, jsonb, uuid[]) to authenticated;
revoke all on function public.apr_guard(), public.apr_step_guard() from public, anon;

  $sql$;
end $migracao$;

select '0038: pronto no banco' as resultado where to_regclass('public.apr_revisions') is not null;
