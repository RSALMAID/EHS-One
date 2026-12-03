-- EHS One · 0027 · Laudos (LTCAT, insalubridade, periculosidade) e PPP
-- Laudo com responsável técnico e conclusão por GHE (insalubridade, periculosidade, aposentadoria especial,
-- EPC e EPI eficazes). Histórico de lotação do trabalhador (período, setor, cargo, CBO, GHE, atividades),
-- que alimenta o PPP junto com as medições, os EPIs entregues e os ASOs.
-- Só acrescenta: não apaga nem muda dados existentes.
--
-- Pode rodar mais de uma vez: se já foi rodado neste banco, não faz nada.

do $migracao$
begin
  if to_regclass('public.technical_reports') is not null then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;
  execute $sql$

alter table public.workers
  add column if not exists nit text check (nit is null or length(trim(nit)) between 5 and 20),   -- NIT/PIS/PASEP
  add column if not exists birth_date date,
  add column if not exists sex text check (sex is null or sex in ('M', 'F'));

create table public.technical_reports (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations(id) on delete cascade,
  kind                text not null check (kind in ('ltcat', 'insalubridade', 'periculosidade', 'ergonomia', 'outro')),
  title               text not null check (length(trim(title)) > 0),
  issued_on           date,
  valid_until         date,                 -- revisão prevista (o LTCAT não vence, mas deve ser revisto)
  responsible_name    text,
  responsible_council text,                 -- ex.: CREA-SP 123456, CRM-PR 7890
  responsible_nit     text,
  art_number          text,                 -- ART/RRT
  document_id         uuid references public.documents(id) on delete set null,   -- arquivo em Documentos
  notes               text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index technical_reports_org_idx on public.technical_reports(organization_id, issued_on desc);

create table public.report_findings (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations(id) on delete cascade,
  report_id           uuid not null references public.technical_reports(id) on delete cascade,
  group_id            uuid not null references public.exposure_groups(id) on delete cascade,
  agents              text,                 -- agentes avaliados e conclusões
  insalubrity         text not null default 'nao' check (insalubrity in ('nao', 'minimo', 'medio', 'maximo')),
  hazardous           boolean not null default false,
  special_retirement  text not null default 'nao' check (special_retirement in ('nao', '15', '20', '25')),
  epc_effective       boolean,
  epi_effective       boolean,
  basis               text,                 -- fundamentação (anexo da NR-15/NR-16, Decreto 3.048…)
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (report_id, group_id)
);

create table public.worker_assignments (
  id                  uuid primary key default gen_random_uuid(),
  organization_id     uuid not null references public.organizations(id) on delete cascade,
  worker_id           uuid not null references public.workers(id) on delete cascade,
  started_on          date not null,
  ended_on            date check (ended_on is null or ended_on >= started_on),
  sector_id           uuid references public.sectors(id) on delete set null,
  job_role_id         uuid references public.job_roles(id) on delete set null,
  function_name       text,
  cbo                 text,
  group_id            uuid references public.exposure_groups(id) on delete set null,
  activities          text,                 -- profissiografia: descrição das atividades
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create index worker_assignments_worker_idx on public.worker_assignments(worker_id, started_on);

create or replace function public.ppp_same_org_check()
returns trigger language plpgsql security definer set search_path = public as $f$
declare ids uuid[]; tabelas text[]; i int; dono uuid;
begin
  if tg_table_name = 'technical_reports' then
    ids := array[new.document_id]; tabelas := array['documents'];
  elsif tg_table_name = 'report_findings' then
    ids := array[new.report_id, new.group_id]; tabelas := array['technical_reports', 'exposure_groups'];
  else
    ids := array[new.worker_id, new.sector_id, new.job_role_id, new.group_id];
    tabelas := array['workers', 'sectors', 'job_roles', 'exposure_groups'];
  end if;
  for i in 1 .. array_length(ids, 1) loop
    if ids[i] is not null then
      execute format('select organization_id from public.%I where id = $1', tabelas[i]) into dono using ids[i];
      if dono is distinct from new.organization_id then
        raise exception 'registro de outra empresa';
      end if;
    end if;
  end loop;
  return new;
end;
$f$;

do $d$
declare t text;
begin
  foreach t in array array['technical_reports', 'report_findings', 'worker_assignments'] loop
    execute format(
      'create trigger %1$s_same_org before insert or update on public.%1$s
         for each row execute function public.ppp_same_org_check();
       create trigger %1$s_audit after insert or update or delete on public.%1$s
         for each row execute function public.audit_row();
       create trigger %1$s_touch before update on public.%1$s
         for each row execute function public.touch_updated_at();
       alter table public.%1$s enable row level security;
       create policy %1$s_select on public.%1$s for select using (public.is_staff(organization_id));
       create policy %1$s_write on public.%1$s for all
         using (public.has_role(organization_id, array[''proprietario'',''admin_ehs'',''gestor'']::public.member_role[]))
         with check (public.has_role(organization_id, array[''proprietario'',''admin_ehs'',''gestor'']::public.member_role[]));
       grant select, insert, update, delete on public.%1$s to authenticated;', t);
  end loop;
end $d$;
revoke all on function public.ppp_same_org_check() from public, anon;
grant execute on function public.ppp_same_org_check() to authenticated;

  $sql$;
end $migracao$;

select '0027: pronto no banco' as resultado where to_regclass('public.technical_reports') is not null;
