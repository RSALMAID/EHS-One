-- EHS One · 0034 · Ergonomia (base vinda do ErgoContexto)
-- Módulo "ergonomia", liberado por plano como os outros.
-- Postos de trabalho → demandas ergonômicas → avaliações (triagem, AEP e AET).
-- Os detalhes de cada avaliação (itens, observação da atividade, participação, gatilhos)
-- ficam no campo "data" (jsonb); nível, prioridade e decisão sobre a AET ficam em colunas
-- para o painel e os filtros. As ações vão para o Plano de ação (origem "ergonomia").
-- Só acrescenta: nenhuma tabela ou dado existente é apagado.
--
-- Pode rodar mais de uma vez: se já foi rodado neste banco, não faz nada.

do $migracao$
begin
  if to_regclass('public.ergo_assessments') is not null then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;
  execute $sql$

insert into public.modules (code, name, sort) values ('ergonomia', 'Ergonomia (AEP e AET)', 165)
on conflict (code) do nothing;
insert into public.plan_modules (plan, module_code)
select p, 'ergonomia' from unnest(array['teste', 'empresa', 'consultor']) as p
on conflict do nothing;

-- Posto de trabalho avaliado (bancada, linha, cabine, estação de escritório…)
create table public.ergo_workstations (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  name             text not null check (length(trim(name)) > 0),
  tag              text,                 -- código interno do posto, se houver
  sector_id        uuid references public.sectors(id) on delete set null,
  job_role_id      uuid references public.job_roles(id) on delete set null,
  activities       text,                 -- atividades executadas no posto
  workers_count    integer check (workers_count is null or workers_count >= 0),
  active           boolean not null default true,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index ergo_workstations_org_idx on public.ergo_workstations(organization_id, name);

-- Demanda ergonômica: pedido de avaliação (queixa, PCMSO, mudança de processo…)
create table public.ergo_demands (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  number           integer not null,
  origin           text not null check (length(trim(origin)) > 0),
  reason           text not null check (length(trim(reason)) > 0),
  workstation_id   uuid references public.ergo_workstations(id) on delete set null,
  sector_id        uuid references public.sectors(id) on delete set null,
  requester        text,
  due_date         date,
  status           text not null default 'aberta'
                   check (status in ('aberta', 'triagem', 'aep', 'aet', 'concluida', 'cancelada')),
  data             jsonb not null default '{}'::jsonb,
  created_by       uuid references auth.users(id) default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, number)
);

-- Avaliação ergonômica: triagem rápida, AEP (preliminar) ou AET (análise completa)
create table public.ergo_assessments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  kind             text not null check (kind in ('triagem', 'aep', 'aet')),
  number           integer not null,
  demand_id        uuid references public.ergo_demands(id) on delete set null,
  source_id        uuid references public.ergo_assessments(id) on delete set null,  -- AET aberta a partir da AEP
  workstation_id   uuid references public.ergo_workstations(id) on delete set null,
  sector_id        uuid references public.sectors(id) on delete set null,
  assessed_on      date not null default current_date,
  evaluators       text,
  status           text not null default 'rascunho' check (status in ('rascunho', 'revisao', 'aprovada')),
  version          integer not null default 1,
  level            smallint check (level between -1 and 3),      -- -1 dados insuficientes · 0 adequado · 1 atenção · 2 alto · 3 crítico
  priority         smallint check (priority between -1 and 3),   -- 0 P4 monitorar … 3 P1 imediata
  aet_decision     text,
  data             jsonb not null default '{}'::jsonb,
  approved_by      uuid references auth.users(id),
  approved_at      timestamptz,
  created_by       uuid references auth.users(id) default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (organization_id, kind, number)
);
create index ergo_assessments_org_idx on public.ergo_assessments(organization_id, kind, assessed_on desc);

