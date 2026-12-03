-- EHS One · 0026 · Licenças ambientais e condicionantes
-- Licença (LP, LI, LO, LAS, outorga, AVCB…), com validade e prazo para pedir a renovação.
-- Condicionantes com prazo e periodicidade; cada cumprimento fica registrado e o próximo prazo é calculado.
--
-- Pode rodar mais de uma vez: se já foi rodado neste banco, não faz nada.

do $migracao$
begin
  if to_regclass('public.env_licenses') is not null then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;
  execute $sql$

create table public.env_licenses (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  unit_id          uuid references public.units(id) on delete set null,
  kind             text not null check (kind in ('LP', 'LI', 'LO', 'LAS', 'LAU', 'outorga', 'AVCB', 'alvara', 'outra')),
  number           text,
  agency           text,                 -- órgão emissor
  activity         text,                 -- atividade licenciada
  issued_on        date,
  valid_until      date,
  renewal_days     integer not null default 120 check (renewal_days between 0 and 730),  -- antecedência para pedir a renovação
  renewal_requested_on date,
  notes            text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index env_licenses_org_idx on public.env_licenses(organization_id, valid_until);

create table public.license_conditions (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  license_id       uuid not null references public.env_licenses(id) on delete cascade,
  code             text,                 -- número da condicionante na licença
  description      text not null check (length(trim(description)) > 0),
  frequency        text not null default 'unica'
                   check (frequency in ('unica', 'mensal', 'trimestral', 'semestral', 'anual', 'continua')),
  next_due_on      date,                 -- próximo prazo (vazio em contínua ou já cumprida)
  responsible_id   uuid references public.workers(id) on delete set null,
  done             boolean not null default false,   -- única já cumprida
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index license_conditions_due_idx on public.license_conditions(organization_id, next_due_on);

create table public.condition_fulfillments (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  condition_id     uuid not null references public.license_conditions(id) on delete cascade,
  done_on          date not null default current_date,
  due_on           date,                 -- prazo que foi cumprido
  protocol         text,                 -- protocolo no órgão, quando houver
  notes            text,
  created_by       uuid references auth.users(id) default auth.uid(),
  created_at       timestamptz not null default now()
);

create or replace function public.license_same_org_check()
returns trigger language plpgsql security definer set search_path = public as $f$
declare a uuid; b uuid;
begin
  a := new.organization_id; b := a;
  if tg_table_name = 'env_licenses' then
    if new.unit_id is not null then select organization_id into a from public.units where id = new.unit_id; end if;
  elsif tg_table_name = 'license_conditions' then
    select organization_id into a from public.env_licenses where id = new.license_id;
    if new.responsible_id is not null then select organization_id into b from public.workers where id = new.responsible_id; end if;
  else
    select organization_id into a from public.license_conditions where id = new.condition_id;
  end if;
  if a is distinct from new.organization_id or b is distinct from new.organization_id then
    raise exception 'registro de outra empresa';
  end if;
  return new;
end;
$f$;

do $d$
declare t text;
begin
  foreach t in array array['env_licenses', 'license_conditions', 'condition_fulfillments'] loop
    execute format(
      'create trigger %1$s_same_org before insert or update on public.%1$s
         for each row execute function public.license_same_org_check();
       create trigger %1$s_audit after insert or update or delete on public.%1$s
         for each row execute function public.audit_row();
       alter table public.%1$s enable row level security;
       create policy %1$s_select on public.%1$s for select using (public.is_staff(organization_id));
       create policy %1$s_write on public.%1$s for all
         using (public.has_role(organization_id, array[''proprietario'',''admin_ehs'',''gestor'']::public.member_role[]))
         with check (public.has_role(organization_id, array[''proprietario'',''admin_ehs'',''gestor'']::public.member_role[]));
       grant select, insert, update, delete on public.%1$s to authenticated;', t);
  end loop;
end $d$;
create trigger env_licenses_touch before update on public.env_licenses
  for each row execute function public.touch_updated_at();
create trigger license_conditions_touch before update on public.license_conditions
  for each row execute function public.touch_updated_at();

-- Registra o cumprimento e calcula o próximo prazo pela periodicidade.
create or replace function public.fulfill_condition(p_condition uuid, p_done_on date, p_protocol text default null, p_notes text default null)
returns date language plpgsql security invoker set search_path = public as $f$
declare c record; proximo date;
begin
  select * into c from public.license_conditions where id = p_condition;
  if c.id is null then raise exception 'Condicionante não encontrada.'; end if;
  insert into public.condition_fulfillments (organization_id, condition_id, done_on, due_on, protocol, notes)
  values (c.organization_id, c.id, coalesce(p_done_on, current_date), c.next_due_on, p_protocol, p_notes);
  proximo := case c.frequency
    when 'mensal' then coalesce(c.next_due_on, p_done_on) + interval '1 month'
    when 'trimestral' then coalesce(c.next_due_on, p_done_on) + interval '3 months'
    when 'semestral' then coalesce(c.next_due_on, p_done_on) + interval '6 months'
    when 'anual' then coalesce(c.next_due_on, p_done_on) + interval '1 year'
    else null end;
  update public.license_conditions
  set next_due_on = proximo, done = (c.frequency = 'unica')
  where id = c.id;
  return proximo;
end;
$f$;
revoke all on function public.fulfill_condition(uuid, date, text, text) from public, anon;
grant execute on function public.fulfill_condition(uuid, date, text, text) to authenticated;
grant execute on function public.license_same_org_check() to authenticated;

  $sql$;
end $migracao$;

select '0026: pronto no banco' as resultado where to_regclass('public.env_licenses') is not null;
