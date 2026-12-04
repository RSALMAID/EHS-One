-- EHS One · 0035 · Frentes de serviço, permissões operacionais e motor de modelos (Passo 1)
--
-- O que cria:
--   1. Frente de serviço (work_fronts) e equipe da frente (front_members): o ponto de encontro
--      do Dossiê. Cada registro (APR, PT, inspeção, evento, ação) ganha front_id opcional.
--   2. Permissões operacionais por pessoa e unidade (member_capabilities): emitir PT,
--      aprovar APR, tratar recusa, validar desvio, gerir frentes, validar modelo.
--   3. Motor de modelos: definição (form_definitions) e versão (form_definition_versions).
--      Versão publicada não muda mais; corrigir = nova versão. Cinco modelos iniciais
--      (checklist de pré-uso, desvio, recusa ao risco, APR por etapas, PT geral) entram
--      publicados e "pendentes de validação local".
--   4. Colunas para o celular não duplicar envios (client_op_id) e para guardar a versão
--      do modelo usada (form_version_id) e campos extras do modelo (extra).
--   5. Fotos do bucket "evidencias": a equipe vê tudo; os demais só as fotos dos registros
--      que podem ver (antes, qualquer membro da empresa lia qualquer foto, até contratadas).
--
-- Só acrescenta: nenhuma tabela ou dado existente é apagado. A única regra existente que muda
-- é a leitura de fotos (item 5). Para desfazer: 0035_reverter.sql.
--
-- Pode rodar mais de uma vez: se já foi rodado neste banco, não faz nada.

do $migracao$
begin
  if to_regclass('public.work_fronts') is not null then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;
  execute $sql$

insert into public.modules (code, name, sort) values ('frentes', 'Frentes de serviço', 95)
on conflict (code) do nothing;
insert into public.plan_modules (plan, module_code)
select p, 'frentes' from unnest(array['teste', 'profissional', 'empresa', 'consultor']) as p
on conflict do nothing;

/* ======================= 1. Permissões operacionais ======================= */

