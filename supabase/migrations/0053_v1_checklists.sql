-- EHS One · 0053 · V1 comercial: volta o módulo Checklists digitais
--
-- O que faz (pedido do Raul em 05/12, antes da Etapa 5):
--   1. Recria as 5 tabelas dos checklists (modelos, itens, inspeções, respostas e assinaturas),
--      do mesmo jeito que eram antes do 0050, mas sem Frentes de serviço (que saíram da V1).
--   2. Recria as funções: concluir checklist (cada "Não" vira um desvio em Eventos, com a foto),
--      envio pelo celular (também sem internet, reenviado depois), resultado (% de atendimento =
--      Sim ÷ (Sim + Não)), travas da assinatura com hash.
--   3. Liga de novo o desvio ao checklist que o gerou (events.inspection_id e inspection_answer_id).
--   4. Fotos dos checklists: quem fez o checklist e a equipe veem.
--   5. Põe "Checklists digitais" no catálogo e em todos os planos (como era antes do 0050).
--   6. Mesmas regras da V1: empresa suspensa, cancelada ou vencida não grava; módulo desligado
--      esconde os dados; Auditor só consulta; administrador grava só com verificação em duas etapas.
--   7. Painel de indicadores volta a mostrar os checklists.
--
-- Os 30 modelos da biblioteca (model_library) continuam lá: é só adicionar de novo em Checklists > Modelos.
-- Os checklists antigos não voltam (só existem na cópia do banco de 05/12).
-- Não apaga nada. Pode rodar mais de uma vez. Precisa do 0052 rodado antes.

begin;
set local client_min_messages = warning;

do $guarda$
begin
  if to_regprocedure('public.mfa_ok()') is null then
    raise exception 'Rode antes o 0052_v1_auditor_mfa.sql.';
  end if;
end
$guarda$;

-- ---------------------------------------------------------------------------
-- 1. Tabelas
-- ---------------------------------------------------------------------------
create table if not exists public.checklist_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  description text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  library_code text,
  equipment text,
  signature_roles text[] not null default '{}'
);

create table if not exists public.checklist_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  template_id uuid not null references public.checklist_templates(id) on delete cascade,
  position integer not null default 0,
  question text not null check (length(trim(question)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  allow_na boolean not null default true,
  critical boolean not null default false,
  photo_required boolean not null default false
);
create index if not exists checklist_items_template_idx on public.checklist_items (template_id, position);

create table if not exists public.inspections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  number integer not null,
  template_id uuid not null references public.checklist_templates(id) on delete restrict,
  sector_id uuid references public.sectors(id) on delete set null,
  location text,
  inspected_on date not null default current_date,
  inspector text,
  status text not null default 'em_andamento' check (status in ('em_andamento', 'concluida')),
  notes text,
  concluded_at timestamptz,
  created_by uuid default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  equipment_tag text,
  inspected_at time,
  inspector_document text,
  company_name text,
  form_version_id uuid references public.form_definition_versions(id) on delete restrict,
  extra jsonb not null default '{}',
  client_op_id uuid,
  received_at timestamptz not null default now(),
  unique (organization_id, number)
);
create unique index if not exists inspections_op_idx on public.inspections (organization_id, client_op_id) where client_op_id is not null;
create index if not exists inspections_org_idx on public.inspections (organization_id, inspected_on desc);

create table if not exists public.inspection_answers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  inspection_id uuid not null references public.inspections(id) on delete cascade,
  item_id uuid references public.checklist_items(id) on delete set null,
  question text not null,
  position integer not null default 0,
  answer text check (answer in ('conforme', 'nao_conforme', 'na')),
  comment text,
  photo_path text,
  photo_name text,
  action_id uuid references public.actions(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  allow_na boolean not null default true,
  critical boolean not null default false,
  photo_required boolean not null default false,
  na_reason text,
  event_id uuid references public.events(id) on delete set null,
  unique (inspection_id, item_id)
);
create unique index if not exists inspection_answers_event_idx on public.inspection_answers (event_id) where event_id is not null;

