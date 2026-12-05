-- EHS One · 0051 · V1 comercial: estado da empresa e módulo conferido no banco
--
-- O que faz:
--   1. Cada empresa ganha um estado: trial (teste), piloto, ativo, suspenso ou cancelado.
--      trial e piloto valem até a data em trial_ends_at; vencidos, a empresa fica bloqueada.
--      suspenso e cancelado = bloqueada (só a tela do plano abre; os dados ficam guardados).
--      Empresas que estavam no plano "teste" viram trial; as demais viram ativo.
--   2. O banco passa a conferir o módulo e o estado, não só a tela:
--      - leitura: as tabelas de cada módulo só aparecem para empresas com o módulo liberado;
--      - gravação: um gatilho recusa gravar em empresa bloqueada ou sem o módulo,
--        inclusive pelas funções do sistema (finalizar APR, assinar, etc.).
--      - fotos (bucket evidencias): ver e enviar só com a empresa liberada.
--   3. Função admin_set_status para a equipe EHS One mudar o estado, com motivo.
--
-- Não apaga nada. Pode rodar mais de uma vez. Precisa do 0050 rodado antes.

begin;

do $guarda$
begin
  if to_regclass('public.plan_modules') is null or to_regclass('public.trainings') is not null then
    raise exception 'Rode antes o 0050_v1_retirar_modulos.sql.';
  end if;
end
$guarda$;

-- ---------------------------------------------------------------------------
-- 1. Estado da empresa
-- ---------------------------------------------------------------------------
alter table public.organizations
  add column if not exists status text,
  add column if not exists status_reason text,
  add column if not exists status_changed_at timestamptz,
  add column if not exists status_changed_by uuid references auth.users(id) on delete set null;

update public.organizations
   set status = case when plan = 'teste' then 'trial' else 'ativo' end
 where status is null;

alter table public.organizations alter column status set default 'trial';
alter table public.organizations alter column status set not null;
alter table public.organizations drop constraint if exists organizations_status_check;
alter table public.organizations add constraint organizations_status_check
  check (status in ('trial', 'piloto', 'ativo', 'suspenso', 'cancelado'));

-- Só a equipe EHS One muda plano, prazo e estado.
create or replace function public.protect_org_plan()
returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if (new.plan is distinct from old.plan or new.trial_ends_at is distinct from old.trial_ends_at
      or new.status is distinct from old.status or new.status_reason is distinct from old.status_reason
      or new.status_changed_at is distinct from old.status_changed_at
      or new.status_changed_by is distinct from old.status_changed_by)
     and auth.uid() is not null and not public.is_platform_admin() then
    raise exception 'Só a equipe EHS One muda o plano e a situação da empresa. Use "Pedir mudança de plano".';
  end if;
  return new;
end;
$f$;

-- Situação efetiva: trial/piloto vencidos contam como bloqueados.
create or replace function public.org_situacao(org uuid)
returns text language sql stable security definer set search_path = public as $f$
  select case
    when o.status in ('trial', 'piloto') and o.trial_ends_at < now() then 'vencido'
    else o.status end
  from public.organizations o where o.id = org;
$f$;

-- Empresas do usuário liberadas para leitura (trial/piloto no prazo, ou ativo).
create or replace function public.orgs_leitura()
returns setof uuid language sql stable security definer set search_path = public as $f$
  select m.organization_id from public.memberships m
  join public.organizations o on o.id = m.organization_id
  where m.user_id = auth.uid()
    and (o.status = 'ativo' or (o.status in ('trial', 'piloto') and o.trial_ends_at >= now()));
$f$;

-- Empresas do usuário que podem gravar (trial/piloto no prazo, ou ativo).
create or replace function public.orgs_gravacao()
returns setof uuid language sql stable security definer set search_path = public as $f$
  select m.organization_id from public.memberships m
  join public.organizations o on o.id = m.organization_id
  where m.user_id = auth.uid()
    and (o.status = 'ativo' or (o.status in ('trial', 'piloto') and o.trial_ends_at >= now()));
$f$;

create or replace function public.org_pode_gravar(org uuid)
returns boolean language sql stable security definer set search_path = public as $f$
  select coalesce(public.org_situacao(org) in ('trial', 'piloto', 'ativo'), false);
$f$;

-- Módulos liberados: os do plano, mais os extras, menos os tirados; nada se a empresa estiver bloqueada.
create or replace function public.enabled_modules(org uuid)
returns setof text language sql stable security definer set search_path = public as $f$
  with o as (
    select id, plan from public.organizations
    where id = org and public.org_situacao(org) in ('trial', 'piloto', 'ativo')
  )
  select pm.module_code
  from o join public.plan_modules pm on pm.plan = o.plan
  where public.is_member(org)
    and not exists (select 1 from public.organization_modules x
                    where x.organization_id = org and x.module_code = pm.module_code and not x.enabled)
  union
  select x.module_code from o join public.organization_modules x on x.organization_id = o.id
  where x.enabled and public.is_member(org);
