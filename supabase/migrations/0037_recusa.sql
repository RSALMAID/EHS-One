-- EHS One · 0037 · Recusa de atividade por risco (Passo 3)
--
-- O que muda:
--   1. Tabela própria risk_refusals: quem recusa registra a atividade, o local, a condição que motivou,
--      a situação da atividade (sem valor padrão) e se o nome fica aberto à equipe de SSMA ou restrito.
--      O relato original não muda depois de registrado.
--   2. Estados: registrada → recebida → em_tratamento → devolutiva_registrada → encerrada
--      (e reabertura com motivo). Só a equipe que trata recusas move os estados, e só por função no
--      banco (refusal_action); atualização direta pela API é recusada.
--   3. Quem vê: quem registrou vê a própria recusa (e a devolutiva); quem trata recusas vê as da
--      empresa (proprietário, administrador de SSMA ou quem recebeu a permissão "tratar_recusa").
--      Gestor, médico e consultor não veem por padrão. Contratada não vê recusa de outra pessoa.
--   4. Nome restrito: a coluna de quem registrou não pode ser lida pela API; o nome só aparece
--      pela função refusal_reporter, e só quando a pessoa escolheu "aberto à equipe de SSMA".
--   5. Fotos em evidencias/<empresa>/recusas/<recusa>/…, com a mesma regra de leitura do registro.
--   6. Texto de emergência configurável pela empresa (organizations.emergency_notice/phone).
--   7. A recusa não muda a frente, a APR nem a PT, e não vira desvio nem paralisação sozinha.
--
-- Precisa do 0035 e do 0036 rodados antes. Para desfazer: 0037_reverter.sql. Pode rodar mais de uma vez.

do $migracao$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'events' and column_name = 'reported_kind') then
    raise exception 'Rode antes o 0036_checklist_desvio.sql (e o 0035 antes dele).';
  end if;
  if to_regclass('public.risk_refusals') is not null then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;
  execute $sql$

/* ======================= Texto de emergência da empresa ======================= */

alter table public.organizations
  add column emergency_notice text,
  add column emergency_phone text;

/* ======================= Quem trata recusas ======================= */

create or replace function public.can_treat_refusal(p_org uuid, p_unit uuid default null)
returns boolean language sql stable security definer set search_path = public as $f$
  select public.has_role(p_org, array['proprietario', 'admin_ehs']::public.member_role[])
      or public.has_capability(p_org, 'tratar_recusa', p_unit);
$f$;

/* ======================= Tabela ======================= */

create table public.risk_refusals (
  id                         uuid primary key default gen_random_uuid(),   -- vem do aparelho
  organization_id            uuid not null references public.organizations(id) on delete cascade,
  number                     integer not null,
  unit_id                    uuid references public.units(id) on delete set null,
  sector_id                  uuid references public.sectors(id) on delete set null,
  front_id                   uuid references public.work_fronts(id) on delete set null,
  location                   text not null check (length(trim(location)) > 0),
  activity_description       text not null check (length(trim(activity_description)) > 0),
  condition_reason           text not null check (length(trim(condition_reason)) > 0),
  activity_situation         text not null
    check (activity_situation in ('nao_iniciada', 'em_andamento', 'paralisada_com_evidencia', 'nao_informada')),
  situation_evidence         text,
  immediate_measure_reported text,              -- como informado, não é confirmação técnica
  executor_contractor_id     uuid references public.contractors(id) on delete set null,
  executor_name              text,
  identity_visibility        text not null check (identity_visibility in ('equipe_ehs', 'restrita')),
  reported_by                uuid not null references auth.users(id) default auth.uid(),
  reporter_contractor_id     uuid references public.contractors(id) on delete set null,
  reported_at                timestamptz not null default now(),   -- hora do servidor
  status                     text not null default 'registrada'
    check (status in ('registrada', 'recebida', 'em_tratamento', 'devolutiva_registrada', 'encerrada')),
  received_by                uuid references auth.users(id),
  received_at                timestamptz,
  handler_name               text,              -- responsável pelo tratamento
  assessment                 text,              -- avaliação da condição
  forwarding                 text,              -- encaminhamento
  analysis_evidence          text,
  event_id                   uuid references public.events(id) on delete set null,
  apr_id                     uuid references public.aprs(id) on delete set null,
  permit_id                  uuid references public.work_permits(id) on delete set null,
  action_id                  uuid references public.actions(id) on delete set null,
  feedback                   text,              -- devolutiva a quem registrou
  feedback_channel           text,
  feedback_at                timestamptz,
  feedback_by                uuid references auth.users(id),
  reopen_reason              text,
  reopened_at                timestamptz,
  closed_at                  timestamptz,
  closed_by                  uuid references auth.users(id),
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),
  unique (organization_id, number),
  check (activity_situation <> 'paralisada_com_evidencia' or length(trim(coalesce(situation_evidence, ''))) > 0)
);
create index risk_refusals_org_status_idx on public.risk_refusals(organization_id, status, reported_at);

