-- EHS One · 0050 · V1 comercial: apaga as tabelas dos módulos retirados
--
-- O que faz (o código desses módulos já saiu no PR #68):
--   1. Ajusta 9 funções que os módulos da V1 usam e que citavam tabelas que vão sair
--      (fotos de evidência, APR, PT nova versão, eventos, convites, equipe do líder, painel, assinatura).
--   2. Tira das tabelas da V1 os campos que apontavam para Terceiros, Frentes e Inspeções.
--   3. Apaga as 54 tabelas de: Saúde, Higiene (PPP e laudos), Ergonomia, Meio ambiente, Treinamentos,
--      Autorizações, DDS, Comunicados, CIPA, SESMT, HHT, ISO, Requisitos legais, Recusas, Inspeções,
--      Documentos, Terceiros e Frentes de serviço. Apaga também as funções e regras de acesso delas.
--   4. Tira esses módulos do catálogo de planos.
--
-- NÃO TEM VOLTA: os dados desses módulos somem. Para recuperar, só a cópia do banco feita em 05/12/2026
-- (ehs-one-copia-2026-12-05.dump). As fotos e PDFs no Storage não são apagados.
-- O histórico de alterações (audit_log) continua guardado.
-- Precisa do 0044 e do 0046 rodados antes. Pode rodar mais de uma vez.

begin;

do $guarda$
begin
  if to_regprocedure('public.can_write_evidence(text)') is null then
    raise exception 'Rode antes o 0044_apr_foto_bloqueio.sql.';
  end if;
  if to_regprocedure('public.new_permit_version(uuid, text, timestamptz, timestamptz)') is null then
    raise exception 'Rode antes o 0046_pt_nova_versao.sql.';
  end if;
end
$guarda$;

-- ---------------------------------------------------------------------------
-- 1. Regras de acesso e gatilhos que dependem do que vai sair
-- ---------------------------------------------------------------------------
drop policy if exists documentos_read on storage.objects;
drop policy if exists documentos_write on storage.objects;
drop policy if exists documentos_delete on storage.objects;
drop policy if exists capacitacoes_read on storage.objects;
drop policy if exists capacitacoes_write on storage.objects;
drop policy if exists capacitacoes_delete on storage.objects;
drop policy if exists contratadas_docs_read on storage.objects;
drop policy if exists contratadas_docs_write on storage.objects;
drop policy if exists contratadas_docs_delete on storage.objects;

drop policy if exists workers_contratada_select on public.workers;
drop policy if exists workers_contratada_insert on public.workers;
drop policy if exists workers_contratada_update on public.workers;
drop policy if exists invitations_contratada on public.invitations;

drop trigger if exists workers_contractor_same_org on public.workers;
drop trigger if exists memberships_contractor_same_org on public.memberships;
drop trigger if exists invitations_contractor_same_org on public.invitations;
drop trigger if exists workers_contratada_guard on public.workers;
drop trigger if exists aprs_front_link on public.aprs;
drop trigger if exists work_permits_front_link on public.work_permits;
drop trigger if exists events_front_link on public.events;
drop trigger if exists actions_front_link on public.actions;

-- Permissões por pessoa (member_capabilities): mesma checagem de antes, sem a parte das frentes.
create or replace function public.member_capability_same_org_check()
returns trigger language plpgsql security definer set search_path = public as $f$
declare o uuid;
begin
  if new.unit_id is not null then
    select organization_id into o from public.units where id = new.unit_id;
    if o is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
  end if;
  if not exists (select 1 from public.memberships m
                 where m.organization_id = new.organization_id and m.user_id = new.user_id) then
    raise exception 'A pessoa não é membro desta empresa.';
  end if;
  return new;
end;
$f$;
drop trigger if exists member_capabilities_same_org on public.member_capabilities;
create trigger member_capabilities_same_org before insert or update on public.member_capabilities
  for each row execute function public.member_capability_same_org_check();

-- ---------------------------------------------------------------------------
-- 2. Funções da V1 reescritas sem as tabelas que saem
-- ---------------------------------------------------------------------------

-- Fotos de evidência: sem os casos de recusa e de inspeção. Mantém APR (foto do bloqueio), eventos e ações.
create or replace function public.can_read_evidence(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $f$
declare p text[]; org uuid; alvo uuid;
begin
  p := storage.foldername(p_name);
  if coalesce(array_length(p, 1), 0) < 2 or p[1] !~* '^[0-9a-f-]{36}$' then return false; end if;
  org := p[1]::uuid;
  if not public.is_member(org) then return false; end if;
  if p[2] = 'apr' then
    if coalesce(p[3], '') !~* '^[0-9a-f-]{36}$' then return false; end if;
    alvo := p[3]::uuid;
    return exists (select 1 from public.aprs a where a.id = alvo and a.organization_id = org)
           and public.can_see_task(alvo, null);
  end if;
  if public.is_staff(org) then return true; end if;
  if p[2] = 'eventos' and coalesce(p[3], '') ~* '^[0-9a-f-]{36}$' then
    alvo := p[3]::uuid;
    return exists (select 1 from public.events e where e.id = alvo and e.organization_id = org
                   and e.reported_by = auth.uid());
  elsif p[2] ~* '^[0-9a-f-]{36}$' then
    alvo := p[2]::uuid;
    return exists (select 1 from public.actions a where a.id = alvo and a.organization_id = org
                   and (public.owns_worker(a.responsible_id) or a.created_by = auth.uid()));
  end if;
  return false;
end;
$f$;

-- APR: mesmas travas, sem empresa executante e sem frente.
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
        new.equipment_tag, new.simultaneous_activities, new.interfaces, new.matrix_version, new.blocos)
       is distinct from
       (old.title, old.description, old.sector_id, old.location, old.planned_on, old.window_start, old.window_end,
        old.equipment_tag, old.simultaneous_activities, old.interfaces, old.matrix_version, old.blocos) then
      raise exception 'APR aprovada não muda: abra uma nova revisão.';
    end if;
    if old.revision > 0 and
       (new.title, new.description, new.sector_id, new.location, new.equipment_tag, new.blocos -> 'geral')
       is distinct from
       (old.title, old.description, old.sector_id, old.location, old.equipment_tag, old.blocos -> 'geral') then
      raise exception 'A aba Geral não muda em uma nova versão: é a mesma atividade.';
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
  return new;
end;
$f$;

-- Retrato da APR guardado em cada revisão: sem empresa executante e sem frente.
create or replace function public.apr_snapshot(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $f$
  select jsonb_build_object(
    'cabecalho', jsonb_build_object(
      'number', a.number, 'title', a.title, 'description', a.description,
      'sector', (select s.name from public.sectors s where s.id = a.sector_id), 'location', a.location,
      'planned_on', a.planned_on, 'window_start', a.window_start, 'window_end', a.window_end,
      'equipment_tag', a.equipment_tag,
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
      from public.apr_steps e where e.apr_id = a.id), '[]'::jsonb),
    'blocos', a.blocos,
    'assinaturas', coalesce((select jsonb_agg(jsonb_build_object(
        'nome', w.full_name, 'papel', s.role, 'assinada_em', s.signed_at) order by s.created_at)
      from public.task_signatures s join public.workers w on w.id = s.worker_id where s.apr_id = a.id), '[]'::jsonb))
  from public.aprs a where a.id = p_id;
$f$;

-- Eventos: o relato original continua sem mudar; sai a ligação com contratada, frente e inspeção.
create or replace function public.events_relato_guard()
returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if tg_op = 'INSERT' then
    new.reported_kind := new.kind;
    new.reported_description := new.description;
    new.reported_risk_type := new.risk_type;
    new.validated_kind := null; new.validated_risk_type := null; new.validated_severity := null;
    new.validated_probability := null; new.validated_by := null; new.validated_at := null; new.validation_reason := null;
  else
    -- O relato não muda.
    new.reported_kind := old.reported_kind; new.reported_description := old.reported_description;
    new.reported_risk_type := old.reported_risk_type; new.reported_by := old.reported_by;
    new.origin := old.origin; new.client_op_id := old.client_op_id;
    -- Classificação mexida pela equipe = validação registrada (quem, quando e, se mudou o tipo, por quê).
    if auth.uid() is not null and public.is_staff(new.organization_id) and (
         (new.kind, new.risk_type, new.severity, new.probability)
           is distinct from (old.kind, old.risk_type, old.severity, old.probability)
         or (new.status = 'concluido' and old.status <> 'concluido')
         or new.validation_reason is distinct from old.validation_reason) then
      if new.kind <> new.reported_kind and length(trim(coalesce(new.validation_reason, ''))) = 0 then
        raise exception 'O tipo validado é diferente do informado no relato: escreva o motivo da alteração.';
      end if;
      new.validated_kind := new.kind; new.validated_risk_type := new.risk_type;
      new.validated_severity := new.severity; new.validated_probability := new.probability;
      new.validated_by := auth.uid(); new.validated_at := now();
    else
      new.validated_kind := old.validated_kind; new.validated_risk_type := old.validated_risk_type;
      new.validated_severity := old.validated_severity; new.validated_probability := old.validated_probability;
      new.validated_by := old.validated_by; new.validated_at := old.validated_at;
    end if;
  end if;
  return new;
end;
$f$;

-- Convites: sem o vínculo com contratada.
create or replace function public.accept_invitations()
returns integer language plpgsql security definer set search_path = public as $f$
declare
  meu_email text;
  inv record;
  n integer := 0;
begin
  if auth.uid() is null then return 0; end if;
  select email into meu_email from auth.users
  where id = auth.uid() and email_confirmed_at is not null;
  if meu_email is null then return 0; end if;
  for inv in
    select * from public.invitations
    where lower(email) = lower(meu_email) and accepted_at is null
  loop
    insert into public.memberships (organization_id, user_id, role)
    values (inv.organization_id, auth.uid(), inv.role)
    on conflict (organization_id, user_id) do nothing;
    if inv.worker_id is not null then
      update public.workers set user_id = auth.uid()
      where id = inv.worker_id and organization_id = inv.organization_id and user_id is null;
    end if;
    update public.invitations set accepted_at = now(), accepted_by = auth.uid() where id = inv.id;
    n := n + 1;
  end loop;
  return n;
end;
$f$;

-- PT nova versão (0046): igual, sem copiar a frente.
create or replace function public.new_permit_version(p_id uuid, p_reason text, p_from timestamptz, p_until timestamptz)
returns uuid language plpgsql security definer set search_path = public as $f$
declare
  w public.work_permits;
  novo uuid;
  num integer;
begin
  select * into w from public.work_permits where id = p_id for update;
  if not found then raise exception 'PT não encontrada.'; end if;
  if not (public.has_role(w.organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[])
          or w.requested_by = auth.uid()) then
    raise exception 'Sem permissão para criar nova versão desta PT.';
  end if;
  if w.status not in ('liberada', 'encerrada') then
    raise exception 'Só PT liberada ou encerrada ganha nova versão. Uma PT solicitada ainda pode ser ajustada.';
  end if;
  if exists (select 1 from public.work_permits x where x.previous_id = p_id) then
    raise exception 'Esta PT já tem uma versão mais nova.';
  end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then raise exception 'Informe o motivo da nova versão.'; end if;
  if p_from is null or p_until is null or p_until <= p_from then
    raise exception 'Informe o início e o fim da nova versão (o fim depois do início).';
  end if;

  perform set_config('ehs.pt_rpc', '1', true);
  insert into public.work_permits (organization_id, kind, apr_id, sector_id, location, description,
                                   valid_from, valid_until, status, requested_by, form_version_id, extra,
                                   previous_id, version, version_reason)
  values (w.organization_id, w.kind, w.apr_id, w.sector_id, w.location, w.description,
          p_from, p_until, 'solicitada', auth.uid(), w.form_version_id, w.extra,
          p_id, w.version + 1, trim(p_reason))
  returning id, number into novo, num;

  -- Checklist sem respostas: as condições são conferidas de novo.
  insert into public.permit_checks (organization_id, permit_id, position, question)
  select organization_id, novo, position, question from public.permit_checks where permit_id = p_id;

  -- Mesma equipe, sem assinaturas: todos assinam a nova versão.
  insert into public.task_signatures (organization_id, permit_id, worker_id, role)
  select organization_id, novo, worker_id, role from public.task_signatures where permit_id = p_id
  on conflict do nothing;

  if w.status = 'liberada' then
    update public.work_permits
      set status = 'encerrada', closed_at = now(),
          closing_notes = concat_ws(' · ', nullif(trim(closing_notes), ''),
                                    'Substituída pela versão ' || (w.version + 1) || ' (PT-' || lpad(num::text, 4, '0') || ')')
      where id = p_id;
  end if;
  perform set_config('ehs.pt_rpc', '', true);
  return novo;
end;
$f$;

-- Equipe do líder: só cadastro e EPI (sem ASO e sem treinamentos).
drop function if exists public.my_team();
create function public.my_team()
returns table (worker_id uuid, full_name text, job_role text, sector text, ppe_last date, ppe_unconfirmed integer)
language plpgsql stable security definer set search_path = public as $f$
begin
  if auth.uid() is null then return; end if;
  return query
  select w.id, w.full_name, j.name, s.name,
    (select max(d.delivered_on) from public.ppe_deliveries d where d.worker_id = w.id),
    (select count(*)::integer from public.ppe_deliveries d where d.worker_id = w.id and d.confirmed_at is null and d.signature_name is null)
  from public.workers w
  join public.workers l on l.id = w.leader_id and l.user_id = auth.uid() and l.active
  left join public.job_roles j on j.id = w.job_role_id
  left join public.sectors s on s.id = w.sector_id
  where w.active and w.organization_id = l.organization_id
  order by w.full_name;
end;
$f$;
revoke all on function public.my_team() from public, anon;
grant execute on function public.my_team() to authenticated;

-- Painel: eventos, desvios, acidentes e ações (sem HHT, inspeções e DDS).
create or replace function public.painel_indicadores(p_org uuid, p_ano integer, p_unidade uuid default null, p_setor uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $f$
declare
  ini date := make_date(p_ano, 1, 1);
  fim date := make_date(p_ano + 1, 1, 1);
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  setores uuid[];
  filtra boolean := p_unidade is not null or p_setor is not null;
  meses jsonb;
  tipos jsonb;
  acoes jsonb;
begin
  if not exists (select 1 from public.memberships m where m.organization_id = p_org and m.user_id = auth.uid()
                 and m.role::text in ('proprietario', 'admin_ehs', 'gestor', 'medico', 'consultor', 'executivo')) then
    raise exception 'Sem acesso ao painel desta empresa.';
  end if;
  if p_setor is not null then
    setores := array[p_setor];
  elsif p_unidade is not null then
    select coalesce(array_agg(id), '{}') into setores from public.sectors where organization_id = p_org and unit_id = p_unidade;
  end if;

  with ev as (
    select e.kind::text as kind, e.lost_days, e.debited_days,
           extract(month from (e.occurred_at at time zone 'America/Sao_Paulo'))::int as mes
    from public.events e
    where e.organization_id = p_org and e.status <> 'cancelado'
      and e.occurred_at >= ini and e.occurred_at < fim
      and (not filtra or e.sector_id = any(setores))
  )
  select
    (select jsonb_agg(jsonb_build_object(
        'mes', s.mes - 1,
        'eventos', (select count(*) from ev where ev.mes = s.mes and ev.kind not like 'desvio%'),
        'desvios', (select count(*) from ev where ev.mes = s.mes and ev.kind like 'desvio%'),
        'comLesao', (select count(*) from ev where ev.mes = s.mes and ev.kind in ('acidente_com_afastamento', 'acidente_sem_afastamento')),
        'comAfastamento', (select count(*) from ev where ev.mes = s.mes and ev.kind = 'acidente_com_afastamento'),
        'dias', (select coalesce(sum(coalesce(lost_days, 0) + coalesce(debited_days, 0)), 0) from ev where ev.mes = s.mes)
      ) order by s.mes) from generate_series(1, 12) as s(mes)),
    (select coalesce(jsonb_object_agg(kind, n), '{}') from (select kind, count(*) as n from ev group by kind) t)
  into meses, tipos;

  select jsonb_build_object(
    'abertas', count(*) filter (where status not in ('concluida', 'cancelada')),
    'atrasadas', count(*) filter (where status not in ('concluida', 'cancelada') and due_date < hoje),
    'concluidasNoAno', count(*) filter (where status = 'concluida' and closed_at >= ini and closed_at < fim))
  into acoes from public.actions where organization_id = p_org;

  return jsonb_build_object('meses', meses, 'porTipo', tipos, 'acoes', acoes);
end;
$f$;

-- Assinatura desenhada: APR/PT e entrega de EPI (sai a presença em treinamento).
create or replace function public.sign_record(p_kind text, p_target uuid, p_image text, p_ip text default null, p_device text default null)
returns uuid language plpgsql security definer set search_path = public as $f$
declare
  org uuid; trab uuid; resumo text; modo text; nome text; agora timestamptz := now(); novo uuid;
begin
  if auth.uid() is null then raise exception 'Entre no sistema para assinar.'; end if;
  if p_image is null or p_image not like 'data:image/png;base64,%' then
    raise exception 'Desenhe a assinatura no quadro.';
  end if;

  if p_kind = 'tarefa' then
    select s.organization_id, s.worker_id,
      case when s.apr_id is not null then
        (select 'APR ' || a.number || ' · ' || a.title || ' · ' || a.planned_on || ' · papel ' || s.role || ' · etapas: ' ||
           coalesce((select string_agg(e.position || ') ' || e.step || ' / ' || e.hazard || ' / ' || e.controls, '; ' order by e.position)
                     from public.apr_steps e where e.apr_id = a.id), '')
         from public.aprs a where a.id = s.apr_id)
      else
        (select 'PT ' || w.number || ' · ' || w.kind || ' · ' || w.description || ' · ' || w.valid_from || ' a ' || w.valid_until ||
           ' · papel ' || s.role || ' · checklist: ' ||
           coalesce((select string_agg(c.position || ') ' || c.question || '=' || coalesce(c.answer, ''), '; ' order by c.position)
                     from public.permit_checks c where c.permit_id = w.id), '')
         from public.work_permits w where w.id = s.permit_id)
      end
    into org, trab, resumo
    from public.task_signatures s where s.id = p_target;
  elsif p_kind = 'epi' then
    select d.organization_id, d.worker_id,
      'EPI ' || i.name || ' · CA ' || coalesce(d.ca_number, '—') || ' · quantidade ' || d.quantity ||
      ' · entregue em ' || d.delivered_on || ' · motivo ' || d.reason
    into org, trab, resumo
    from public.ppe_deliveries d join public.ppe_items i on i.id = d.ppe_item_id
    where d.id = p_target;
  else
    raise exception 'Tipo de assinatura inválido.';
  end if;

  if org is null then raise exception 'Registro não encontrado.'; end if;
  if public.owns_worker(trab) then
    modo := 'proprio';
  elsif public.is_staff(org) then
    modo := 'presencial';
  else
    raise exception 'Sem permissão para assinar este registro.';
  end if;
  if exists (select 1 from public.record_signatures r where r.kind = p_kind and r.target_id = p_target) then
    raise exception 'Este registro já foi assinado.';
  end if;
  select full_name into nome from public.workers where id = trab;

  -- Campos antigos de confirmação, para as telas que já os usam.
  if p_kind = 'tarefa' then
    update public.task_signatures set signed_at = agora, signed_device = left(p_device, 300)
    where id = p_target and signed_at is null;
  elsif p_kind = 'epi' then
    update public.ppe_deliveries set confirmed_at = agora, confirmed_by = auth.uid(), confirmed_device = left(p_device, 300)
    where id = p_target and confirmed_at is null;
  end if;

  insert into public.record_signatures
    (organization_id, kind, target_id, worker_id, signer_name, mode, content, image, signed_at, ip, device, hash, user_id)
  values
    (org, p_kind, p_target, trab, nome, modo, resumo, p_image, agora, left(p_ip, 100), left(p_device, 300),
     encode(sha256(convert_to(concat_ws('#', p_kind, p_target, trab, nome, modo, resumo, agora, left(p_ip, 100),
       left(p_device, 300), auth.uid(), p_image), 'UTF8')), 'hex'),
     auth.uid())
  returning id into novo;
  return novo;
end;
$f$;

-- ---------------------------------------------------------------------------
-- 3. Campos das tabelas da V1 que apontavam para Terceiros, Frentes e Inspeções
-- ---------------------------------------------------------------------------
alter table public.aprs drop column if exists contractor_id, drop column if exists front_id;
alter table public.work_permits drop column if exists front_id;
alter table public.actions drop column if exists front_id;
alter table public.events
  drop column if exists front_id,
  drop column if exists inspection_id,
  drop column if exists inspection_answer_id,
  drop column if exists reporter_contractor_id,
  drop column if exists executor_contractor_id;
alter table public.workers drop column if exists contractor_id;
alter table public.memberships drop column if exists contractor_id;
alter table public.invitations drop column if exists contractor_id;

-- ---------------------------------------------------------------------------
-- 4. Tabelas dos módulos retirados (54)
-- ---------------------------------------------------------------------------
drop table if exists
  public.training_evidences, public.training_attendances, public.training_sessions, public.training_job_roles,
  public.work_authorizations, public.trainings,
  public.worker_exams, public.asos, public.exam_job_roles, public.exam_types, public.health_access_log,
  public.report_findings, public.technical_reports, public.worker_assignments,
  public.exposure_assessments, public.exposure_groups,
  public.condition_fulfillments, public.license_conditions, public.env_licenses, public.waste_records, public.env_aspects,
  public.ergo_demands, public.ergo_assessments, public.ergo_workstations,
  public.dds_attendances, public.dds_talks, public.announcement_reads, public.announcements,
  public.cipa_attendances, public.cipa_meetings, public.cipa_members, public.cipa_mandates, public.sesmt_members,
  public.hht_records,
  public.iso_objective_measurements, public.iso_objectives, public.audit_findings, public.audits, public.management_reviews,
  public.legal_evaluations, public.legal_requirements,
  public.risk_refusal_history, public.risk_refusal_files, public.risk_refusals,
  public.inspection_signatures, public.inspection_answers, public.inspections, public.checklist_items, public.checklist_templates,
  public.documents,
  public.contractor_documents, public.front_members, public.work_fronts, public.contractors;

-- ---------------------------------------------------------------------------
-- 5. Funções desses módulos (50)
-- ---------------------------------------------------------------------------
drop function if exists public.badge_lookup(p_token uuid);
drop function if exists public.can_attach_refusal_file(p_id uuid, p_kind text);
drop function if exists public.can_edit_inspection(p uuid);
drop function if exists public.can_manage_front(p_org uuid, p_unit uuid);
drop function if exists public.can_see_front(p uuid);
drop function if exists public.can_see_inspection(p uuid);
drop function if exists public.can_see_refusal(p_id uuid, p_treat_only boolean);
drop function if exists public.can_treat_refusal(p_org uuid, p_unit uuid);
drop function if exists public.capacitacao_same_org_check();
drop function if exists public.cipa_same_org_check();
drop function if exists public.conclude_inspection(p_id uuid);
drop function if exists public.confirm_dds(p_talk uuid, p_device text);
drop function if exists public.contractor_clearance(p_contractor uuid);
drop function if exists public.contractor_same_org_check();
drop function if exists public.dds_doc_same_org_check();
drop function if exists public.ergo_next_number();
drop function if exists public.ergo_same_org_check();
drop function if exists public.front_link_check();
drop function if exists public.front_member_guard();
drop function if exists public.front_requirements(p_front uuid);
drop function if exists public.front_same_org_check();
drop function if exists public.fulfill_condition(p_condition uuid, p_done_on date, p_protocol text, p_notes text);
drop function if exists public.health_same_org_check();
drop function if exists public.hht_same_org_check();
drop function if exists public.hyg_env_same_org_check();
drop function if exists public.inspection_answer_copy_item();
drop function if exists public.inspection_answer_flags_lock();
drop function if exists public.inspection_result(p_id uuid);
drop function if exists public.inspection_same_org_check();
drop function if exists public.inspection_signature_stamp();
drop function if exists public.inspection_signed_lock();
drop function if exists public.iso_same_org_check();
drop function if exists public.legal_evaluation_sync();
drop function if exists public.legal_same_org_check();
drop function if exists public.license_same_org_check();
drop function if exists public.log_health_access(p_worker uuid, p_area text);
drop function if exists public.my_contractor(org uuid);
drop function if exists public.my_refusals(p_org uuid);
drop function if exists public.ppp_same_org_check();
drop function if exists public.refusal_action(p_id uuid, p_acao text, p jsonb);
drop function if exists public.refusal_reporter(p_id uuid);
drop function if exists public.risk_refusal_file_check();
drop function if exists public.risk_refusal_guard();
drop function if exists public.risk_refusal_registered();
drop function if exists public.submit_inspection(p jsonb);
drop function if exists public.submit_refusal(p jsonb);
drop function if exists public.training_same_org_check();
drop function if exists public.work_front_guard();
drop function if exists public.worker_clearance(p_worker uuid);
drop function if exists public.workers_contratada_guard();

-- ---------------------------------------------------------------------------
-- 6. Catálogo de planos: só os módulos da V1
-- ---------------------------------------------------------------------------
-- Modelos de formulário (0035) dos módulos que saíram, como o checklist de inspeção.
delete from public.form_definition_versions where definition_id in (
  select id from public.form_definitions
  where module not in ('cadastros', 'pgr', 'acoes', 'epi', 'eventos', 'analise_causas', 'apr_pt', 'dashboard'));
delete from public.form_definitions
  where module not in ('cadastros', 'pgr', 'acoes', 'epi', 'eventos', 'analise_causas', 'apr_pt', 'dashboard');
delete from public.organization_modules
  where module_code not in ('cadastros', 'pgr', 'acoes', 'epi', 'eventos', 'analise_causas', 'apr_pt', 'dashboard');
delete from public.plan_modules
  where module_code not in ('cadastros', 'pgr', 'acoes', 'epi', 'eventos', 'analise_causas', 'apr_pt', 'dashboard');
delete from public.modules
  where code not in ('cadastros', 'pgr', 'acoes', 'epi', 'eventos', 'analise_causas', 'apr_pt', 'dashboard');

commit;