$f$;

-- Empresas do usuário com o módulo liberado (avaliada uma vez por consulta, não linha a linha).
create or replace function public.orgs_com_modulo(code text)
returns setof uuid language sql stable security definer set search_path = public as $f$
  select l.id from public.orgs_leitura() as l(id)
  where code in (select public.enabled_modules(l.id));
$f$;

revoke all on function public.org_situacao(uuid), public.orgs_leitura(), public.orgs_gravacao(),
  public.org_pode_gravar(uuid), public.orgs_com_modulo(text) from public, anon;
grant execute on function public.org_situacao(uuid), public.orgs_leitura(), public.orgs_gravacao(),
  public.org_pode_gravar(uuid), public.orgs_com_modulo(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2a. Gravação: gatilho em cada tabela da empresa
-- ---------------------------------------------------------------------------
create or replace function public.guard_org_write()
returns trigger language plpgsql security definer set search_path = public as $f$
declare
  linha jsonb := to_jsonb(coalesce(new, old));
  org uuid := (linha ->> 'organization_id')::uuid;
  modulo text := nullif(tg_argv[0], '');
  situacao text;
begin
  -- Banco (migrações, SQL Editor), equipe EHS One e modelos globais (sem empresa) passam.
  if auth.uid() is null or org is null or public.is_platform_admin() then
    return coalesce(new, old);
  end if;
  -- Quem não é da empresa é recusado pelas regras de acesso (RLS), sem saber nada da situação dela.
  if not public.is_member(org) then
    return coalesce(new, old);
  end if;
  situacao := public.org_situacao(org);
  if situacao is distinct from 'trial' and situacao is distinct from 'piloto' and situacao is distinct from 'ativo' then
    raise exception '%', case situacao
      when 'suspenso' then 'Empresa suspensa: não é possível gravar. Fale com a equipe EHS One para reativar.'
      when 'cancelado' then 'Empresa cancelada: não é possível gravar. Fale com a equipe EHS One.'
      else 'O prazo de uso terminou: não é possível gravar. Veja em Plano como continuar.' end;
  end if;
  if modulo is not null and not public.has_module(org, modulo) then
    raise exception 'O módulo "%" não está liberado para esta empresa.',
      coalesce((select name from public.modules where code = modulo), modulo);
  end if;
  return coalesce(new, old);
end;
$f$;

do $gatilhos$
declare
  t record;
begin
  for t in
    select * from (values
      ('units', ''), ('sectors', ''), ('job_roles', ''), ('workers', ''),
      ('member_capabilities', ''), ('record_signatures', ''),
      ('form_definitions', ''), ('form_definition_versions', ''),
      ('processes', 'pgr'), ('activities', 'pgr'), ('risks', 'pgr'), ('risk_job_roles', 'pgr'),
      ('action_plans', 'acoes'), ('actions', 'acoes'), ('action_evidences', 'acoes'),
      ('ppe_items', 'epi'), ('ppe_deliveries', 'epi'), ('ppe_job_roles', 'epi'),
      ('events', 'eventos'), ('event_files', 'eventos'), ('event_investigations', 'eventos'),
      ('event_causes', 'analise_causas'),
      ('aprs', 'apr_pt'), ('apr_steps', 'apr_pt'), ('apr_revisions', 'apr_pt'),
      ('work_permits', 'apr_pt'), ('permit_checks', 'apr_pt'), ('task_signatures', 'apr_pt')
    ) as x(tabela, modulo)
  loop
    if to_regclass('public.' || t.tabela) is null then continue; end if;
    execute format('drop trigger if exists %I on public.%I', t.tabela || '_estado_empresa', t.tabela);
    execute format('create trigger %I before insert or update or delete on public.%I
                    for each row execute function public.guard_org_write(%L)',
                   t.tabela || '_estado_empresa', t.tabela, t.modulo);
  end loop;
end
$gatilhos$;

-- ---------------------------------------------------------------------------
-- 2b. Leitura: regra restritiva (soma-se às regras que já existem)
-- ---------------------------------------------------------------------------
do $leitura$
declare
  t record;
begin
  for t in
    select * from (values
      ('units', ''), ('sectors', ''), ('job_roles', ''), ('workers', ''), ('record_signatures', ''),
      ('processes', 'pgr'), ('activities', 'pgr'), ('risks', 'pgr'), ('risk_job_roles', 'pgr'),
      ('action_plans', 'acoes'), ('actions', 'acoes'), ('action_evidences', 'acoes'),
      ('ppe_items', 'epi'), ('ppe_deliveries', 'epi'), ('ppe_job_roles', 'epi'),
      ('events', 'eventos'), ('event_files', 'eventos'), ('event_investigations', 'eventos'),
      ('event_causes', 'analise_causas'),
      ('aprs', 'apr_pt'), ('apr_steps', 'apr_pt'), ('apr_revisions', 'apr_pt'),
      ('work_permits', 'apr_pt'), ('permit_checks', 'apr_pt'), ('task_signatures', 'apr_pt')
    ) as x(tabela, modulo)
  loop
    if to_regclass('public.' || t.tabela) is null then continue; end if;
    execute format('drop policy if exists %I on public.%I', t.tabela || '_estado_empresa', t.tabela);
    if t.modulo = '' then
      execute format('create policy %I on public.%I as restrictive for select to authenticated
                      using (organization_id in (select public.orgs_leitura()) or (select public.is_platform_admin()))',
                     t.tabela || '_estado_empresa', t.tabela);
    else
      execute format('create policy %I on public.%I as restrictive for select to authenticated
                      using (organization_id in (select public.orgs_com_modulo(%L)) or (select public.is_platform_admin()))',
                     t.tabela || '_estado_empresa', t.tabela, t.modulo);
    end if;
  end loop;
end
$leitura$;

-- Fotos de evidência: ler só com a empresa liberada; enviar só se ela puder gravar.
drop policy if exists evidencias_estado_leitura on storage.objects;
create policy evidencias_estado_leitura on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'evidencias' or (storage.foldername(name))[1] in (select x::text from public.orgs_leitura() x));
drop policy if exists evidencias_estado_envio on storage.objects;
create policy evidencias_estado_envio on storage.objects as restrictive for insert to authenticated
  with check (bucket_id not in ('evidencias', 'logos')
              or (storage.foldername(name))[1] in (select x::text from public.orgs_gravacao() x));