create table public.risk_refusal_files (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  refusal_id      uuid not null references public.risk_refusals(id) on delete cascade,
  kind            text not null default 'relato' check (kind in ('relato', 'analise')),
  file_path       text not null,
  file_name       text,
  created_by      uuid references auth.users(id) default auth.uid(),
  created_at      timestamptz not null default now(),
  unique (refusal_id, file_path)
);

-- Histórico próprio (não usa o audit_log, que guardaria o nome de quem registrou).
create table public.risk_refusal_history (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  refusal_id      uuid not null references public.risk_refusals(id) on delete cascade,
  from_status     text,
  to_status       text not null,
  note            text,
  actor           uuid references auth.users(id),   -- vazio no registro inicial (sigilo)
  at              timestamptz not null default now()
);

/* ======================= Regras gravadas no banco ======================= */

create or replace function public.risk_refusal_guard()
returns trigger language plpgsql security definer set search_path = public as $f$
declare o uuid;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then new.reported_by := auth.uid(); end if;
    new.status := 'registrada'; new.reported_at := now();
    new.received_by := null; new.received_at := null; new.handler_name := null; new.assessment := null;
    new.forwarding := null; new.analysis_evidence := null; new.event_id := null; new.apr_id := null;
    new.permit_id := null; new.action_id := null; new.feedback := null; new.feedback_channel := null;
    new.feedback_at := null; new.feedback_by := null; new.reopen_reason := null; new.reopened_at := null;
    new.closed_at := null; new.closed_by := null;
    select contractor_id into new.reporter_contractor_id from public.memberships
     where organization_id = new.organization_id and user_id = new.reported_by;
    if new.reporter_contractor_id is null then
      select contractor_id into new.reporter_contractor_id from public.workers
       where organization_id = new.organization_id and user_id = new.reported_by and contractor_id is not null limit 1;
    end if;
    if new.sector_id is not null then
      select organization_id, unit_id into o, new.unit_id from public.sectors where id = new.sector_id;
      if o is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
    end if;
    if new.executor_contractor_id is not null then
      select organization_id into o from public.contractors where id = new.executor_contractor_id;
      if o is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
    end if;
    if new.activity_situation <> 'paralisada_com_evidencia' then new.situation_evidence := null; end if;
  else
    if (new.organization_id, new.number, new.unit_id, new.sector_id, new.front_id, new.location,
        new.activity_description, new.condition_reason, new.activity_situation, new.situation_evidence,
        new.immediate_measure_reported, new.executor_contractor_id, new.executor_name, new.identity_visibility,
        new.reported_by, new.reporter_contractor_id, new.reported_at)
       is distinct from
       (old.organization_id, old.number, old.unit_id, old.sector_id, old.front_id, old.location,
        old.activity_description, old.condition_reason, old.activity_situation, old.situation_evidence,
        old.immediate_measure_reported, old.executor_contractor_id, old.executor_name, old.identity_visibility,
        old.reported_by, old.reporter_contractor_id, old.reported_at) then
      raise exception 'O relato original da recusa não muda.';
    end if;
  end if;
  -- Vínculos: só registros da mesma empresa.
  if new.event_id is not null and (select organization_id from public.events where id = new.event_id) is distinct from new.organization_id
     or new.apr_id is not null and (select organization_id from public.aprs where id = new.apr_id) is distinct from new.organization_id
     or new.permit_id is not null and (select organization_id from public.work_permits where id = new.permit_id) is distinct from new.organization_id
     or new.action_id is not null and (select organization_id from public.actions where id = new.action_id) is distinct from new.organization_id then
    raise exception 'registro de outra empresa';
  end if;
  return new;