-- Numeração por empresa (e por tipo, nas avaliações): AEP 1, 2, 3…; AET 1, 2…
create or replace function public.ergo_next_number()
returns trigger language plpgsql as $f$
begin
  if new.number is null then
    perform pg_advisory_xact_lock(hashtext(tg_table_name || new.organization_id::text));
    if tg_table_name = 'ergo_assessments' then
      select coalesce(max(number), 0) + 1 into new.number
      from public.ergo_assessments where organization_id = new.organization_id and kind = new.kind;
    else
      select coalesce(max(number), 0) + 1 into new.number
      from public.ergo_demands where organization_id = new.organization_id;
    end if;
  end if;
  return new;
end;
$f$;
create trigger ergo_demands_number before insert on public.ergo_demands
  for each row execute function public.ergo_next_number();
create trigger ergo_assessments_number before insert on public.ergo_assessments
  for each row execute function public.ergo_next_number();

-- Tudo o que é ligado precisa ser da mesma empresa
create or replace function public.ergo_same_org_check()
returns trigger language plpgsql security definer set search_path = public as $f$
declare o uuid;
begin
  if new.sector_id is not null then
    select organization_id into o from public.sectors where id = new.sector_id;
    if o is distinct from new.organization_id then raise exception 'setor de outra empresa'; end if;
  end if;
  if tg_table_name = 'ergo_workstations' then
    if new.job_role_id is not null then
      select organization_id into o from public.job_roles where id = new.job_role_id;
      if o is distinct from new.organization_id then raise exception 'cargo de outra empresa'; end if;
    end if;
  else
    if new.workstation_id is not null then
      select organization_id into o from public.ergo_workstations where id = new.workstation_id;
      if o is distinct from new.organization_id then raise exception 'posto de outra empresa'; end if;
    end if;
  end if;
  if tg_table_name = 'ergo_assessments' then
    if new.demand_id is not null then
      select organization_id into o from public.ergo_demands where id = new.demand_id;
      if o is distinct from new.organization_id then raise exception 'demanda de outra empresa'; end if;
    end if;
    if new.source_id is not null then
      select organization_id into o from public.ergo_assessments where id = new.source_id;
      if o is distinct from new.organization_id then raise exception 'avaliação de outra empresa'; end if;
    end if;
  end if;
  return new;
end;
$f$;

do $d$
declare t text;
begin
  foreach t in array array['ergo_workstations', 'ergo_demands', 'ergo_assessments'] loop
    execute format(
      'create trigger %1$s_same_org before insert or update on public.%1$s
         for each row execute function public.ergo_same_org_check();
       create trigger %1$s_touch before update on public.%1$s
         for each row execute function public.touch_updated_at();
       create trigger %1$s_audit after insert or update or delete on public.%1$s
         for each row execute function public.audit_row();
       alter table public.%1$s enable row level security;
       create policy %1$s_select on public.%1$s for select using (public.is_staff(organization_id));
       create policy %1$s_write on public.%1$s for all
         using (public.has_role(organization_id, array[''proprietario'',''admin_ehs'',''gestor'',''consultor'']::public.member_role[]))
         with check (public.has_role(organization_id, array[''proprietario'',''admin_ehs'',''gestor'',''consultor'']::public.member_role[]));
       grant select, insert, update, delete on public.%1$s to authenticated;', t);
  end loop;
end $d$;

grant execute on function public.ergo_same_org_check() to authenticated;

-- Ações da ergonomia ganham um plano com nome próprio no Plano de ação
create or replace function public.plan_title_for(o public.action_origin)
returns text language sql immutable as $f$
  select case o
    when 'pgr' then 'Ações do PGR'
    when 'inspecao' then 'Ações de inspeção'
    when 'ocorrencia' then 'Ações de ocorrência'
    when 'auditoria' then 'Ações de auditoria'
    when 'treinamento' then 'Treinamentos pendentes'
    when 'vencimento' then 'Vencimentos (EPI, CA e saúde)'
    when 'requisito_legal' then 'Requisitos legais'
    when 'ergonomia' then 'Ações de ergonomia'
    else 'Ações avulsas'
  end;
$f$;

  $sql$;
end $migracao$;

select '0034: pronto no banco' as resultado where to_regclass('public.ergo_assessments') is not null;