create table if not exists public.inspection_signatures (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  inspection_id uuid not null references public.inspections(id) on delete cascade,
  role text not null check (length(trim(role)) > 0),
  signer_name text not null check (length(trim(signer_name)) > 1),
  signer_document text not null check (length(trim(signer_document)) > 0),
  image text not null check (image like 'data:image/png;base64,%' and length(image) < 300000),
  signed_at timestamptz not null default now(),
  ip text,
  device text,
  hash text not null default '',
  user_id uuid default auth.uid() references auth.users(id),
  unique (inspection_id, role)
);

-- Desvio gerado por um "Não" do checklist
alter table public.events
  add column if not exists inspection_id uuid references public.inspections(id) on delete set null,
  add column if not exists inspection_answer_id uuid references public.inspection_answers(id) on delete set null;
create index if not exists events_inspection_idx on public.events (inspection_id) where inspection_id is not null;
create unique index if not exists events_inspection_answer_idx on public.events (inspection_answer_id) where inspection_answer_id is not null;

-- ---------------------------------------------------------------------------
-- 2. Funções (iguais às de antes do 0050, sem Frentes de serviço)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.can_edit_inspection(p uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $f$
  select exists (select 1 from public.inspections i where i.id = p and (
    public.has_role(i.organization_id, array['proprietario','admin_ehs','gestor']::public.member_role[])
    or (i.created_by = auth.uid() and i.status = 'em_andamento')));$f$;

CREATE OR REPLACE FUNCTION public.can_see_inspection(p uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $f$
  select exists (select 1 from public.inspections i where i.id = p
    and (public.is_staff(i.organization_id) or i.created_by = auth.uid()));$f$;

CREATE OR REPLACE FUNCTION public.conclude_inspection(p_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $f$
declare
  insp record;
  faltam integer;
  lista text;
  r record;
  ev uuid;
  n integer := 0;
begin
  -- Já concluída (reenvio do celular ou duplo clique): nada a fazer, para quem pode ver.
  if public.can_see_inspection(p_id)
     and exists (select 1 from public.inspections where id = p_id and status = 'concluida') then
    return 0;
  end if;
  if not public.can_edit_inspection(p_id) then
    raise exception 'Sem permissão para concluir esta inspeção.';
  end if;
  select i.*, t.name as modelo into insp
  from public.inspections i join public.checklist_templates t on t.id = i.template_id
  where i.id = p_id for update of i;
  if insp.status = 'concluida' then return 0; end if;

  select count(*) into faltam from public.inspection_answers where inspection_id = p_id and answer is null;
  if faltam > 0 then
    raise exception 'Responda todas as perguntas antes de concluir (faltam %).', faltam;
  end if;
  select string_agg((position)::text, ', ' order by position) into lista from public.inspection_answers
   where inspection_id = p_id and answer = 'na' and not allow_na;
  if lista is not null then
    raise exception 'O(s) item(ns) % não aceita(m) "Não se aplica".', lista;
  end if;
  select string_agg((position)::text, ', ' order by position) into lista from public.inspection_answers
   where inspection_id = p_id and answer = 'na' and coalesce(trim(na_reason), '') = '';
  if lista is not null then
    raise exception 'Justifique o "Não se aplica" do(s) item(ns) %.', lista;
  end if;
  select string_agg((position)::text, ', ' order by position) into lista from public.inspection_answers
   where inspection_id = p_id and answer = 'nao_conforme' and coalesce(trim(comment), '') = '';
  if lista is not null then
    raise exception 'Descreva a condição observada em cada "Não" (item(ns) %).', lista;
  end if;
  select string_agg((position)::text, ', ' order by position) into lista from public.inspection_answers
   where inspection_id = p_id and answer = 'nao_conforme' and photo_required and photo_path is null;
  if lista is not null then
    raise exception 'O(s) item(ns) % exige(m) foto quando a resposta é "Não".', lista;
  end if;

  -- Um desvio por "Não" ainda sem desvio. O índice único em events.inspection_answer_id impede o segundo.
  -- "Não" de antes do 0036 que já virou ação (action_id) não gera desvio ao reconcluir.
  for r in
    select a.* from public.inspection_answers a
    where a.inspection_id = p_id and a.answer = 'nao_conforme' and a.event_id is null and a.action_id is null
    order by a.position
  loop
    insert into public.events (organization_id, kind, status, occurred_at, sector_id, location, description,
                               reported_by, origin, inspection_id, inspection_answer_id, equipment_tag)
    values (insp.organization_id, 'desvio_seguranca', 'relatado',
            (insp.inspected_on + coalesce(insp.inspected_at, time '12:00')) at time zone 'America/Sao_Paulo',
            insp.sector_id, insp.location,
            format('Checklist %s · %s, item %s: %s · Condição observada: %s',
                   'I-' || lpad(insp.number::text, 4, '0'), insp.modelo, r.position, r.question, r.comment),
            insp.created_by, 'checklist', p_id, r.id, insp.equipment_tag)
    on conflict (inspection_answer_id) where inspection_answer_id is not null do nothing
    returning id into ev;
    if ev is null then
      select id into ev from public.events where inspection_answer_id = r.id;
    end if;
    if r.photo_path is not null and not exists (select 1 from public.event_files where event_id = ev and file_path = r.photo_path) then
      insert into public.event_files (organization_id, event_id, file_path, file_name, created_by)
      values (insp.organization_id, ev, r.photo_path, r.photo_name, insp.created_by);
    end if;
    update public.inspection_answers set event_id = ev where id = r.id;
    n := n + 1;
  end loop;

  update public.inspections set status = 'concluida', concluded_at = now() where id = p_id;
  return n;
end;$f$;

CREATE OR REPLACE FUNCTION public.inspection_answer_copy_item()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $f$
declare it record;
begin
  if new.item_id is not null then
    select allow_na, critical, photo_required into it from public.checklist_items where id = new.item_id;
    if found then
      new.allow_na := it.allow_na; new.critical := it.critical; new.photo_required := it.photo_required;
    end if;
  end if;
  return new;
end;$f$;

CREATE OR REPLACE FUNCTION public.inspection_answer_flags_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $f$
begin
  new.allow_na := old.allow_na; new.critical := old.critical; new.photo_required := old.photo_required;
  if new.answer is distinct from 'na' then new.na_reason := null; end if;
  if old.event_id is not null and new.event_id is distinct from old.event_id then
    raise exception 'O desvio ligado a este item não muda.';
  end if;
  return new;
end;$f$;

CREATE OR REPLACE FUNCTION public.inspection_result(p_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $f$
  with a as (
    select count(*) filter (where answer = 'conforme') as sim,
           count(*) filter (where answer = 'nao_conforme') as nao,
           count(*) filter (where answer = 'na') as na,
           count(*) filter (where answer is null) as sem_resposta,
           count(*) filter (where answer = 'nao_conforme' and critical) as criticos
    from public.inspection_answers where inspection_id = p_id
  ), i as (select status from public.inspections where id = p_id)
  select case when not public.can_see_inspection(p_id) then null else jsonb_build_object(
    'sim', a.sim, 'nao', a.nao, 'na', a.na, 'sem_resposta', a.sem_resposta,
    'aplicaveis', a.sim + a.nao,
    'percentual', case when i.status = 'concluida' and a.sim + a.nao > 0
                       then floor(100.0 * a.sim / (a.sim + a.nao)) end,
    'rotulo', case when i.status <> 'concluida' then 'Em andamento'
                   when a.sim + a.nao = 0 then 'Sem itens aplicáveis'
                   else floor(100.0 * a.sim / (a.sim + a.nao))::text || '%' end,
    'falha_critica', a.criticos > 0,
    'itens_criticos_com_nao', a.criticos) end
  from a, i;$f$;

CREATE OR REPLACE FUNCTION public.inspection_same_org_check()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $f$
declare a uuid; b uuid;
begin
  if tg_table_name = 'checklist_items' then
    select organization_id into a from public.checklist_templates where id = new.template_id;
    b := a;
  elsif tg_table_name = 'inspections' then
    select organization_id into a from public.checklist_templates where id = new.template_id;
    b := a;
    if new.sector_id is not null then
      select organization_id into b from public.sectors where id = new.sector_id;
    end if;
  elsif tg_table_name = 'inspection_answers' then
    select organization_id into a from public.inspections where id = new.inspection_id;
    b := a;
    if new.action_id is not null then
      select organization_id into b from public.actions where id = new.action_id;
    end if;
  end if;
  if a is distinct from new.organization_id or b is distinct from new.organization_id then
    raise exception 'registro de outra empresa';
  end if;
  return new;
end;$f$;

CREATE OR REPLACE FUNCTION public.inspection_signature_stamp()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $f$
declare insp record; respostas text;
begin
  select organization_id, status, number, equipment_tag, inspected_on into insp
  from public.inspections where id = new.inspection_id;
  if insp.organization_id is distinct from new.organization_id then
    raise exception 'registro de outra empresa';
  end if;
  if insp.status <> 'concluida' then
    raise exception 'Conclua a inspeção antes de assinar.';
  end if;
  new.signed_at := now();
  new.user_id := auth.uid();
  new.ip := left(new.ip, 100);
  new.device := left(new.device, 300);
  select string_agg(position || ':' || question || '=' || coalesce(answer, '') || '|' || coalesce(comment, ''), ';' order by position)
    into respostas from public.inspection_answers where inspection_id = new.inspection_id;
  new.hash := encode(sha256(convert_to(concat_ws('#',
    new.inspection_id, insp.number, insp.equipment_tag, insp.inspected_on, respostas,
    new.role, new.signer_name, new.signer_document, new.signed_at, new.ip, new.device, new.image), 'UTF8')), 'hex');
  return new;
end;$f$;

CREATE OR REPLACE FUNCTION public.inspection_signed_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $f$
declare insp uuid; org uuid;
begin
  if tg_table_name = 'inspections' then insp := old.id; org := old.organization_id;
  else insp := old.inspection_id; org := old.organization_id; end if;
  if not exists (select 1 from public.organizations where id = org) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_table_name = 'inspection_answers' and tg_op = 'UPDATE' then
    if (new.answer, new.comment, new.photo_path, new.question, new.na_reason)
       is not distinct from (old.answer, old.comment, old.photo_path, old.question, old.na_reason) then
      return new; -- só o vínculo com ação ou desvio mudou
    end if;
  end if;
  if exists (select 1 from public.inspection_signatures s where s.inspection_id = insp) then
    raise exception 'Inspeção assinada: não pode mais ser alterada nem excluída.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;$f$;

CREATE OR REPLACE FUNCTION public.submit_inspection(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $f$
declare
  v_id uuid := (p->>'id')::uuid;
  v_tpl uuid := (p->>'template_id')::uuid;
  org uuid;
  existe record;
  it record;
  ans jsonb;
  resp text;
  n integer := 0;
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  if v_id is null or v_tpl is null then raise exception 'Envio incompleto (sem identificador ou modelo).'; end if;
  select id, status, created_by into existe from public.inspections where id = v_id;
  if found then
    if existe.created_by is distinct from auth.uid() then raise exception 'Identificador de envio já usado.'; end if;
    return jsonb_build_object('id', v_id, 'repetido', true, 'status', existe.status);
  end if;
  select organization_id into org from public.checklist_templates where id = v_tpl and active;
  if org is null or not public.is_member(org) then raise exception 'Modelo de checklist não encontrado ou inativo.'; end if;
  if exists (select 1 from public.checklist_templates where id = v_tpl and equipment is not null)
     and coalesce(trim(p->>'equipment_tag'), '') = '' then
    raise exception 'Informe a TAG do equipamento.';
  end if;

  insert into public.inspections (id, organization_id, template_id, sector_id, location, equipment_tag,
                                  inspected_on, inspected_at, inspector, inspector_document, company_name, notes,
                                  client_op_id, created_by)
  values (v_id, org, v_tpl, nullif(p->>'sector_id', '')::uuid, nullif(trim(p->>'location'), ''),
          nullif(trim(p->>'equipment_tag'), ''),
          coalesce(nullif(p->>'inspected_on', '')::date, current_date), nullif(p->>'inspected_at', '')::time,
          nullif(trim(p->>'inspector'), ''), nullif(trim(p->>'inspector_document'), ''),
          nullif(trim(p->>'company_name'), ''), nullif(trim(p->>'notes'), ''), v_id, auth.uid());

  for it in select id, position, question from public.checklist_items where template_id = v_tpl order by position loop
    select x into ans from jsonb_array_elements(coalesce(p->'answers', '[]'::jsonb)) x
     where x->>'item_id' = it.id::text limit 1;
    resp := case ans->>'answer' when 'sim' then 'conforme' when 'nao' then 'nao_conforme' when 'na' then 'na'
                                when 'conforme' then 'conforme' when 'nao_conforme' then 'nao_conforme' end;
    if ans->>'photo_path' is not null and ans->>'photo_path' not like org::text || '/inspecoes/' || v_id::text || '/%' then
      raise exception 'Caminho de foto inválido.';
    end if;
    insert into public.inspection_answers (organization_id, inspection_id, item_id, position, question, answer,
                                           comment, na_reason, photo_path, photo_name)
    values (org, v_id, it.id, it.position, it.question, resp, nullif(trim(ans->>'comment'), ''),
            nullif(trim(ans->>'na_reason'), ''), ans->>'photo_path', ans->>'photo_name');
  end loop;

  if coalesce((p->>'concluir')::boolean, false) then
    n := public.conclude_inspection(v_id);
  end if;
  return jsonb_build_object('id', v_id, 'repetido', false, 'desvios', n,
                            'status', (select status from public.inspections where id = v_id));
end;
$f$;

-- O relato do desvio guarda de qual checklist ele veio, e o checklist precisa ser da mesma empresa.
create or replace function public.events_relato_guard()
returns trigger language plpgsql security definer set search_path = public as $f$
declare o uuid;
begin
  if tg_op = 'INSERT' then
    new.reported_kind := new.kind;
    new.reported_description := new.description;
    new.reported_risk_type := new.risk_type;
    new.validated_kind := null; new.validated_risk_type := null; new.validated_severity := null;
    new.validated_probability := null; new.validated_by := null; new.validated_at := null; new.validation_reason := null;
    if new.inspection_id is not null then
      select organization_id into o from public.inspections where id = new.inspection_id;
      if o is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
    end if;
  else
    -- O relato não muda.
    new.reported_kind := old.reported_kind; new.reported_description := old.reported_description;
    new.reported_risk_type := old.reported_risk_type; new.reported_by := old.reported_by;
    new.origin := old.origin; new.client_op_id := old.client_op_id;
    new.inspection_id := old.inspection_id; new.inspection_answer_id := old.inspection_answer_id;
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

-- Fotos: a pasta <empresa>/inspecoes/<checklist>/ é vista por quem pode ver o checklist.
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

-- ---------------------------------------------------------------------------
-- 3. Gatilhos
-- ---------------------------------------------------------------------------
drop trigger if exists checklist_templates_audit on public.checklist_templates;
create trigger checklist_templates_audit after insert or update or delete on public.checklist_templates for each row execute function public.audit_row();
drop trigger if exists checklist_templates_touch on public.checklist_templates;
create trigger checklist_templates_touch before update on public.checklist_templates for each row execute function public.touch_updated_at();

drop trigger if exists checklist_items_audit on public.checklist_items;
create trigger checklist_items_audit after insert or update or delete on public.checklist_items for each row execute function public.audit_row();
drop trigger if exists checklist_items_same_org on public.checklist_items;
create trigger checklist_items_same_org before insert or update on public.checklist_items for each row execute function public.inspection_same_org_check();
drop trigger if exists checklist_items_touch on public.checklist_items;
create trigger checklist_items_touch before update on public.checklist_items for each row execute function public.touch_updated_at();

drop trigger if exists inspections_audit on public.inspections;
create trigger inspections_audit after insert or update or delete on public.inspections for each row execute function public.audit_row();
drop trigger if exists inspections_form_version on public.inspections;
create trigger inspections_form_version before insert or update of form_version_id on public.inspections for each row execute function public.form_version_link_check();
drop trigger if exists inspections_number on public.inspections;
create trigger inspections_number before insert on public.inspections for each row execute function public.next_doc_number();
drop trigger if exists inspections_same_org on public.inspections;
create trigger inspections_same_org before insert or update on public.inspections for each row execute function public.inspection_same_org_check();
drop trigger if exists inspections_signed_lock on public.inspections;
create trigger inspections_signed_lock before update or delete on public.inspections for each row execute function public.inspection_signed_lock();
drop trigger if exists inspections_touch on public.inspections;
create trigger inspections_touch before update on public.inspections for each row execute function public.touch_updated_at();

drop trigger if exists inspection_answers_audit on public.inspection_answers;
create trigger inspection_answers_audit after insert or update or delete on public.inspection_answers for each row execute function public.audit_row();
drop trigger if exists inspection_answers_copy_item on public.inspection_answers;
create trigger inspection_answers_copy_item before insert on public.inspection_answers for each row execute function public.inspection_answer_copy_item();
drop trigger if exists inspection_answers_flags_lock on public.inspection_answers;
create trigger inspection_answers_flags_lock before update on public.inspection_answers for each row execute function public.inspection_answer_flags_lock();
drop trigger if exists inspection_answers_same_org on public.inspection_answers;
create trigger inspection_answers_same_org before insert or update on public.inspection_answers for each row execute function public.inspection_same_org_check();
drop trigger if exists inspection_answers_signed_lock on public.inspection_answers;
create trigger inspection_answers_signed_lock before update or delete on public.inspection_answers for each row execute function public.inspection_signed_lock();
drop trigger if exists inspection_answers_touch on public.inspection_answers;
create trigger inspection_answers_touch before update on public.inspection_answers for each row execute function public.touch_updated_at();

drop trigger if exists inspection_signatures_audit on public.inspection_signatures;
create trigger inspection_signatures_audit after insert on public.inspection_signatures for each row execute function public.audit_row();
drop trigger if exists inspection_signatures_lock on public.inspection_signatures;
create trigger inspection_signatures_lock before update or delete on public.inspection_signatures for each row execute function public.inspection_signed_lock();
drop trigger if exists inspection_signatures_stamp on public.inspection_signatures;
create trigger inspection_signatures_stamp before insert on public.inspection_signatures for each row execute function public.inspection_signature_stamp();

-- Situação da empresa, módulo, Auditor e MFA (mesma regra do 0051/0052)
do $gatilhos$
declare t text;
begin
  foreach t in array array['checklist_templates', 'checklist_items', 'inspections', 'inspection_answers', 'inspection_signatures'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_estado_empresa', t);
    execute format('create trigger %I before insert or update or delete on public.%I
                    for each row execute function public.guard_org_write(%L)', t || '_estado_empresa', t, 'inspecoes');
  end loop;
end
$gatilhos$;

-- ---------------------------------------------------------------------------
-- 4. Regras de acesso (RLS)
-- ---------------------------------------------------------------------------
alter table public.checklist_templates enable row level security;
alter table public.checklist_items enable row level security;
alter table public.inspections enable row level security;
alter table public.inspection_answers enable row level security;
alter table public.inspection_signatures enable row level security;

drop policy if exists checklist_templates_select on public.checklist_templates;
create policy checklist_templates_select on public.checklist_templates for select using (public.is_member(organization_id));
drop policy if exists checklist_templates_write on public.checklist_templates;
create policy checklist_templates_write on public.checklist_templates
  using (public.has_role(organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[]))
  with check (public.has_role(organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[]));

drop policy if exists checklist_items_select on public.checklist_items;
create policy checklist_items_select on public.checklist_items for select using (public.is_member(organization_id));
drop policy if exists checklist_items_write on public.checklist_items;
create policy checklist_items_write on public.checklist_items
  using (public.has_role(organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[]))
  with check (public.has_role(organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[]));

drop policy if exists inspections_select on public.inspections;
create policy inspections_select on public.inspections for select
  using (public.is_staff(organization_id) or created_by = auth.uid());
drop policy if exists inspections_insert on public.inspections;
create policy inspections_insert on public.inspections for insert
  with check (public.is_member(organization_id) and created_by = auth.uid() and status = 'em_andamento');
drop policy if exists inspections_update on public.inspections;
create policy inspections_update on public.inspections for update
  using (public.can_edit_inspection(id))
  with check (public.has_role(organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[])
              or (created_by = auth.uid() and status = 'em_andamento'));
drop policy if exists inspections_delete on public.inspections;
create policy inspections_delete on public.inspections for delete using (public.can_edit_inspection(id));

drop policy if exists inspection_answers_select on public.inspection_answers;
create policy inspection_answers_select on public.inspection_answers for select using (public.can_see_inspection(inspection_id));
drop policy if exists inspection_answers_write on public.inspection_answers;
create policy inspection_answers_write on public.inspection_answers
  using (public.can_edit_inspection(inspection_id)) with check (public.can_edit_inspection(inspection_id));

drop policy if exists inspection_signatures_select on public.inspection_signatures;
create policy inspection_signatures_select on public.inspection_signatures for select using (public.can_see_inspection(inspection_id));
drop policy if exists inspection_signatures_insert on public.inspection_signatures;
create policy inspection_signatures_insert on public.inspection_signatures for insert
  with check (public.can_see_inspection(inspection_id) and public.is_member(organization_id) and user_id = auth.uid());

-- Leitura só com a empresa liberada e o módulo ligado (restritiva, soma-se às de cima)
do $leitura$
declare t text;
begin
  foreach t in array array['checklist_templates', 'checklist_items', 'inspections', 'inspection_answers', 'inspection_signatures'] loop
    execute format('drop policy if exists %I on public.%I', t || '_estado_empresa', t);
    execute format('create policy %I on public.%I as restrictive for select to authenticated
                    using (organization_id in (select public.orgs_com_modulo(%L)) or (select public.is_platform_admin()))',
                   t || '_estado_empresa', t, 'inspecoes');
  end loop;
end
$leitura$;

grant select, insert, update, delete on public.checklist_templates, public.checklist_items, public.inspections,
  public.inspection_answers, public.inspection_signatures to authenticated;
revoke all on public.checklist_templates, public.checklist_items, public.inspections,
  public.inspection_answers, public.inspection_signatures from anon;

revoke execute on function public.conclude_inspection(uuid), public.submit_inspection(jsonb),
  public.inspection_result(uuid), public.can_see_inspection(uuid), public.can_edit_inspection(uuid) from public, anon;
grant execute on function public.conclude_inspection(uuid), public.submit_inspection(jsonb),
  public.inspection_result(uuid), public.can_see_inspection(uuid), public.can_edit_inspection(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Catálogo: módulo e planos
-- ---------------------------------------------------------------------------
insert into public.modules (code, name, sort) values ('inspecoes', 'Checklists digitais', 90)
on conflict (code) do update set name = excluded.name, sort = excluded.sort;

insert into public.plan_modules (plan, module_code)
select p.code, 'inspecoes' from public.plans p
where p.code in ('teste', 'essencial', 'profissional', 'empresa', 'consultor')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 6. Painel de indicadores com os checklists (e o Auditor pode consultar)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.painel_indicadores(p_org uuid, p_ano integer, p_unidade uuid DEFAULT NULL::uuid, p_setor uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $f$
declare
  ini date := make_date(p_ano, 1, 1);
  fim date := make_date(p_ano + 1, 1, 1);
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  setores uuid[];
  filtra boolean := p_unidade is not null or p_setor is not null;
  meses jsonb;
  tipos jsonb;
  acoes jsonb;
  insp jsonb;
begin
  if not exists (select 1 from public.memberships m where m.organization_id = p_org and m.user_id = auth.uid()
                 and m.role::text in ('proprietario', 'admin_ehs', 'gestor', 'medico', 'consultor', 'executivo', 'auditor')) then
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

  if public.has_module(p_org, 'inspecoes') then
    with i as (
      select i.status, extract(month from i.inspected_on)::int as mes, a.answer
      from public.inspections i left join public.inspection_answers a on a.inspection_id = i.id
      where i.organization_id = p_org and i.inspected_on >= ini and i.inspected_on < fim
        and (not filtra or i.sector_id = any(setores))
    )
    select jsonb_build_object(
      'concluidas', (select count(*) from public.inspections x where x.organization_id = p_org and x.status = 'concluida'
                       and x.inspected_on >= ini and x.inspected_on < fim and (not filtra or x.sector_id = any(setores))),
      'conformes', count(*) filter (where answer = 'conforme'),
      'naoConformidades', count(*) filter (where answer = 'nao_conforme'),
      'porMes', (select jsonb_agg(jsonb_build_array(
                   (select count(*) from i i2 where i2.mes = s.mes and i2.answer = 'conforme'),
                   (select count(*) from i i2 where i2.mes = s.mes and i2.answer = 'nao_conforme')) order by s.mes)
                 from generate_series(1, 12) s(mes)))
    into insp from i;
  end if;

  return jsonb_build_object('meses', meses, 'porTipo', tipos, 'acoes', acoes, 'inspecoes', insp);
end;
$f$;

commit;