end;
$f$;

create or replace function public.risk_refusal_registered()
returns trigger language plpgsql security definer set search_path = public as $f$
begin
  insert into public.risk_refusal_history (organization_id, refusal_id, from_status, to_status, actor)
  values (new.organization_id, new.id, null, 'registrada', null);
  return new;
end;
$f$;

create trigger risk_refusals_number before insert on public.risk_refusals
  for each row execute function public.next_doc_number();
create trigger risk_refusals_guard before insert or update on public.risk_refusals
  for each row execute function public.risk_refusal_guard();
create trigger risk_refusals_front_link before insert or update of front_id on public.risk_refusals
  for each row execute function public.front_link_check();
create trigger risk_refusals_touch before update on public.risk_refusals
  for each row execute function public.touch_updated_at();
create trigger risk_refusals_registered after insert on public.risk_refusals
  for each row execute function public.risk_refusal_registered();

-- Arquivo: caminho dentro da pasta da própria recusa.
create or replace function public.risk_refusal_file_check()
returns trigger language plpgsql security definer set search_path = public as $f$
declare r record;
begin
  select organization_id into r from public.risk_refusals where id = new.refusal_id;
  if r.organization_id is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
  if new.file_path not like new.organization_id::text || '/recusas/' || new.refusal_id::text || '/%' then
    raise exception 'Caminho de foto inválido.';
  end if;
  if auth.uid() is not null then new.created_by := auth.uid(); end if;
  return new;
end;
$f$;
create trigger risk_refusal_files_check before insert on public.risk_refusal_files
  for each row execute function public.risk_refusal_file_check();

/* ======================= Acesso ======================= */

alter table public.risk_refusals enable row level security;
alter table public.risk_refusal_files enable row level security;
alter table public.risk_refusal_history enable row level security;

create policy risk_refusals_select on public.risk_refusals for select to authenticated
  using (reported_by = auth.uid() or public.can_treat_refusal(organization_id, unit_id));
create policy risk_refusals_insert on public.risk_refusals for insert to authenticated
  with check (public.is_member(organization_id) and reported_by = auth.uid() and status = 'registrada');

-- As políticas abaixo consultam a recusa por funções (a coluna de quem registrou não é legível).
create or replace function public.can_see_refusal(p_id uuid, p_treat_only boolean default false)
returns boolean language sql stable security definer set search_path = public as $f$
  select exists (select 1 from public.risk_refusals r where r.id = p_id
    and ((not p_treat_only and r.reported_by = auth.uid()) or public.can_treat_refusal(r.organization_id, r.unit_id)));
$f$;
create or replace function public.can_attach_refusal_file(p_id uuid, p_kind text)
returns boolean language sql stable security definer set search_path = public as $f$
  select exists (select 1 from public.risk_refusals r where r.id = p_id and (
    (p_kind = 'relato' and r.reported_by = auth.uid() and r.status = 'registrada')
    or (p_kind = 'analise' and public.can_treat_refusal(r.organization_id, r.unit_id))));
$f$;

create policy risk_refusal_files_select on public.risk_refusal_files for select to authenticated
  using (public.can_see_refusal(refusal_id));
create policy risk_refusal_files_insert on public.risk_refusal_files for insert to authenticated
  with check (public.can_attach_refusal_file(refusal_id, kind));

create policy risk_refusal_history_select on public.risk_refusal_history for select to authenticated
  using (public.can_see_refusal(refusal_id, true));

-- Sem alteração direta: estados mudam só por refusal_action. Sem exclusão.
revoke all on public.risk_refusals, public.risk_refusal_files, public.risk_refusal_history from anon, authenticated;
-- Quem registrou e a contratada de quem registrou não podem ser lidos pela API (nome restrito).
grant select (id, organization_id, number, unit_id, sector_id, front_id, location, activity_description,
              condition_reason, activity_situation, situation_evidence, immediate_measure_reported,
              executor_contractor_id, executor_name, identity_visibility, reported_at, status,
              received_by, received_at, handler_name, assessment, forwarding, analysis_evidence,
              event_id, apr_id, permit_id, action_id, feedback, feedback_channel, feedback_at, feedback_by,
              reopen_reason, reopened_at, closed_at, closed_by, created_at, updated_at)
  on public.risk_refusals to authenticated;