-- ---------------------------------------------------------------------------
-- 3. Equipe EHS One: mudar o estado e ver na lista de empresas
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_status(p_org uuid, p_status text, p_ate date default null, p_motivo text default null)
returns void language plpgsql security definer set search_path = public as $f$
begin
  if not public.is_platform_admin() then raise exception 'Acesso só da equipe EHS One.'; end if;
  if p_status not in ('trial', 'piloto', 'ativo', 'suspenso', 'cancelado') then raise exception 'Situação inválida.'; end if;
  if p_status in ('trial', 'piloto') and p_ate is null
     and (select trial_ends_at from public.organizations where id = p_org) < now() then
    raise exception 'Informe até quando vale o teste ou o piloto.';
  end if;
  if p_status in ('suspenso', 'cancelado') and coalesce(trim(p_motivo), '') = '' then
    raise exception 'Escreva o motivo para suspender ou cancelar.';
  end if;
  update public.organizations
     set status = p_status,
         trial_ends_at = coalesce(p_ate::timestamp + interval '23 hours 59 minutes', trial_ends_at),
         status_reason = nullif(trim(p_motivo), ''),
         status_changed_at = now(),
         status_changed_by = auth.uid()
   where id = p_org;
  if not found then raise exception 'Empresa não encontrada.'; end if;
end;
$f$;

drop function if exists public.admin_organizations();
create function public.admin_organizations()
returns table (id uuid, name text, plan text, trial_ends_at timestamptz, created_at timestamptz,
               members bigint, workers bigint, pending_requests bigint, extra_modules text[], removed_modules text[],
               status text, status_reason text, situacao text)
language plpgsql stable security definer set search_path = public as $f$
begin
  if not public.is_platform_admin() then raise exception 'Acesso só da equipe EHS One.'; end if;
  return query
  select o.id, o.name, o.plan, o.trial_ends_at, o.created_at,
         (select count(*) from public.memberships m where m.organization_id = o.id),
         (select count(*) from public.workers w where w.organization_id = o.id and w.active),
         (select count(*) from public.plan_requests r where r.organization_id = o.id and r.status = 'pendente'),
         coalesce((select array_agg(x.module_code order by x.module_code) from public.organization_modules x
                   where x.organization_id = o.id and x.enabled), '{}'),
         coalesce((select array_agg(x.module_code order by x.module_code) from public.organization_modules x
                   where x.organization_id = o.id and not x.enabled), '{}'),
         o.status, o.status_reason, public.org_situacao(o.id)
  from public.organizations o
  order by o.created_at desc;
end;
$f$;

revoke all on function public.admin_set_status(uuid, text, date, text), public.admin_organizations() from public, anon;
grant execute on function public.admin_set_status(uuid, text, date, text), public.admin_organizations() to authenticated;

commit;

select '0051: pronto no banco' as resultado
 where to_regprocedure('public.admin_set_status(uuid, text, date, text)') is not null;
