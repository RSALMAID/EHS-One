-- EHS One · 0030 · Contratadas (terceiros) e perfil "contratada"
-- Empresa contratada → funcionários → documentos → treinamentos → ASO → integração → liberação.
-- Cada funcionário de contratada aparece como liberado (verde) ou bloqueado (vermelho), com o motivo.
-- O perfil "contratada" é o responsável da empresa terceira: entra no portal /terceiro e vê só a
-- própria contratada (funcionários, situação e documentos); não vê nada de saúde além do motivo.
-- Só acrescenta: nenhuma tabela ou dado existente é apagado.
--
-- Pode rodar mais de uma vez: se já foi rodado neste banco, não faz nada.

do $migracao$
begin
  if to_regclass('public.contractors') is not null then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;
  execute $sql$

alter type public.member_role add value if not exists 'contratada';

insert into public.modules (code, name, sort) values ('terceiros', 'Terceiros (contratadas)', 135)
on conflict (code) do nothing;
insert into public.plan_modules (plan, module_code)
select p, 'terceiros' from unnest(array['teste', 'empresa', 'consultor']) as p
on conflict do nothing;

create table public.contractors (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  name             text not null check (length(trim(name)) > 0),
  cnpj             text,
  service          text,                 -- o que a contratada faz na empresa
  contact_name     text,
  contact_email    text,
  contact_phone    text,
  contract_start   date,
  contract_end     date,
  active           boolean not null default true,
  notes            text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index contractors_org_idx on public.contractors(organization_id, name);

create table public.contractor_documents (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  contractor_id    uuid not null references public.contractors(id) on delete cascade,
  title            text not null check (length(trim(title)) > 0),   -- ex.: PGR, PCMSO, seguro de vida
  valid_until      date,
  file_path        text,                 -- bucket "documentos": <org>/contratadas/<contratada>/<arquivo>
  file_name        text,
  created_by       uuid references auth.users(id) default auth.uid(),
  created_at       timestamptz not null default now()
);
create index contractor_documents_idx on public.contractor_documents(contractor_id);

alter table public.workers
  add column if not exists contractor_id uuid references public.contractors(id) on delete set null,
  add column if not exists integration_on date;          -- integração de segurança feita em
alter table public.memberships add column if not exists contractor_id uuid references public.contractors(id) on delete cascade;
alter table public.invitations add column if not exists contractor_id uuid references public.contractors(id) on delete cascade;

-- Contratada do usuário logado nesta empresa (só para o perfil "contratada").
create or replace function public.my_contractor(org uuid)
returns uuid language sql stable security definer set search_path = public as $f$
  select m.contractor_id from public.memberships m
  where m.organization_id = org and m.user_id = auth.uid() and m.role::text = 'contratada';
$f$;
revoke all on function public.my_contractor(uuid) from public, anon;
grant execute on function public.my_contractor(uuid) to authenticated;

create or replace function public.contractor_same_org_check()
returns trigger language plpgsql security definer set search_path = public as $f$
declare dono uuid;
begin
  if new.contractor_id is not null then
    select organization_id into dono from public.contractors where id = new.contractor_id;
    if dono is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
  end if;
  return new;
end;
$f$;
create trigger contractor_documents_same_org before insert or update on public.contractor_documents
  for each row execute function public.contractor_same_org_check();
create trigger workers_contractor_same_org before insert or update of contractor_id on public.workers
  for each row execute function public.contractor_same_org_check();
create trigger memberships_contractor_same_org before insert or update of contractor_id on public.memberships
  for each row execute function public.contractor_same_org_check();
create trigger invitations_contractor_same_org before insert or update of contractor_id on public.invitations
  for each row execute function public.contractor_same_org_check();

create trigger contractors_touch before update on public.contractors
  for each row execute function public.touch_updated_at();
create trigger contractors_audit after insert or update or delete on public.contractors
  for each row execute function public.audit_row();
create trigger contractor_documents_audit after insert or update or delete on public.contractor_documents
  for each row execute function public.audit_row();

-- RLS: a equipe vê tudo; o responsável da contratada vê só a dele.
alter table public.contractors enable row level security;
alter table public.contractor_documents enable row level security;
grant select, insert, update, delete on public.contractors, public.contractor_documents to authenticated;

create policy contractors_select on public.contractors for select
  using (public.is_staff(organization_id) or id = public.my_contractor(organization_id));
create policy contractors_write on public.contractors for all
  using (public.has_role(organization_id, array['proprietario','admin_ehs','gestor']::public.member_role[]))
  with check (public.has_role(organization_id, array['proprietario','admin_ehs','gestor']::public.member_role[]));

create policy contractor_documents_select on public.contractor_documents for select
  using (public.is_staff(organization_id) or contractor_id = public.my_contractor(organization_id));
create policy contractor_documents_write on public.contractor_documents for all
  using (public.has_role(organization_id, array['proprietario','admin_ehs','gestor']::public.member_role[])
         or contractor_id = public.my_contractor(organization_id))
  with check (public.has_role(organization_id, array['proprietario','admin_ehs','gestor']::public.member_role[])
              or contractor_id = public.my_contractor(organization_id));

-- Funcionários: o responsável da contratada vê, cadastra e edita só os dela.
create policy workers_contratada_select on public.workers for select
  using (contractor_id is not null and contractor_id = public.my_contractor(organization_id));
create policy workers_contratada_insert on public.workers for insert
  with check (contractor_id is not null and contractor_id = public.my_contractor(organization_id) and is_contractor);
create policy workers_contratada_update on public.workers for update
  using (contractor_id is not null and contractor_id = public.my_contractor(organization_id))
  with check (contractor_id = public.my_contractor(organization_id) and is_contractor);

-- O responsável da contratada não pode mudar quem tem login, a integração (feita pela empresa) nem o código da carteirinha.
create or replace function public.workers_contratada_guard()
returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if public.my_contractor(new.organization_id) is not null and not public.is_staff(new.organization_id) then
    if tg_op = 'INSERT' then
      new.user_id := null; new.integration_on := null;
    else
      new.user_id := old.user_id; new.integration_on := old.integration_on;
      if to_jsonb(old) ? 'badge_token' then
        new := jsonb_populate_record(new, jsonb_build_object('badge_token', to_jsonb(old)->'badge_token'));
      end if;
    end if;
  end if;
  return new;
end;
$f$;
create trigger workers_contratada_guard before insert or update on public.workers
  for each row execute function public.workers_contratada_guard();

-- Convite do responsável da contratada: proprietário, admin EHS e gestor podem convidar.
create policy invitations_contratada on public.invitations for insert
  with check (public.has_role(organization_id, array['admin_ehs','gestor']::public.member_role[])
              and role::text = 'contratada' and contractor_id is not null);

-- Aceitar convite: agora leva junto a contratada.
create or replace function public.accept_invitations()
returns integer
language plpgsql security definer set search_path = public
as $f$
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
    insert into public.memberships (organization_id, user_id, role, contractor_id)
    values (inv.organization_id, auth.uid(), inv.role, inv.contractor_id)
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
revoke all on function public.accept_invitations() from public, anon;
grant execute on function public.accept_invitations() to authenticated;

-- Liberação de um funcionário de contratada: devolve se está liberado e os motivos do bloqueio.
-- Integração vale 12 meses. Treinamentos exigidos são os do cargo (matriz cargo × treinamento).
create or replace function public.worker_clearance(p_worker uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $f$
declare w record; c record; a record; t record; motivos text[] := '{}'; hoje date := current_date;
begin
  select * into w from public.workers where id = p_worker;
  if w.id is null then return null; end if;
  if not w.active then motivos := array_append(motivos, 'inativo'); end if;
  if w.contractor_id is not null then
    select * into c from public.contractors where id = w.contractor_id;
    if not c.active then motivos := array_append(motivos, 'contratada inativa'); end if;
    if c.contract_end is not null and c.contract_end < hoje then motivos := array_append(motivos, 'contrato vencido'); end if;
    for t in select title from public.contractor_documents
             where contractor_id = c.id and valid_until is not null and valid_until < hoje loop
      motivos := array_append(motivos, ('documento vencido: ' || t.title));
    end loop;
  end if;
  if w.integration_on is null then motivos := array_append(motivos, 'sem integração');
  elsif w.integration_on + interval '12 months' < hoje then motivos := array_append(motivos, 'integração vencida');
  end if;
  select result::text as result, next_due into a from public.asos where worker_id = w.id order by issued_on desc limit 1;
  if a is null or a.result is null then motivos := array_append(motivos, 'sem ASO');
  elsif a.result = 'inapto' then motivos := array_append(motivos, 'ASO inapto');
  elsif a.next_due is not null and a.next_due < hoje then motivos := array_append(motivos, 'ASO vencido');
  end if;
  for t in
    select tr.name, tr.validity_months,
           (select max(s.held_on) from public.training_attendances at
              join public.training_sessions s on s.id = at.session_id
             where at.worker_id = w.id and at.approved and s.training_id = tr.id) as feito
    from public.training_job_roles tj join public.trainings tr on tr.id = tj.training_id
    where tj.job_role_id = w.job_role_id and tr.active
  loop
    if t.feito is null then motivos := array_append(motivos, ('falta ' || t.name));
    elsif t.validity_months is not null and t.feito + make_interval(months => t.validity_months) < hoje then
      motivos := array_append(motivos, (t.name || ' vencido'));
    end if;
  end loop;
  return jsonb_build_object('liberado', cardinality(motivos) = 0, 'motivos', to_jsonb(motivos));
end;
$f$;
revoke all on function public.worker_clearance(uuid) from public, anon, authenticated;

-- Situação de todos os funcionários de uma contratada (equipe da empresa ou o responsável da contratada).
create or replace function public.contractor_clearance(p_contractor uuid)
returns table (worker_id uuid, full_name text, job_role text, active boolean, integration_on date, liberado boolean, motivos text[])
language plpgsql stable security definer set search_path = public as $f$
declare org uuid;
begin
  select organization_id into org from public.contractors where id = p_contractor;
  if org is null or not (public.is_staff(org) or coalesce(public.my_contractor(org) = p_contractor, false)) then return; end if;
  return query
    select w.id, w.full_name, j.name, w.active, w.integration_on,
           (x->>'liberado')::boolean, array(select jsonb_array_elements_text(x->'motivos'))
    from public.workers w
    left join public.job_roles j on j.id = w.job_role_id
    cross join lateral (select public.worker_clearance(w.id) as x) q
    where w.contractor_id = p_contractor
    order by w.active desc, w.full_name;
end;
$f$;
revoke all on function public.contractor_clearance(uuid) from public, anon;
grant execute on function public.contractor_clearance(uuid) to authenticated;

-- Carteirinha (0029): funcionário de contratada mostra se está liberado.
create or replace function public.badge_lookup(p_token uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $f$
declare w record; res jsonb; aso jsonb; lib jsonb;
begin
  select wk.id, wk.organization_id, wk.full_name, wk.active, wk.is_contractor, wk.contractor_id,
         o.name as empresa, j.name as cargo, s.name as setor
  into w
  from public.workers wk
  join public.organizations o on o.id = wk.organization_id
  left join public.job_roles j on j.id = wk.job_role_id
  left join public.sectors s on s.id = wk.sector_id
  where wk.badge_token = p_token;
  if w.id is null then return null; end if;

  res := jsonb_build_object(
    'nome', w.full_name, 'empresa', w.empresa, 'cargo', w.cargo, 'setor', w.setor,
    'ativo', w.active, 'contratada', w.is_contractor,
    'treinamentos', coalesce((
      select jsonb_agg(jsonb_build_object('nome', x.name, 'nr', x.norm_reference, 'realizado', x.held_on, 'vence', x.vence)
                       order by x.name)
      from (
        select distinct on (t.id) t.name, t.norm_reference, se.held_on,
               case when t.validity_months is null then null
                    else (se.held_on + make_interval(months => t.validity_months))::date end as vence
        from public.training_attendances a
        join public.training_sessions se on se.id = a.session_id
        join public.trainings t on t.id = se.training_id
        where a.worker_id = w.id and a.approved
        order by t.id, se.held_on desc
      ) x), '[]'::jsonb));

  -- Funcionário de contratada: mostra se está liberado; o motivo só para a equipe da empresa.
  if w.contractor_id is not null then
    lib := public.worker_clearance(w.id);
    res := res || jsonb_build_object('liberado', lib->'liberado',
      'contratada_nome', (select name from public.contractors where id = w.contractor_id));
    if auth.uid() is not null and public.is_staff(w.organization_id) then
      res := res || jsonb_build_object('motivos', lib->'motivos');
    end if;
  end if;

  if auth.uid() is not null and public.is_staff(w.organization_id) then
    select jsonb_build_object('resultado', a.result, 'emitido', a.issued_on, 'proximo', a.next_due)
    into aso
    from public.asos a where a.worker_id = w.id order by a.issued_on desc limit 1;
    res := res || jsonb_build_object('equipe', true, 'aso', aso);
  end if;
  return res;
end;
$f$;
revoke all on function public.badge_lookup(uuid) from public;
grant execute on function public.badge_lookup(uuid) to anon, authenticated;

-- Arquivos dos documentos das contratadas, no bucket "documentos".
create policy contratadas_docs_read on storage.objects for select to authenticated using (
  bucket_id = 'documentos' and exists (
    select 1 from public.contractor_documents d where d.file_path = storage.objects.name
      and (public.is_staff(d.organization_id) or d.contractor_id = public.my_contractor(d.organization_id))));
create policy contratadas_docs_write on storage.objects for insert to authenticated with check (
  bucket_id = 'documentos' and (storage.foldername(name))[2] = 'contratadas'
  and (public.has_role(((storage.foldername(name))[1])::uuid, array['proprietario','admin_ehs','gestor']::public.member_role[])
       or public.my_contractor(((storage.foldername(name))[1])::uuid)::text = (storage.foldername(name))[3]));
create policy contratadas_docs_delete on storage.objects for delete to authenticated using (
  bucket_id = 'documentos' and (storage.foldername(name))[2] = 'contratadas'
  and (public.has_role(((storage.foldername(name))[1])::uuid, array['proprietario','admin_ehs','gestor']::public.member_role[])
       or public.my_contractor(((storage.foldername(name))[1])::uuid)::text = (storage.foldername(name))[3]));

  $sql$;
end $migracao$;

select '0030: pronto no banco' as resultado where to_regclass('public.contractors') is not null;