grant insert on public.risk_refusals to authenticated;
grant select (id, organization_id, refusal_id, kind, file_path, file_name, created_at)
  on public.risk_refusal_files to authenticated;
grant insert on public.risk_refusal_files to authenticated;
grant select on public.risk_refusal_history to authenticated;

/* ======================= Funções ======================= */

-- Registro pelo celular. O id vem do aparelho: reenviar devolve a mesma recusa.
-- p: {id, organization_id, location, activity_description, condition_reason, activity_situation,
--     situation_evidence, immediate_measure_reported, executor_contractor_id, executor_name,
--     identity_visibility, sector_id, front_id}
create or replace function public.submit_refusal(p jsonb)
returns jsonb language plpgsql security invoker set search_path = public as $f$
declare v_id uuid := (p->>'id')::uuid; n integer;
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  if v_id is null then raise exception 'Envio incompleto (sem identificador).'; end if;
  select number into n from public.risk_refusals where id = v_id;
  if found then return jsonb_build_object('id', v_id, 'number', n, 'repetido', true); end if;
  insert into public.risk_refusals (id, organization_id, location, activity_description, condition_reason,
    activity_situation, situation_evidence, immediate_measure_reported, executor_contractor_id, executor_name,
    identity_visibility, sector_id, front_id, reported_by)
  values (v_id, (p->>'organization_id')::uuid, trim(p->>'location'), trim(p->>'activity_description'),
    trim(p->>'condition_reason'), p->>'activity_situation', nullif(trim(p->>'situation_evidence'), ''),
    nullif(trim(p->>'immediate_measure_reported'), ''), nullif(p->>'executor_contractor_id', '')::uuid,
    nullif(trim(p->>'executor_name'), ''), p->>'identity_visibility', nullif(p->>'sector_id', '')::uuid,
    nullif(p->>'front_id', '')::uuid, auth.uid())
  returning number into n;
  return jsonb_build_object('id', v_id, 'number', n, 'repetido', false);
end;
$f$;

-- Minhas recusas (quem registrou), com a devolutiva.
create or replace function public.my_refusals(p_org uuid)
returns table (id uuid, number integer, status text, reported_at timestamptz, location text,
               activity_description text, feedback text, feedback_channel text, feedback_at timestamptz)
language sql stable security definer set search_path = public as $f$
  select r.id, r.number, r.status, r.reported_at, r.location, r.activity_description,
         r.feedback, r.feedback_channel, r.feedback_at
  from public.risk_refusals r
  where r.organization_id = p_org and r.reported_by = auth.uid()
  order by r.reported_at desc limit 50;
$f$;