create table public.member_capabilities (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  user_id          uuid not null references auth.users(id) on delete cascade,
  capability       text not null check (capability in
                   ('emitir_pt', 'aprovar_apr', 'tratar_recusa', 'validar_desvio', 'gerir_frentes', 'validar_modelo')),
  unit_id          uuid references public.units(id) on delete cascade,   -- vazio = todas as unidades
  granted_by       uuid references auth.users(id) default auth.uid(),
  granted_at       timestamptz not null default now(),
  revoked_at       timestamptz,
  revoked_by       uuid references auth.users(id),
  revoke_reason    text,
  check (revoked_at is null or length(trim(coalesce(revoke_reason, ''))) > 0)
);
create unique index member_capabilities_ativa_idx on public.member_capabilities
  (organization_id, user_id, capability, coalesce(unit_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where revoked_at is null;

-- A pessoa tem a permissão nesta unidade? (sem unidade informada: só permissões "todas as unidades")
create or replace function public.has_capability(p_org uuid, p_capability text, p_unit uuid default null)
returns boolean language sql stable security definer set search_path = public as $f$
  select public.is_member(p_org) and exists (
    select 1 from public.member_capabilities c
    where c.organization_id = p_org and c.user_id = auth.uid() and c.capability = p_capability
      and c.revoked_at is null and (c.unit_id is null or c.unit_id = p_unit));
$f$;

/* ======================= 2. Frente de serviço ======================= */

create table public.work_fronts (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references public.organizations(id) on delete cascade,
  number                 integer not null,
  title                  text not null check (length(trim(title)) > 0),     -- atividade
  order_ref              text,              -- ordem, OS ou atividade de origem
  source_kind            text not null default 'manual' check (source_kind in ('manual', 'importacao')),
  source_file            text,              -- planilha de origem, se importada
  source_row             integer,           -- linha da planilha
  source_data            jsonb,             -- linha original preservada como veio
  unit_id                uuid references public.units(id) on delete set null,
  sector_id              uuid references public.sectors(id) on delete set null,     -- área
  location               text,                                                      -- local
  equipment_tag          text,                                                      -- ativo (etiqueta)
  contractor_id          uuid references public.contractors(id) on delete set null, -- executante; vazio = própria empresa
  responsible_worker_id  uuid references public.workers(id) on delete set null,
  planned_start          timestamptz,
  planned_end            timestamptz,
  status                 text not null default 'planejada'
                         check (status in ('planejada', 'em_preparacao', 'em_execucao', 'encerrada', 'cancelada')),
  status_reason          text,
  closed_at              timestamptz,
  closed_by              uuid references auth.users(id),
  closing_notes          text,
  client_op_id           uuid,
  created_by             uuid references auth.users(id) default auth.uid(),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (organization_id, number),
  check (planned_end is null or planned_start is null or planned_end >= planned_start)
);
create index work_fronts_org_idx on public.work_fronts(organization_id, status, planned_start);
create unique index work_fronts_op_idx on public.work_fronts(organization_id, client_op_id) where client_op_id is not null;
create trigger work_fronts_number before insert on public.work_fronts
  for each row execute function public.next_doc_number();

create table public.front_members (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  front_id         uuid not null references public.work_fronts(id) on delete cascade,
  worker_id        uuid not null references public.workers(id) on delete restrict,
  role             text not null default 'executante'
                   check (role in ('responsavel', 'executante', 'supervisor', 'vigia', 'apoio')),
  added_by         uuid references auth.users(id) default auth.uid(),
  added_at         timestamptz not null default now(),
  removed_at       timestamptz,
  removed_by       uuid references auth.users(id),
  remove_reason    text
);
create unique index front_members_ativo_idx on public.front_members(front_id, worker_id, role) where removed_at is null;
create index front_members_worker_idx on public.front_members(worker_id);

-- Mesma empresa em tudo que a frente aponta.
create or replace function public.front_same_org_check()
returns trigger language plpgsql security definer set search_path = public as $f$
declare o uuid;
begin
  if tg_table_name = 'work_fronts' then
    if new.unit_id is not null then
      select organization_id into o from public.units where id = new.unit_id;
      if o is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
    end if;
    if new.sector_id is not null then
      select organization_id into o from public.sectors where id = new.sector_id;
      if o is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
    end if;
    if new.contractor_id is not null then
      select organization_id into o from public.contractors where id = new.contractor_id;
      if o is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
    end if;
    if new.responsible_worker_id is not null then
      select organization_id into o from public.workers where id = new.responsible_worker_id;
      if o is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
    end if;
  elsif tg_table_name = 'front_members' then
    select organization_id into o from public.work_fronts where id = new.front_id;
    if o is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
    select organization_id into o from public.workers where id = new.worker_id;
    if o is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
  elsif tg_table_name = 'member_capabilities' then
    if new.unit_id is not null then
      select organization_id into o from public.units where id = new.unit_id;
      if o is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
    end if;
    if not exists (select 1 from public.memberships m
                   where m.organization_id = new.organization_id and m.user_id = new.user_id) then
      raise exception 'A pessoa não é membro desta empresa.';
    end if;
  end if;
  return new;
end;
$f$;

-- Quem vê a frente: equipe da empresa, a contratada executante e quem está na equipe da frente.
create or replace function public.can_see_front(p uuid)
returns boolean language sql stable security definer set search_path = public as $f$
  select exists (select 1 from public.work_fronts f where f.id = p and (
    public.is_staff(f.organization_id)
    or (f.contractor_id is not null and f.contractor_id = public.my_contractor(f.organization_id))
    or public.owns_worker(f.responsible_worker_id)
    or exists (select 1 from public.front_members m
               where m.front_id = f.id and m.removed_at is null and public.owns_worker(m.worker_id))));
$f$;

-- Quem altera a frente: proprietário, admin EHS, gestor, ou quem tem "gerir_frentes" na unidade.
create or replace function public.can_manage_front(p_org uuid, p_unit uuid)
returns boolean language sql stable security definer set search_path = public as $f$
  select public.has_role(p_org, array['proprietario','admin_ehs','gestor']::public.member_role[])
      or public.has_capability(p_org, 'gerir_frentes', p_unit);
$f$;

-- Situação da frente: só caminhos previstos; encerrada e cancelada não voltam.
-- Data e autor do encerramento vêm do servidor.
create or replace function public.work_front_guard()
returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if tg_op = 'INSERT' then
    if new.status not in ('planejada', 'em_preparacao') then
      raise exception 'Uma frente nasce planejada ou em preparação.';
    end if;
    new.closed_at := null; new.closed_by := null;
    return new;
  end if;
  new.number := old.number;
  new.organization_id := old.organization_id;
  new.created_by := old.created_by;
  new.created_at := old.created_at;
  new.source_kind := old.source_kind; new.source_file := old.source_file;
  new.source_row := old.source_row; new.source_data := old.source_data;
  new.client_op_id := old.client_op_id;
  if old.status in ('encerrada', 'cancelada') then
    raise exception 'Frente % já está %: não pode mais ser alterada.', old.number, old.status;
  end if;
  if new.status is distinct from old.status then
    if not (
      (old.status = 'planejada' and new.status in ('em_preparacao', 'cancelada')) or
      (old.status = 'em_preparacao' and new.status in ('planejada', 'em_execucao', 'cancelada')) or
      (old.status = 'em_execucao' and new.status in ('em_preparacao', 'encerrada', 'cancelada'))
    ) then
      raise exception 'Mudança de situação não permitida: % para %.', old.status, new.status;
    end if;
    if new.status = 'cancelada' and length(trim(coalesce(new.status_reason, ''))) = 0 then
      raise exception 'Informe o motivo do cancelamento.';
    end if;
    if new.status = 'encerrada' and length(trim(coalesce(new.closing_notes, ''))) = 0 then
      raise exception 'Descreva a condição final no encerramento.';
    end if;
    if new.status in ('encerrada', 'cancelada') then
      new.closed_at := now(); new.closed_by := auth.uid();
    end if;
  else
    new.closed_at := old.closed_at; new.closed_by := old.closed_by;
  end if;
  return new;
end;
$f$;
create trigger work_fronts_guard before insert or update on public.work_fronts
  for each row execute function public.work_front_guard();

-- Equipe da frente: só se sai com data, autor e motivo; frente fechada não muda a equipe.
create or replace function public.front_member_guard()
returns trigger language plpgsql security definer set search_path = public as $f$
declare st text;
begin
  select status into st from public.work_fronts where id = new.front_id;
  if st in ('encerrada', 'cancelada') then raise exception 'Frente fechada: a equipe não muda mais.'; end if;
  if tg_op = 'INSERT' then
    new.removed_at := null; new.removed_by := null; new.added_at := now(); new.added_by := auth.uid();
    return new;
  end if;
  if old.removed_at is not null then raise exception 'Esta pessoa já saiu da frente.'; end if;
  if (new.front_id, new.worker_id, new.role, new.organization_id)
     is distinct from (old.front_id, old.worker_id, old.role, old.organization_id) then
    raise exception 'Para trocar pessoa ou papel, retire e inclua de novo.';
  end if;
  if new.removed_at is not null then
    if length(trim(coalesce(new.remove_reason, ''))) = 0 then raise exception 'Informe o motivo da saída.'; end if;
    new.removed_at := now(); new.removed_by := auth.uid();
  end if;
  new.added_at := old.added_at; new.added_by := old.added_by;
  return new;
end;
$f$;
create trigger front_members_guard before insert or update on public.front_members
  for each row execute function public.front_member_guard();

-- front_id nos registros que já existem: mesma empresa e frente visível para quem grava.
create or replace function public.front_link_check()
returns trigger language plpgsql security definer set search_path = public as $f$
declare o uuid;
begin
  if new.front_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.front_id is not distinct from old.front_id then return new; end if;
  select organization_id into o from public.work_fronts where id = new.front_id;
  if o is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
  if auth.uid() is not null and not public.can_see_front(new.front_id) then
    raise exception 'Você não tem acesso a esta frente de serviço.';
  end if;
  return new;
end;
$f$;

/* ======================= 3. Motor de modelos ======================= */

create table public.form_definitions (
  id               uuid primary key default gen_random_uuid(),
  code             text not null check (code ~ '^[a-z0-9_.]+$'),       -- estável: não muda entre versões
  organization_id  uuid references public.organizations(id) on delete cascade,   -- vazio = biblioteca global
  unit_id          uuid references public.units(id) on delete cascade,
  module           text not null references public.modules(code),
  name             text not null check (length(trim(name)) > 0),
  purpose          text,
  owner            text,                -- responsável pelo modelo (cargo ou área)
  cloned_from      uuid references public.form_definitions(id) on delete set null,
  created_by       uuid references auth.users(id) default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  check (unit_id is null or organization_id is not null)
);
create unique index form_definitions_code_idx on public.form_definitions
  (coalesce(organization_id, '00000000-0000-0000-0000-000000000000'::uuid),
   coalesce(unit_id, '00000000-0000-0000-0000-000000000000'::uuid), code);

create table public.form_definition_versions (
  id               uuid primary key default gen_random_uuid(),
  definition_id    uuid not null references public.form_definitions(id) on delete restrict,
  organization_id  uuid references public.organizations(id) on delete cascade,   -- cópia da definição (para RLS)
  version          integer not null check (version > 0),
  status           text not null default 'rascunho' check (status in ('rascunho', 'revisao', 'publicado', 'retirado')),
  validation       text not null default 'pendente_validacao_local'
                   check (validation in ('pendente_validacao_local', 'validado_cliente')),
  validation_note  text,
  validated_by     uuid references auth.users(id),
  validated_at     timestamptz,
  valid_from       date,
  valid_until      date check (valid_until is null or valid_from is null or valid_until >= valid_from),
  schema           jsonb not null check (jsonb_typeof(schema) = 'object'),
  content_hash     text,
  change_note      text,
  published_by     uuid references auth.users(id),
  published_at     timestamptz,
  retired_by       uuid references auth.users(id),
  retired_at       timestamptz,
  retire_reason    text,
  created_by       uuid references auth.users(id) default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (definition_id, version),
  check (validation = 'pendente_validacao_local' or organization_id is not null)
);
create unique index form_versions_publicada_idx on public.form_definition_versions(definition_id) where status = 'publicado';

-- Ciclo do modelo: rascunho → revisão → publicado → retirado. Publicado não muda; validar é
-- um ato registrado (quem, quando, justificativa) e só vale para modelo da própria empresa.
create or replace function public.form_version_guard()
returns trigger language plpgsql security definer set search_path = public as $f$
declare d record;
begin
  select organization_id into d from public.form_definitions where id = new.definition_id;
  new.organization_id := d.organization_id;

  if tg_op = 'INSERT' then
    if new.status = 'retirado' then raise exception 'Versão nova não nasce retirada.'; end if;
    new.validated_by := null; new.validated_at := null; new.validation := 'pendente_validacao_local';
  else
    if (new.definition_id, new.version) is distinct from (old.definition_id, old.version) then
      raise exception 'Número e modelo da versão não mudam.';
    end if;
    if old.status = 'retirado' then raise exception 'Versão retirada não muda mais.'; end if;
    if old.status = 'publicado' then
      if new.schema is distinct from old.schema or new.valid_from is distinct from old.valid_from
         or new.change_note is distinct from old.change_note then
        raise exception 'Versão publicada não muda. Crie uma nova versão.';
      end if;
      if new.status not in ('publicado', 'retirado') then
        raise exception 'Versão publicada só pode ser retirada.';
      end if;
    elsif new.status is distinct from old.status and not (
      (old.status = 'rascunho' and new.status = 'revisao') or
      (old.status = 'revisao' and new.status in ('rascunho', 'publicado'))
    ) then
      raise exception 'Mudança de situação do modelo não permitida: % para %.', old.status, new.status;
    end if;
    -- Validação pelo cliente
    if new.validation is distinct from old.validation then
      if old.validation = 'validado_cliente' then raise exception 'Validação já registrada.'; end if;
      if new.status <> 'publicado' then raise exception 'Só uma versão publicada pode ser validada.'; end if;
      if new.organization_id is null then
        raise exception 'Modelo da biblioteca global: copie para a empresa e valide a cópia.';
      end if;
      if auth.uid() is not null and not (
           public.has_role(new.organization_id, array['proprietario','admin_ehs']::public.member_role[])
           or public.has_capability(new.organization_id, 'validar_modelo', null)) then
        raise exception 'Sem permissão para validar modelos.';
      end if;
      if length(trim(coalesce(new.validation_note, ''))) = 0 then
        raise exception 'Informe a justificativa da validação (procedimento e versão de referência).';
      end if;
      new.validated_by := auth.uid(); new.validated_at := now();
    else
      new.validated_by := old.validated_by; new.validated_at := old.validated_at;
      new.validation_note := old.validation_note;
    end if;
    if new.status = 'retirado' and old.status <> 'retirado' then
      if length(trim(coalesce(new.retire_reason, ''))) = 0 then raise exception 'Informe o motivo da retirada.'; end if;
      new.retired_at := now(); new.retired_by := auth.uid();
    end if;
  end if;

  if new.status = 'publicado' and (tg_op = 'INSERT' or old.status <> 'publicado') then
    -- A versão publicada anterior do mesmo modelo é retirada.
    update public.form_definition_versions
       set status = 'retirado', retire_reason = format('Substituída pela versão %s', new.version)
     where definition_id = new.definition_id and status = 'publicado' and id <> new.id;
    new.published_at := now(); new.published_by := auth.uid();
    new.content_hash := encode(sha256(convert_to(new.schema::text, 'UTF8')), 'hex');
  elsif tg_op = 'UPDATE' then
    new.published_at := old.published_at; new.published_by := old.published_by; new.content_hash := old.content_hash;
  end if;
  return new;
end;
$f$;
create trigger form_definition_versions_guard before insert or update on public.form_definition_versions
  for each row execute function public.form_version_guard();

-- Definição: código, empresa e unidade não mudam depois de criados.
create or replace function public.form_definition_guard()
returns trigger language plpgsql security definer set search_path = public as $f$
declare o uuid;
begin
  if new.unit_id is not null then
    select organization_id into o from public.units where id = new.unit_id;
    if o is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
  end if;
  if tg_op = 'UPDATE' and (new.code, new.organization_id, new.unit_id, new.module)
       is distinct from (old.code, old.organization_id, old.unit_id, old.module) then
    raise exception 'Código, empresa, unidade e módulo do modelo não mudam.';
  end if;
  return new;
end;
$f$;
create trigger form_definitions_guard before insert or update on public.form_definitions
  for each row execute function public.form_definition_guard();

-- Quem escreve modelos: biblioteca global = equipe EHS One; da empresa = proprietário ou admin EHS.
create or replace function public.can_write_forms(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $f$
  select case when p_org is null then public.is_platform_admin()
              else public.has_role(p_org, array['proprietario','admin_ehs']::public.member_role[]) end;
$f$;

-- Copiar um modelo (global ou da empresa) para a empresa ou unidade: nasce em rascunho, versão 1.
create or replace function public.clone_form_version(p_version uuid, p_org uuid, p_unit uuid default null, p_name text default null)
returns uuid language plpgsql security definer set search_path = public as $f$
declare v record; d record; novo uuid; n integer;
begin
  if not public.can_write_forms(p_org) or p_org is null then raise exception 'Sem permissão para copiar modelos.'; end if;
  select * into v from public.form_definition_versions where id = p_version;
  if v.id is null then raise exception 'Versão não encontrada.'; end if;
  if v.organization_id is not null and v.organization_id <> p_org then raise exception 'registro de outra empresa'; end if;
  select * into d from public.form_definitions where id = v.definition_id;
  select count(*) into n from public.form_definitions
   where organization_id = p_org and unit_id is not distinct from p_unit and code = d.code;
  if n > 0 then raise exception 'A empresa já tem um modelo com este código. Crie uma nova versão nele.'; end if;
  insert into public.form_definitions (code, organization_id, unit_id, module, name, purpose, owner, cloned_from)
  values (d.code, p_org, p_unit, d.module, coalesce(nullif(trim(p_name), ''), d.name), d.purpose, d.owner, d.id)
  returning id into novo;
  insert into public.form_definition_versions (definition_id, version, status, schema, change_note)
  values (novo, 1, 'rascunho', v.schema, format('Cópia de %s v%s', d.code, v.version));
  return novo;
end;
$f$;

-- Registros guardam a versão usada.
create or replace function public.form_version_link_check()
returns trigger language plpgsql security definer set search_path = public as $f$
declare v record;
begin
  if new.form_version_id is null then return new; end if;
  if tg_op = 'UPDATE' and new.form_version_id is not distinct from old.form_version_id then return new; end if;
  if tg_op = 'UPDATE' and old.form_version_id is not null then
    raise exception 'A versão do modelo de um registro não muda depois de gravada.';
  end if;
  select organization_id, status into v from public.form_definition_versions where id = new.form_version_id;
  if v.organization_id is not null and v.organization_id <> new.organization_id then
    raise exception 'registro de outra empresa';
  end if;
  if v.status <> 'publicado' then raise exception 'Só uma versão publicada do modelo pode ser usada.'; end if;
  return new;
end;
$f$;

/* ======================= 4. Colunas nos registros existentes ======================= */

alter table public.aprs
  add column front_id uuid references public.work_fronts(id) on delete set null,
  add column form_version_id uuid references public.form_definition_versions(id) on delete restrict,
  add column extra jsonb not null default '{}'::jsonb;
alter table public.work_permits
  add column front_id uuid references public.work_fronts(id) on delete set null,
  add column form_version_id uuid references public.form_definition_versions(id) on delete restrict,
  add column extra jsonb not null default '{}'::jsonb;
alter table public.inspections
  add column front_id uuid references public.work_fronts(id) on delete set null,
  add column form_version_id uuid references public.form_definition_versions(id) on delete restrict,
  add column extra jsonb not null default '{}'::jsonb,
  add column client_op_id uuid,
  add column received_at timestamptz not null default now();
alter table public.events
  add column front_id uuid references public.work_fronts(id) on delete set null,
  add column form_version_id uuid references public.form_definition_versions(id) on delete restrict,
  add column extra jsonb not null default '{}'::jsonb,
  add column client_op_id uuid,
  add column received_at timestamptz not null default now();
alter table public.actions
  add column front_id uuid references public.work_fronts(id) on delete set null;

create index aprs_front_idx on public.aprs(front_id) where front_id is not null;
create index work_permits_front_idx on public.work_permits(front_id) where front_id is not null;
create index inspections_front_idx on public.inspections(front_id) where front_id is not null;
create index events_front_idx on public.events(front_id) where front_id is not null;
create index actions_front_idx on public.actions(front_id) where front_id is not null;
create unique index inspections_op_idx on public.inspections(organization_id, client_op_id) where client_op_id is not null;
create unique index events_op_idx on public.events(organization_id, client_op_id) where client_op_id is not null;

/* ======================= Gatilhos, auditoria e RLS ======================= */

do $g$
declare t text;
begin
  foreach t in array array['work_fronts', 'front_members', 'member_capabilities'] loop
    execute format(
      'create trigger %1$s_same_org before insert or update on public.%1$s
         for each row execute function public.front_same_org_check();
       create trigger %1$s_audit after insert or update or delete on public.%1$s
         for each row execute function public.audit_row();
       alter table public.%1$s enable row level security;', t);
  end loop;
  foreach t in array array['aprs', 'work_permits', 'inspections', 'events', 'actions'] loop
    execute format(
      'create trigger %1$s_front_link before insert or update of front_id on public.%1$s
         for each row execute function public.front_link_check();', t);
  end loop;
  foreach t in array array['aprs', 'work_permits', 'inspections', 'events'] loop
    execute format(
      'create trigger %1$s_form_version before insert or update of form_version_id on public.%1$s
         for each row execute function public.form_version_link_check();', t);
  end loop;
end $g$;

create trigger work_fronts_touch before update on public.work_fronts
  for each row execute function public.touch_updated_at();
create trigger form_definitions_touch before update on public.form_definitions
  for each row execute function public.touch_updated_at();
create trigger form_definition_versions_touch before update on public.form_definition_versions
  for each row execute function public.touch_updated_at();

-- audit_row usa organization_id: modelos globais (sem empresa) não entram no audit_log;
-- o histórico deles é a própria sequência de versões imutáveis.
do $a$
declare t text;
begin
  foreach t in array array['form_definitions', 'form_definition_versions'] loop
    execute format(
      'create trigger %1$s_audit_ins after insert on public.%1$s
         for each row when (new.organization_id is not null) execute function public.audit_row();
       create trigger %1$s_audit_upd after update on public.%1$s
         for each row when (new.organization_id is not null) execute function public.audit_row();
       create trigger %1$s_audit_del after delete on public.%1$s
         for each row when (old.organization_id is not null) execute function public.audit_row();', t);
  end loop;
end $a$;

alter table public.form_definitions enable row level security;
alter table public.form_definition_versions enable row level security;

grant select, insert, update on public.work_fronts, public.front_members, public.member_capabilities,
  public.form_definitions, public.form_definition_versions to authenticated;
-- Nada disso se apaga pelo sistema: frente cancela, pessoa sai da equipe, permissão é revogada,
-- versão é retirada. (O 0002 dá "delete" por padrão a toda tabela nova; aqui tiramos.)
revoke delete on public.work_fronts, public.front_members, public.member_capabilities,
  public.form_definitions, public.form_definition_versions from authenticated;

create policy work_fronts_select on public.work_fronts for select using (public.can_see_front(id));
create policy work_fronts_insert on public.work_fronts for insert
  with check (public.can_manage_front(organization_id, unit_id) and created_by = auth.uid());
create policy work_fronts_update on public.work_fronts for update
  using (public.can_manage_front(organization_id, unit_id))
  with check (public.can_manage_front(organization_id, unit_id));

create policy front_members_select on public.front_members for select using (public.can_see_front(front_id));
create policy front_members_write on public.front_members for insert
  with check (exists (select 1 from public.work_fronts f where f.id = front_id
                      and public.can_manage_front(f.organization_id, f.unit_id)));
create policy front_members_update on public.front_members for update
  using (exists (select 1 from public.work_fronts f where f.id = front_id
                 and public.can_manage_front(f.organization_id, f.unit_id)));

create policy member_capabilities_select on public.member_capabilities for select
  using (public.is_staff(organization_id) or user_id = auth.uid());
create policy member_capabilities_insert on public.member_capabilities for insert
  with check (public.has_role(organization_id, array['proprietario','admin_ehs']::public.member_role[])
              and granted_by = auth.uid() and revoked_at is null);
create policy member_capabilities_update on public.member_capabilities for update
  using (public.has_role(organization_id, array['proprietario','admin_ehs']::public.member_role[]) and revoked_at is null)
  with check (public.has_role(organization_id, array['proprietario','admin_ehs']::public.member_role[]));

-- Só revogar: a permissão concedida não muda de pessoa, tipo ou unidade.
create or replace function public.member_capability_guard()
returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if (new.organization_id, new.user_id, new.capability, new.unit_id, new.granted_by, new.granted_at)
     is distinct from (old.organization_id, old.user_id, old.capability, old.unit_id, old.granted_by, old.granted_at) then
    raise exception 'Permissão concedida não muda: revogue e conceda outra.';
  end if;
  if new.revoked_at is not null and old.revoked_at is null then
    if length(trim(coalesce(new.revoke_reason, ''))) = 0 then raise exception 'Informe o motivo da revogação.'; end if;
    new.revoked_at := now(); new.revoked_by := auth.uid();
  end if;
  return new;
end;
$f$;
create trigger member_capabilities_guard before update on public.member_capabilities
  for each row execute function public.member_capability_guard();

create policy form_definitions_select on public.form_definitions for select
  using (organization_id is null or public.is_member(organization_id) or public.is_platform_admin());
create policy form_definitions_insert on public.form_definitions for insert
  with check (public.can_write_forms(organization_id));
create policy form_definitions_update on public.form_definitions for update
  using (public.can_write_forms(organization_id)) with check (public.can_write_forms(organization_id));

create policy form_versions_select on public.form_definition_versions for select
  using (organization_id is null or public.is_member(organization_id) or public.is_platform_admin());
create policy form_versions_insert on public.form_definition_versions for insert
  with check (exists (select 1 from public.form_definitions d where d.id = definition_id
                      and public.can_write_forms(d.organization_id)));
create policy form_versions_update on public.form_definition_versions for update
  using (public.can_write_forms(organization_id)
         or (organization_id is not null and public.has_capability(organization_id, 'validar_modelo', null)));

/* ======================= Situação da frente (Dossiê) ======================= */
-- Cada requisito diz a situação, a regra aplicada, quem pode resolver e onde está a evidência.
-- Situações: atendido · nao_atendido · nao_verificado · nao_aplicavel. Falta de dado nunca vira "atendido".
create or replace function public.front_requirements(p_front uuid)
returns table (code text, requirement text, situation text, rule text, resolver text, evidence text)
language plpgsql stable security definer set search_path = public as $f$
declare f record; n integer; x record; equipe boolean; lib jsonb;
begin
  if not public.can_see_front(p_front) then return; end if;
  select * into f from public.work_fronts where id = p_front;
  equipe := public.is_staff(f.organization_id);

  code := 'responsavel'; requirement := 'Responsável pela frente';
  rule := 'A frente precisa de um responsável nomeado.'; resolver := 'Gestor da frente';
  situation := case when f.responsible_worker_id is null then 'nao_atendido' else 'atendido' end;
  evidence := case when f.responsible_worker_id is null then null
                   else (select full_name from public.workers where id = f.responsible_worker_id) end;
  return next;

  select count(*) into n from public.front_members m
   where m.front_id = p_front and m.removed_at is null and m.role = 'executante';
  code := 'equipe'; requirement := 'Equipe executante';
  rule := 'Ao menos uma pessoa como executante.'; resolver := 'Gestor da frente';
  situation := case when n = 0 then 'nao_atendido' else 'atendido' end;
  evidence := case when n = 0 then null else n || ' executante(s)' end;
  return next;

  code := 'janela'; requirement := 'Janela prevista (início e fim)';
  rule := 'Início e fim previstos informados.'; resolver := 'Gestor da frente';
  situation := case when f.planned_start is null or f.planned_end is null then 'nao_atendido' else 'atendido' end;
  evidence := null;
  return next;

  code := 'local'; requirement := 'Área ou local';
  rule := 'Área ou local informados.'; resolver := 'Gestor da frente';
  situation := case when f.sector_id is null and coalesce(trim(f.location), '') = '' then 'nao_atendido' else 'atendido' end;
  evidence := null;
  return next;

  -- APR e PT: se são exigidas depende do procedimento da empresa (requer validação local).
  -- Sem documento vinculado a situação é "não verificado", nunca "atendido".
  code := 'apr'; requirement := 'APR da frente'; resolver := 'Elaborador e aprovador de APR';
  rule := 'APR aprovada vinculada. Exigência conforme procedimento da empresa (requer validação local).';
  select count(*) filter (where status = 'aprovada') as aprovadas, count(*) as todas,
         string_agg(format('APR %s (%s)', lpad(number::text, 4, '0'), status), ', ' order by number) as lista
    into x from public.aprs where front_id = p_front and status <> 'encerrada';
  situation := case when x.todas = 0 then 'nao_verificado' when x.aprovadas > 0 then 'atendido' else 'nao_atendido' end;
  evidence := x.lista;
  return next;

  code := 'pt'; requirement := 'Permissão de trabalho'; resolver := 'Emissor de PT autorizado';
  rule := 'PT emitida e dentro da janela. Exigência conforme procedimento da empresa (requer validação local).';
  select count(*) filter (where status = 'liberada' and now() between valid_from and valid_until) as vigentes,
         count(*) filter (where status in ('solicitada', 'liberada')) as abertas,
         string_agg(format('PT %s (%s)', lpad(number::text, 4, '0'), status), ', ' order by number) as lista
    into x from public.work_permits where front_id = p_front and status <> 'cancelada';
  situation := case when x.abertas = 0 and x.vigentes = 0 then 'nao_verificado'
                    when x.vigentes > 0 then 'atendido' else 'nao_atendido' end;
  evidence := x.lista;
  return next;

  -- Pessoas de contratada: liberação calculada pelo cadastro de terceiros (0030).
  for x in
    select distinct w.id, w.full_name from public.front_members m join public.workers w on w.id = m.worker_id
     where m.front_id = p_front and m.removed_at is null and w.contractor_id is not null
     order by w.full_name
  loop
    lib := public.worker_clearance(x.id);
    code := 'liberacao:' || x.id; requirement := 'Liberação de terceiro: ' || x.full_name;
    rule := 'Cadastro de terceiros: integração, ASO, treinamentos do cargo e documentos da contratada.';
    resolver := 'Equipe EHS e contratada';
    situation := case when (lib->>'liberado')::boolean then 'atendido' else 'nao_atendido' end;
    evidence := case when (lib->>'liberado')::boolean then null
                     when equipe then (select string_agg(m, '; ') from jsonb_array_elements_text(lib->'motivos') m)
                     else 'Bloqueado (motivo visível para a equipe EHS)' end;
    return next;
  end loop;
end;
$f$;

/* ======================= 5. Fotos do bucket "evidencias" ======================= */
-- Caminhos usados pelo sistema: <empresa>/eventos/<evento>/…, <empresa>/inspecoes/<inspeção>/…,
-- <empresa>/<ação>/… (evidência de ação). A equipe da empresa lê tudo; os demais, só o que
-- pertence a registros que podem ver.
create or replace function public.can_read_evidence(p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $f$
declare p text[]; org uuid; alvo uuid;
begin
  p := storage.foldername(p_name);
  if coalesce(array_length(p, 1), 0) < 2 or p[1] !~* '^[0-9a-f-]{36}$' then return false; end if;
  org := p[1]::uuid;
  if not public.is_member(org) then return false; end if;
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

drop policy if exists evidencias_read on storage.objects;
create policy evidencias_read on storage.objects for select to authenticated
  using (bucket_id = 'evidencias' and public.can_read_evidence(name));

/* ======================= Funções: quem pode chamar ======================= */

revoke all on function public.has_capability(uuid, text, uuid), public.can_see_front(uuid),
  public.can_manage_front(uuid, uuid), public.front_requirements(uuid), public.can_write_forms(uuid),
  public.clone_form_version(uuid, uuid, uuid, text), public.can_read_evidence(text) from public, anon;
grant execute on function public.has_capability(uuid, text, uuid), public.can_see_front(uuid),
  public.can_manage_front(uuid, uuid), public.front_requirements(uuid), public.can_write_forms(uuid),
  public.clone_form_version(uuid, uuid, uuid, text), public.can_read_evidence(text) to authenticated;
revoke all on function public.front_same_org_check(), public.work_front_guard(), public.front_member_guard(),
  public.front_link_check(), public.form_version_guard(), public.form_definition_guard(),
  public.form_version_link_check(), public.member_capability_guard() from public, anon;

/* ======================= Modelos iniciais (biblioteca global) ======================= */
-- Publicados para teste e configuração, todos "pendentes de validação local": os critérios
-- técnicos, os itens críticos e as exigências dependem do procedimento de cada cliente.

insert into public.form_definitions (code, module, name, purpose, owner) values
  ('checklist.pre_uso_equipamento', 'inspecoes', 'Inspeção de pré-uso de equipamento',
   'Verificar no campo, antes do uso, se o equipamento atende aos critérios do procedimento aplicável.', 'Inspetor; EHS valida'),
  ('evento.desvio_seguranca', 'eventos', 'Desvio de segurança',
   'Registrar uma condição ou comportamento fora do padrão, com relato preservado e validação separada.', 'Reportador; EHS valida'),
  ('evento.recusa_risco', 'eventos', 'Recusa ao risco',
   'Registrar a recusa de um trabalhador diante de uma condição de risco e acompanhar o tratamento e a devolutiva.', 'Trabalhador; EHS recebe e trata'),
  ('apr.por_etapas', 'apr_pt', 'APR por etapas',
   'Analisar os riscos de cada etapa da tarefa, com controles, responsáveis e revisão rastreável.', 'Elaborador; aprovador de APR'),
  ('pt.geral', 'apr_pt', 'Permissão de trabalho geral',
   'Preparar, verificar e registrar a decisão de emissão da PT por pessoa autorizada.', 'Solicitante; emissor autorizado');

insert into public.form_definition_versions (definition_id, version, status, change_note, schema)
select d.id, 1, 'publicado', 'Modelo inicial do EHS One (pendente de validação local).', s.schema
from public.form_definitions d
join (values
('checklist.pre_uso_equipamento', $j${
  "record": "inspections",
  "sections": [
    {"key": "cabecalho", "label": "Identificação", "fields": [
      {"key": "sector_id", "type": "ref", "ref": "sectors", "label": "Área", "required": true, "column": "sector_id"},
      {"key": "location", "type": "text", "label": "Local", "required": true, "column": "location", "prefill": "front.location"},
      {"key": "equipment_tag", "type": "text", "label": "Ativo (etiqueta, QR ou busca)", "required": true, "column": "equipment_tag", "prefill": "front.equipment_tag"},
      {"key": "front_id", "type": "ref", "ref": "work_fronts", "label": "Frente de serviço", "required": false, "column": "front_id"},
      {"key": "inspector", "type": "text", "label": "Inspetor", "required": true, "column": "inspector", "prefill": "session.worker_name"},
      {"key": "inspected_on", "type": "date", "label": "Data", "required": true, "column": "inspected_on"},
      {"key": "inspected_at", "type": "time", "label": "Hora observada", "required": true, "column": "inspected_at"},
      {"key": "shift", "type": "choice", "label": "Turno", "required": true, "options_source": "organization.shifts", "store": "extra"}
    ]},
    {"key": "itens", "label": "Itens verificados", "repeat": "items", "items": [
      {"key": "identificacao", "text": "A identificação do equipamento corresponde ao ativo selecionado?", "allow_na": false, "critical": null, "photo_required": false},
      {"key": "condicao_visual", "text": "A condição observada atende aos critérios visuais do procedimento aplicável?", "allow_na": false, "critical": null, "photo_required": true},
      {"key": "protecoes", "text": "As proteções e os dispositivos identificados no procedimento foram verificados conforme o critério definido?", "allow_na": true, "critical": null, "photo_required": true},
      {"key": "entorno", "text": "O entorno e as interfaces da atividade atendem aos critérios do plano de trabalho aplicável?", "allow_na": true, "critical": null, "photo_required": false},
      {"key": "falhas_restricoes", "text": "A situação das falhas abertas e das restrições foi verificada e atende ao critério configurado?", "allow_na": false, "critical": null, "photo_required": false}
    ], "answer": {"type": "choice", "options": ["sim", "nao", "na"], "default": null, "stored_as": {"sim": "conforme", "nao": "nao_conforme", "na": "na"}}}
  ],
  "rules": [
    {"when": "answer = nao", "require": ["comment", "linked_deviation"], "require_if_item": {"photo_required": "photo"}},
    {"when": "answer = na", "require": ["na_reason"], "only_if_item": "allow_na"},
    {"on": "conclude", "block_if": ["item_without_answer", "na_without_reason", "nao_without_comment", "nao_without_required_photo"]},
    {"on": "conclude", "generate": "deviation_per_nao", "dedupe_key": "inspection_answer_id"}
  ],
  "result": {"formula": "sim / (sim + nao)", "only_when": "concluded", "all_na_label": "Sem itens aplicáveis", "critical_failure": "any item.critical = true with answer nao", "note": "Percentual alto não anula falha crítica."},
  "workflow": {"states": ["em_andamento", "concluida"], "device_states": ["salvo_no_aparelho", "pendente_de_envio", "recebido", "precisa_de_revisao"], "signed_lock": true},
  "layout": {"desktop": "lista com percentual e falha crítica; detalhe com itens, fotos, desvios e reincidência", "mobile": "um item por cartão, botões Sim/Não/NA grandes, desvio abre no cartão com câmera, 360 px sem rolagem lateral", "print": true},
  "pending_local_validation": ["critério de 'atender' de cada item", "quais itens são críticos", "quais itens aceitam NA", "quais itens exigem foto", "lista de turnos"],
  "acceptance": ["Não sem desvio vinculado impede concluir", "reenvio não cria segundo desvio", "todos NA mostra 'Sem itens aplicáveis'", "nenhuma resposta vem marcada"]
}$j$::jsonb),
('evento.desvio_seguranca', $j${
  "record": "events", "kind": "desvio_seguranca",
  "sections": [
    {"key": "relato", "label": "Relato (preservado como informado)", "fields": [
      {"key": "description", "type": "textarea", "label": "O que foi observado", "required": true, "column": "description"},
      {"key": "location", "type": "text", "label": "Local", "required": true, "column": "location", "prefill": "front.location | inspection.location"},
      {"key": "occurred_at", "type": "datetime", "label": "Data e hora da observação", "required": true, "column": "occurred_at"},
      {"key": "reporter_contractor_id", "type": "ref", "ref": "contractors", "label": "Empresa de quem reportou", "required": false, "store": "extra"},
      {"key": "executor_contractor_id", "type": "ref", "ref": "contractors", "label": "Empresa executante", "required": false, "store": "extra", "prefill": "front.contractor_id"},
      {"key": "immediate_action", "type": "textarea", "label": "Ação imediata informada", "required": false, "column": "immediate_action"},
      {"key": "fotos", "type": "photos", "label": "Fotos", "required": false, "required_if": "origin = checklist and item.photo_required"},
      {"key": "front_id", "type": "ref", "ref": "work_fronts", "label": "Frente de serviço", "required": false, "column": "front_id"},
      {"key": "origin", "type": "choice", "options": ["campo", "checklist", "recusa"], "label": "Origem", "required": true, "store": "extra"},
      {"key": "inspection_answer", "type": "ref", "ref": "inspection_answers", "label": "Item do checklist", "required_if": "origin = checklist", "store": "extra"}
    ]},
    {"key": "validacao", "label": "Validação EHS (trilha separada)", "roles": ["capability:validar_desvio", "proprietario", "admin_ehs"], "fields": [
      {"key": "validated_kind", "type": "choice", "label": "Tipo validado", "options_source": "event_kind", "required": true},
      {"key": "validated_risk_type", "type": "choice", "label": "Fator de risco validado", "options_source": "risk_type", "required": false},
      {"key": "validated_severity", "type": "scale", "min": 1, "max": 5, "label": "Severidade validada", "required": false, "matrix": "requer validação local"},
      {"key": "validated_probability", "type": "scale", "min": 1, "max": 5, "label": "Probabilidade validada", "required": false, "matrix": "requer validação local"},
      {"key": "validation_reason", "type": "textarea", "label": "Motivo da alteração", "required_if": "validado difere do relato"}
    ]}
  ],
  "rules": [
    {"never": "sobrescrever campos do relato com a validação"},
    {"never": "inferir paralisação de marcação ambígua"},
    {"recurrence": "listar casos por item, ativo e local, sem atribuir causa"}
  ],
  "workflow": {"states": ["relatado", "em_analise", "em_investigacao", "concluido", "cancelado"], "conclude_requires": ["validated_kind"]},
  "layout": {"desktop": "relato e validação lado a lado", "mobile": "captura curta; validação no desktop", "print": true},
  "pending_local_validation": ["matriz de severidade e probabilidade", "lista de fatores de risco"]
}$j$::jsonb),
('evento.recusa_risco', $j${
  "record": "risk_refusals",
  "note": "Tabela própria prevista para o Passo 3. Até lá, o modelo existe para configuração e teste.",
  "sections": [
    {"key": "captura", "label": "Registro no campo", "fields": [
      {"key": "activity_description", "type": "textarea", "label": "O que estava sendo executado ou preparado", "required": true},
      {"key": "location", "type": "text", "label": "Onde", "required": true, "prefill": "front.location"},
      {"key": "condition_reason", "type": "textarea", "label": "Qual condição motivou a recusa", "required": true, "preserve_original": true},
      {"key": "activity_situation", "type": "choice", "label": "Situação da atividade naquele momento", "required": true, "default": null,
       "options": ["nao_iniciada", "em_andamento", "paralisada_com_evidencia", "nao_informada"]},
      {"key": "situation_evidence", "type": "evidence", "label": "Evidência e fonte da situação", "required_if": "activity_situation = paralisada_com_evidencia"},
      {"key": "immediate_measure_reported", "type": "textarea", "label": "Medida imediata informada", "required": false},
      {"key": "executor", "type": "ref_or_text", "ref": "contractors", "label": "Empresa executante, se conhecida", "required": false},
      {"key": "fotos", "type": "photos", "label": "Foto", "required": false},
      {"key": "identity_visibility", "type": "choice", "label": "Quem verá seu nome", "required": true, "options": ["equipe_ehs", "restrita"]}
    ]},
    {"key": "tratamento", "label": "Tratamento EHS", "roles": ["capability:tratar_recusa", "proprietario", "admin_ehs"], "fields": [
      {"key": "received", "type": "confirm", "label": "Recebimento confirmado"},
      {"key": "assessment", "type": "textarea", "label": "Avaliação da condição"},
      {"key": "forwarding", "type": "textarea", "label": "Encaminhamento"},
      {"key": "links", "type": "refs", "refs": ["events", "aprs", "work_permits", "actions"], "label": "Vínculos"},
      {"key": "analysis_evidence", "type": "evidence", "label": "Evidência da análise"},
      {"key": "feedback", "type": "textarea", "label": "Devolutiva ao reportador", "required_for": "devolutiva_registrada"},
      {"key": "feedback_channel", "type": "text", "label": "Canal da devolutiva", "required_for": "devolutiva_registrada"}
    ]}
  ],
  "workflow": {"states": ["registrada", "recebida", "em_tratamento", "devolutiva_registrada", "encerrada"],
               "transitions": [
                 {"from": "registrada", "to": "recebida", "by": "EHS"},
                 {"from": "recebida", "to": "em_tratamento", "by": "EHS"},
                 {"from": "em_tratamento", "to": "devolutiva_registrada", "by": "EHS", "requires": ["feedback", "feedback_channel"]},
                 {"from": "devolutiva_registrada", "to": "encerrada", "by": "EHS"},
                 {"from": "encerrada", "to": "em_tratamento", "by": "EHS", "requires": ["reopen_reason"]}]},
  "rules": [
    {"never": "mudar a situação da frente, da APR ou da PT"},
    {"never": "converter em desvio, acidente ou paralisação por padrão"},
    {"never": "pedir ao trabalhador que aprove ou autorize retorno"},
    {"banner": "Este registro não substitui o canal de emergência.", "configurable": true},
    {"offline_message": "Salvo neste aparelho. A equipe ainda não foi avisada."}
  ],
  "layout": {"mobile": "uma tela curta com 4 campos obrigatórios e foto opcional", "desktop": "fila de recusas a receber; relato original à esquerda e tratamento à direita"},
  "pending_local_validation": ["texto e telefone do canal de emergência", "política de identidade restrita"]
}$j$::jsonb),
('apr.por_etapas', $j${
  "record": "aprs",
  "sections": [
    {"key": "cabecalho", "label": "Serviço", "fields": [
      {"key": "front_id", "type": "ref", "ref": "work_fronts", "label": "Frente de serviço", "required": false, "column": "front_id"},
      {"key": "title", "type": "text", "label": "Tarefa", "required": true, "column": "title", "prefill": "front.title"},
      {"key": "description", "type": "textarea", "label": "Descrição e limites do serviço", "required": true, "column": "description"},
      {"key": "sector_id", "type": "ref", "ref": "sectors", "label": "Área", "required": true, "column": "sector_id", "prefill": "front.sector_id"},
      {"key": "location", "type": "text", "label": "Local", "required": true, "column": "location", "prefill": "front.location"},
      {"key": "equipment_tag", "type": "text", "label": "Ativo", "required": false, "store": "extra", "prefill": "front.equipment_tag"},
      {"key": "executor_contractor_id", "type": "ref", "ref": "contractors", "label": "Empresa executante", "required": false, "store": "extra", "prefill": "front.contractor_id"},
      {"key": "window", "type": "datetime_range", "label": "Janela prevista", "required": true, "store": "extra", "prefill": "front.planned_start..front.planned_end"},
      {"key": "documents", "type": "refs_versioned", "ref": "documents", "label": "Documentos aplicáveis (com versão)", "required": false, "store": "extra"},
      {"key": "simultaneous_activities", "type": "textarea", "label": "Atividades simultâneas", "required": false, "store": "extra"},
      {"key": "interfaces", "type": "textarea", "label": "Interfaces identificadas", "required": false, "store": "extra"},
      {"key": "matrix_version", "type": "text", "label": "Matriz de risco usada (versão)", "required_for": "aprovada", "store": "extra", "note": "requer validação local"}
    ]},
    {"key": "etapas", "label": "Etapas", "repeat": "apr_steps", "fields": [
      {"key": "step", "type": "text", "label": "Sequência e descrição da etapa", "required": true, "column": "step"},
      {"key": "hazard", "type": "text", "label": "Perigo ou condição observável", "required": true, "column": "hazard"},
      {"key": "harm", "type": "text", "label": "Cenário e consequência plausível", "required": true, "column": "harm"},
      {"key": "exposed", "type": "text", "label": "Pessoas ou funções expostas", "required": true},
      {"key": "controls", "type": "textarea", "label": "Controles existentes", "required": true, "column": "controls"},
      {"key": "additional_controls", "type": "textarea", "label": "Controles adicionais", "required": false},
      {"key": "implement_owner", "type": "ref", "ref": "workers", "label": "Responsável por implementar", "required_if": "additional_controls"},
      {"key": "verify_owner", "type": "ref", "ref": "workers", "label": "Responsável por verificar", "required_if": "additional_controls"},
      {"key": "evidence_before_start", "type": "text", "label": "Evidência exigida antes de iniciar", "required": false},
      {"key": "severity", "type": "scale", "min": 1, "max": 5, "label": "Severidade antes", "required": true, "column": "severity"},
      {"key": "probability", "type": "scale", "min": 1, "max": 5, "label": "Probabilidade antes", "required": true, "column": "probability"},
      {"key": "residual_severity", "type": "scale", "min": 1, "max": 5, "label": "Severidade depois", "required_for": "aprovada"},
      {"key": "residual_probability", "type": "scale", "min": 1, "max": 5, "label": "Probabilidade depois", "required_for": "aprovada"},
      {"key": "stop_condition", "type": "text", "label": "Condição que exige parar e reavaliar", "required": false, "note": "requer validação local"},
      {"key": "validation_status", "type": "computed", "options": ["pendente", "validada", "afetada"], "label": "Situação da etapa"}
    ]}
  ],
  "review_questions": [
    {"key": "escopo_local_mudou", "text": "O escopo ou o local mudou?"},
    {"key": "equipamento_equipe_mudou", "text": "Entrou equipamento ou equipe diferente?"},
    {"key": "atividade_simultanea", "text": "Surgiu atividade simultânea?"},
    {"key": "controle_nao_confirmado", "text": "Algum controle não pôde ser confirmado?"}
  ],
  "rules": [
    {"on": "nova_revisao", "require": "responder as 4 perguntas; qualquer Sim exige justificativa e marca etapas afetadas"},
    {"never": "copiar avaliações como definitivas: chegam como pendentes"},
    {"on": "aprovar", "snapshot": "apr_revisions (Passo 4)", "role": "capability:aprovar_apr"}
  ],
  "workflow": {"states": ["rascunho", "aguardando_aprovacao", "reprovada", "aprovada", "encerrada"],
               "labels": {"aguardando_aprovacao": "Em revisão", "reprovada": "Ajustes solicitados"},
               "computed": ["apresentada à equipe (todas as ciências)", "em uso (PT emitida ou frente em execução)"],
               "approval_and_awareness_are_separate": true},
  "layout": {"desktop": "etapas em tabela com linha expansível; comparação entre revisões", "mobile": "assistente por etapa, cartão por etapa, resumo do que mudou, ciência", "print": true},
  "pending_local_validation": ["matriz de risco e versão", "condições de parada", "documentos exigidos"]
}$j$::jsonb),
('pt.geral', $j${
  "record": "work_permits",
  "sections": [
    {"key": "cabecalho", "label": "Permissão", "fields": [
      {"key": "front_id", "type": "ref", "ref": "work_fronts", "label": "Frente de serviço", "required": false, "column": "front_id"},
      {"key": "kind", "type": "choice", "options_source": "permit_kind", "label": "Categoria", "required": true, "column": "kind"},
      {"key": "apr_id", "type": "ref", "ref": "aprs", "label": "APR vinculada", "required": true, "column": "apr_id", "prefill": "front.apr aprovada"},
      {"key": "description", "type": "textarea", "label": "Limites da atividade", "required": true, "column": "description"},
      {"key": "sector_id", "type": "ref", "ref": "sectors", "label": "Área", "required": true, "column": "sector_id", "prefill": "front.sector_id"},
      {"key": "location", "type": "text", "label": "Local", "required": true, "column": "location", "prefill": "front.location"},
      {"key": "equipment_tag", "type": "text", "label": "Ativo", "required": false, "store": "extra", "prefill": "front.equipment_tag"},
      {"key": "executor_contractor_id", "type": "ref", "ref": "contractors", "label": "Empresa executante", "required": false, "store": "extra", "prefill": "front.contractor_id"},
      {"key": "valid_from", "type": "datetime", "label": "Início requerido", "required": true, "column": "valid_from"},
      {"key": "valid_until", "type": "datetime", "label": "Fim requerido", "required": true, "column": "valid_until"}
    ]},
    {"key": "pre_requisitos", "label": "Pré-requisitos (calculados, nunca digitados)", "computed": [
      {"key": "apr_aprovada", "source": "aprs + apr_revisions", "resolver": "Aprovador de APR"},
      {"key": "ciencia_equipe", "source": "task_signatures", "resolver": "Cada participante"},
      {"key": "autorizacoes", "source": "work_authorizations", "resolver": "Aprovador de autorizações", "config": [], "note": "tipos exigidos por categoria: requer validação local"},
      {"key": "documentos_complementares", "source": "anexos da PT", "resolver": "Solicitante", "config": [], "note": "requer validação local"},
      {"key": "modelo_validado", "source": "form_definition_versions.validation", "resolver": "Admin da empresa"}
    ], "situations": ["atendido", "nao_atendido", "nao_verificado", "nao_aplicavel"]},
    {"key": "verificacoes", "label": "Verificações de campo", "repeat": "permit_checks", "items": [],
     "item_fields": ["requirement_key", "question", "source", "answer (vazio = não verificado)", "na_reason", "verified_by", "verified_at", "evidence_path", "blocking"],
     "note": "Lista vazia de propósito: as verificações de cada categoria dependem do procedimento do cliente (requer validação local)."}
  ],
  "rules": [
    {"on": "emitir", "server_function": "issue_permit (Passo 5)", "requires": ["capability:emitir_pt na unidade", "online", "nenhum pré-requisito impeditivo pendente", "APR aprovada", "modelo validado pelo cliente"], "freezes": "apr_revision_id", "time": "servidor"},
    {"never": "emitir ou revalidar offline"},
    {"never": "marcar verificação por existir documento"},
    {"never": "revalidar automaticamente após suspensão"}
  ],
  "workflow": {"states": ["solicitada", "pronta_para_avaliacao", "liberada", "suspensa", "encerrada", "cancelada"],
               "labels": {"solicitada": "Rascunho", "liberada": "Emitida"},
               "computed": ["vigente / fora da janela pela hora do servidor"]},
  "layout": {"mobile": "lista de impedimentos com motivo; emitir só on-line com confirmação e assinatura; offline: 'Emitir exige internet'", "desktop": "fila de PTs prontas para avaliação; histórico de decisões", "print": true},
  "pending_local_validation": ["verificações por categoria", "autorizações exigidas", "documentos complementares", "complementos por atividade"]
}$j$::jsonb)
) as s(code, schema) on s.code = d.code
where d.organization_id is null;

  $sql$;
end $migracao$;

select '0035: pronto no banco' as resultado where to_regclass('public.work_fronts') is not null;