-- Quem registrou: o nome só sai para quem trata, e só se a pessoa deixou aberto.
create or replace function public.refusal_reporter(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $f$
  select case
    when r.reported_by = auth.uid() then jsonb_build_object('proprio', true)
    when not public.can_treat_refusal(r.organization_id, r.unit_id) then null
    when r.identity_visibility = 'restrita' then jsonb_build_object('restrita', true)
    else jsonb_build_object(
      'restrita', false,
      'nome', coalesce((select w.full_name from public.workers w
                         where w.organization_id = r.organization_id and w.user_id = r.reported_by limit 1),
                       (select u.email from auth.users u where u.id = r.reported_by)),
      'contratada', (select c.name from public.contractors c where c.id = r.reporter_contractor_id))
  end
  from public.risk_refusals r where r.id = p_id;
$f$;

-- Tratamento. p_acao: receber | tratar | devolutiva | encerrar | reabrir.
-- p (tratar): handler_name, assessment, forwarding, analysis_evidence, event_number, apr_number,
--             permit_number, action_number (vazio = sem vínculo).
-- p (devolutiva): feedback, feedback_channel · p (reabrir): reason · p.de: situação esperada (opcional).
create or replace function public.refusal_action(p_id uuid, p_acao text, p jsonb default '{}'::jsonb)
returns text language plpgsql security definer set search_path = public as $f$
declare
  r public.risk_refusals;
  para text;
  nota text;
  v uuid;
begin
  select * into r from public.risk_refusals where id = p_id for update;
  if not found or not public.can_treat_refusal(r.organization_id, r.unit_id) then
    raise exception 'Sem permissão para tratar esta recusa.';
  end if;
  if p ? 'de' and p->>'de' is distinct from r.status then
    raise exception 'A recusa mudou enquanto você olhava. Recarregue a página.';
  end if;

  if p_acao = 'receber' then
    if r.status <> 'registrada' then raise exception 'Só uma recusa registrada pode ser recebida.'; end if;
    para := 'recebida';
    update public.risk_refusals set status = para, received_by = auth.uid(), received_at = now() where id = p_id;

  elsif p_acao = 'tratar' then
    if r.status not in ('recebida', 'em_tratamento') then
      raise exception 'O tratamento só pode ser editado depois de recebida e antes da devolutiva.';
    end if;
    if length(trim(coalesce(p->>'handler_name', r.handler_name, ''))) = 0 then
      raise exception 'Informe o responsável pelo tratamento.';
    end if;
    para := 'em_tratamento';
    update public.risk_refusals set
      status = para,
      handler_name = coalesce(nullif(trim(p->>'handler_name'), ''), r.handler_name),
      assessment = case when p ? 'assessment' then nullif(trim(p->>'assessment'), '') else r.assessment end,
      forwarding = case when p ? 'forwarding' then nullif(trim(p->>'forwarding'), '') else r.forwarding end,
      analysis_evidence = case when p ? 'analysis_evidence' then nullif(trim(p->>'analysis_evidence'), '') else r.analysis_evidence end
    where id = p_id;
    -- Vínculos pelo número (E-, APR-, PT-, ação). Número inexistente = erro, para não ligar errado.
    if p ? 'event_number' then
      v := null;
      if coalesce(p->>'event_number', '') <> '' then
        select id into v from public.events where organization_id = r.organization_id and number = (p->>'event_number')::int;
        if v is null then raise exception 'Evento % não encontrado.', p->>'event_number'; end if;
      end if;
      update public.risk_refusals set event_id = v where id = p_id;
    end if;
    if p ? 'apr_number' then
      v := null;
      if coalesce(p->>'apr_number', '') <> '' then
        select id into v from public.aprs where organization_id = r.organization_id and number = (p->>'apr_number')::int;
        if v is null then raise exception 'APR % não encontrada.', p->>'apr_number'; end if;
      end if;
      update public.risk_refusals set apr_id = v where id = p_id;
    end if;
    if p ? 'permit_number' then
      v := null;
      if coalesce(p->>'permit_number', '') <> '' then
        select id into v from public.work_permits where organization_id = r.organization_id and number = (p->>'permit_number')::int;
        if v is null then raise exception 'PT % não encontrada.', p->>'permit_number'; end if;
      end if;
      update public.risk_refusals set permit_id = v where id = p_id;
    end if;
    if p ? 'action_number' then
      v := null;
      if coalesce(p->>'action_number', '') <> '' then
        select id into v from public.actions where organization_id = r.organization_id and number = (p->>'action_number')::int;
        if v is null then raise exception 'Ação % não encontrada.', p->>'action_number'; end if;
      end if;
      update public.risk_refusals set action_id = v where id = p_id;
    end if;
    if r.status = 'em_tratamento' then return para; end if;   -- só edição: sem nova linha no histórico
    nota := 'Responsável: ' || coalesce(nullif(trim(p->>'handler_name'), ''), r.handler_name);

  elsif p_acao = 'devolutiva' then
    if r.status <> 'em_tratamento' then raise exception 'A devolutiva é registrada durante o tratamento.'; end if;
    if length(trim(coalesce(p->>'feedback', ''))) = 0 or length(trim(coalesce(p->>'feedback_channel', ''))) = 0 then
      raise exception 'Escreva a devolutiva e o canal usado para dar o retorno.';
    end if;
    para := 'devolutiva_registrada';
    update public.risk_refusals set status = para, feedback = trim(p->>'feedback'),
      feedback_channel = trim(p->>'feedback_channel'), feedback_at = now(), feedback_by = auth.uid()
    where id = p_id;
    nota := 'Canal: ' || trim(p->>'feedback_channel');

  elsif p_acao = 'encerrar' then
    if r.status <> 'devolutiva_registrada' then raise exception 'Só encerra depois de registrar a devolutiva.'; end if;
    if length(trim(coalesce(r.assessment, ''))) = 0 then
      raise exception 'Registre a avaliação da condição antes de encerrar.';
    end if;
    para := 'encerrada';
    update public.risk_refusals set status = para, closed_at = now(), closed_by = auth.uid() where id = p_id;

  elsif p_acao = 'reabrir' then
    if r.status <> 'encerrada' then raise exception 'Só uma recusa encerrada pode ser reaberta.'; end if;
    if length(trim(coalesce(p->>'reason', ''))) = 0 then raise exception 'Informe o motivo da reabertura.'; end if;
    para := 'em_tratamento';
    update public.risk_refusals set status = para, reopen_reason = trim(p->>'reason'), reopened_at = now(),
      closed_at = null, closed_by = null
    where id = p_id;
    nota := trim(p->>'reason');

  else
    raise exception 'Ação desconhecida.';
  end if;

  insert into public.risk_refusal_history (organization_id, refusal_id, from_status, to_status, note, actor)
  values (r.organization_id, p_id, r.status, para, nota, auth.uid());
  return para;
end;
$f$;

create or replace function public.set_emergency_contact(p_org uuid, p_notice text, p_phone text)
returns void language plpgsql security definer set search_path = public as $f$
begin
  if not public.has_role(p_org, array['proprietario', 'admin_ehs']::public.member_role[]) then
    raise exception 'Só o proprietário ou o administrador de SSMA altera o texto de emergência.';
  end if;
  update public.organizations set emergency_notice = nullif(trim(p_notice), ''), emergency_phone = nullif(trim(p_phone), '')
  where id = p_org;
end;
$f$;

/* ======================= Fotos: mesma regra do registro ======================= */
-- Igual ao 0035, com o ramo "recusas" antes da regra "a equipe lê tudo".
create or replace function public.can_read_evidence(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $f$
declare p text[]; org uuid; alvo uuid;
begin
  p := storage.foldername(p_name);
  if coalesce(array_length(p, 1), 0) < 2 or p[1] !~* '^[0-9a-f-]{36}$' then return false; end if;
  org := p[1]::uuid;
  if not public.is_member(org) then return false; end if;
  if p[2] = 'recusas' then
    if coalesce(p[3], '') !~* '^[0-9a-f-]{36}$' then return false; end if;
    alvo := p[3]::uuid;
    return exists (select 1 from public.risk_refusals r where r.id = alvo and r.organization_id = org
                   and (r.reported_by = auth.uid() or public.can_treat_refusal(org, r.unit_id)));
  end if;
  if public.is_staff(org) then return true; end if;
  if p[2] = 'eventos' and coalesce(p[3], '') ~* '^[0-9a-f-]{36}$' then
    alvo := p[3]::uuid;
    return exists (select 1 from public.events e where e.id = alvo and e.organization_id = org
                   and e.reported_by = auth.uid());
  elsif p[2] = 'inspecoes' and coalesce(p[3], '') ~* '^[0-9a-f-]{36}$' then
    alvo := p[3]::uuid;
    return exists (select 1 from public.inspections i where i.id = alvo and i.organization_id = org)
           and public.can_see_inspection(alvo);
  elsif p[2] ~* '^[0-9a-f-]{36}$' then
    alvo := p[2]::uuid;
    return exists (select 1 from public.actions a where a.id = alvo and a.organization_id = org
                   and (public.owns_worker(a.responsible_id) or a.created_by = auth.uid()));
  end if;
  return false;
end;
$f$;

revoke all on function public.can_see_refusal(uuid, boolean), public.can_attach_refusal_file(uuid, text) from public, anon;
grant execute on function public.can_see_refusal(uuid, boolean), public.can_attach_refusal_file(uuid, text) to authenticated;
revoke all on function public.can_treat_refusal(uuid, uuid), public.submit_refusal(jsonb), public.my_refusals(uuid),
  public.refusal_reporter(uuid), public.refusal_action(uuid, text, jsonb), public.set_emergency_contact(uuid, text, text)
  from public, anon;
grant execute on function public.can_treat_refusal(uuid, uuid), public.submit_refusal(jsonb), public.my_refusals(uuid),
  public.refusal_reporter(uuid), public.refusal_action(uuid, text, jsonb), public.set_emergency_contact(uuid, text, text)
  to authenticated;
revoke all on function public.risk_refusal_guard(), public.risk_refusal_registered(), public.risk_refusal_file_check()
  from public, anon;

  $sql$;
end $migracao$;

select '0037: pronto no banco' as resultado where to_regclass('public.risk_refusals') is not null;
