-- EHS One · 0054 · V1 comercial, Etapa 5: histórico completo e LGPD
-- 1. Histórico de alterações (audit_log) também em equipe, convites, empresa, módulos, fotos de eventos,
--    investigação, EPI/risco por função, versões e link público da APR. Ninguém altera nem apaga o histórico.
-- 2. Registro de acessos (access_log): login, exportação, abertura de fotos e consulta pública da APR pelo QR.
-- 3. CPF restrito: só Proprietário, Profissional EHS e o próprio trabalhador veem; os demais da equipe veem mascarado.
--    No histórico o CPF fica sempre mascarado.
-- 4. Anonimizar ex-trabalhador (desligado): nome vira "Ex-colaborador 0001"; registros de SST ficam.
-- 5. Restaurar registro excluído pelo histórico (Proprietário ou Profissional EHS, com verificação em duas etapas).
-- Não apaga nada. Pode rodar mais de uma vez. Precisa do 0053 rodado antes.

begin;
set local client_min_messages = warning;

do $guarda$
begin
  if to_regclass('public.inspections') is null then
    raise exception 'Rode antes o 0053_v1_checklists.sql.';
  end if;
end
$guarda$;

-- 1. Histórico -------------------------------------------------------------
alter table public.workers add column if not exists anonymized_at timestamptz;

create or replace function public.mascarar_cpf(p text)
returns text language sql immutable as $f$
  select case when coalesce(p, '') = '' then p
    else '***.***.***-' || right(regexp_replace(p, '\D', '', 'g'), 2) end;
$f$;

-- Chave do registro: "id" ou as colunas passadas no gatilho (ex.: 'organization_id,user_id').
create or replace function public.audit_row()
returns trigger language plpgsql security definer set search_path = public as $f$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  velho jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  novo jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  chave text := coalesce(tg_argv[0], 'id');
  org uuid;
  rid uuid;
begin
  org := coalesce((rec->>'organization_id')::uuid, case when tg_table_name = 'organizations' then (rec->>'id')::uuid end);
  if org is null then return null; end if;
  if position(',' in chave) > 0 then
    rid := md5(tg_table_name || ':' || (select string_agg(coalesce(rec->>k, ''), '|') from unnest(string_to_array(chave, ',')) k))::uuid;
  else
    rid := coalesce((rec->>chave)::uuid, md5(rec::text)::uuid);
  end if;
  if tg_table_name = 'workers' then
    if velho ? 'cpf' then velho := jsonb_set(velho, '{cpf}', to_jsonb(public.mascarar_cpf(velho->>'cpf'))); end if;
    if novo ? 'cpf' then novo := jsonb_set(novo, '{cpf}', to_jsonb(public.mascarar_cpf(novo->>'cpf'))); end if;
  end if;
  insert into public.audit_log (organization_id, table_name, record_id, operation, old_data, new_data, justification)
  values (org, tg_table_name, rid, tg_op, velho, novo, nullif(current_setting('ehs.justification', true), ''));
  return null;
end;
$f$;

do $gat$
declare g record;
begin
  for g in select * from (values
    ('apr_revisions', 'id'), ('event_files', 'id'), ('event_investigations', 'event_id'), ('invitations', 'id'),
    ('memberships', 'organization_id,user_id'), ('organization_modules', 'organization_id,module_code'),
    ('organizations', 'id'), ('ppe_job_roles', 'ppe_item_id,job_role_id'), ('risk_job_roles', 'risk_id,job_role_id'),
    ('apr_public_links', 'apr_id')
  ) as x(tabela, chave) loop
    if to_regclass('public.' || g.tabela) is null then continue; end if;
    execute format('drop trigger if exists %I on public.%I', g.tabela || '_audit', g.tabela);
    execute format('create trigger %I after insert or update or delete on public.%I for each row execute function public.audit_row(%L)',
                   g.tabela || '_audit', g.tabela, g.chave);
  end loop;
end
$gat$;

-- CPF já gravado no histórico fica mascarado.
update public.audit_log set
  old_data = case when old_data ? 'cpf' then jsonb_set(old_data, '{cpf}', to_jsonb(public.mascarar_cpf(old_data->>'cpf'))) else old_data end,
  new_data = case when new_data ? 'cpf' then jsonb_set(new_data, '{cpf}', to_jsonb(public.mascarar_cpf(new_data->>'cpf'))) else new_data end
where table_name = 'workers' and (coalesce(old_data->>'cpf', '') !~ '^\*' or coalesce(new_data->>'cpf', '') !~ '^\*');

revoke insert, update, delete, truncate on public.audit_log from authenticated, anon;

-- Nomes das pessoas no Histórico (o Auditor também vê).
create or replace function public.org_people(p_org uuid)
returns table(user_id uuid, email text, full_name text, role public.member_role)
language sql stable security definer set search_path = public as $f$
  select m.user_id, u.email::text,
    coalesce((select w.full_name from public.workers w
              where w.organization_id = p_org and w.user_id = m.user_id order by w.active desc limit 1),
             nullif(u.raw_user_meta_data ->> 'full_name', ''), u.email::text),
    m.role
  from public.memberships m join auth.users u on u.id = m.user_id
  where m.organization_id = p_org and public.meu_perfil(p_org) in ('proprietario', 'admin_ehs', 'auditor')
  order by 3;
$f$;

-- 2. Registro de acessos ----------------------------------------------------
create table if not exists public.access_log (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid default auth.uid(),
  kind text not null check (kind in ('login', 'exportacao', 'foto', 'qr_publico')),
  detail jsonb not null default '{}',
  at timestamptz not null default now()
);
create index if not exists access_log_org_idx on public.access_log (organization_id, at desc);
alter table public.access_log enable row level security;
drop policy if exists access_log_select on public.access_log;
create policy access_log_select on public.access_log for select to authenticated
  using (public.meu_perfil(organization_id) in ('proprietario', 'admin_ehs', 'auditor'));
drop policy if exists access_log_estado_empresa on public.access_log;
create policy access_log_estado_empresa on public.access_log as restrictive for select to authenticated
  using (organization_id in (select public.orgs_leitura()) or (select public.is_platform_admin()));
revoke all on public.access_log from anon, authenticated;
grant select on public.access_log to authenticated;

create or replace function public.registrar_acesso(p_org uuid, p_tipo text, p_detalhe jsonb default '{}')
returns void language plpgsql security definer set search_path = public as $f$
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  if length(coalesce(p_detalhe, '{}')::text) > 2000 then p_detalhe := '{}'; end if;
  if p_tipo = 'login' then
    insert into public.access_log (organization_id, user_id, kind, detail)
    select m.organization_id, auth.uid(), 'login', coalesce(p_detalhe, '{}')
    from public.memberships m where m.user_id = auth.uid();
  elsif p_tipo in ('exportacao', 'foto') and public.is_member(p_org) then
    insert into public.access_log (organization_id, user_id, kind, detail)
    values (p_org, auth.uid(), p_tipo, coalesce(p_detalhe, '{}'));
  end if;
end;
$f$;

create or replace function public.registrar_consulta_publica(p_token uuid)
returns void language sql security definer set search_path = public as $f$
  insert into public.access_log (organization_id, user_id, kind, detail)
  select l.organization_id, auth.uid(), 'qr_publico', jsonb_build_object('apr_id', l.apr_id)
  from public.apr_public_links l where l.token = p_token and l.enabled;
$f$;

revoke execute on function public.registrar_acesso(uuid, text, jsonb), public.registrar_consulta_publica(uuid) from public;
grant execute on function public.registrar_acesso(uuid, text, jsonb) to authenticated;
grant execute on function public.registrar_consulta_publica(uuid) to anon, authenticated;

-- 3. CPF restrito -----------------------------------------------------------
do $cpf$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ') into cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'workers' and column_name <> 'cpf';
  execute 'revoke select on public.workers from anon, authenticated';
  execute format('grant select (%s) on public.workers to authenticated', cols);
end
$cpf$;

create or replace function public.worker_cpf(p_worker uuid)
returns text language plpgsql stable security definer set search_path = public as $f$
declare w record;
begin
  select cpf, organization_id into w from public.workers where id = p_worker;
  if not found or coalesce(w.cpf, '') = '' then return null; end if;
  if public.meu_perfil(w.organization_id) in ('proprietario', 'admin_ehs') or public.owns_worker(p_worker) then
    return w.cpf;
  elsif public.is_staff(w.organization_id) then
    return public.mascarar_cpf(w.cpf);
  end if;
  return null;
end;
$f$;
revoke execute on function public.worker_cpf(uuid) from public, anon;
grant execute on function public.worker_cpf(uuid) to authenticated;

-- 4. Anonimizar ex-trabalhador ---------------------------------------------
create or replace function public.anonimizar_trabalhador(p_worker uuid, p_motivo text)
returns text language plpgsql security definer set search_path = public as $f$
declare w record; nome text; tira jsonb;
begin
  select * into w from public.workers where id = p_worker for update;
  if not found or coalesce(public.meu_perfil(w.organization_id), '') not in ('proprietario', 'admin_ehs') then
    raise exception 'Só o Proprietário ou o Profissional EHS da empresa pode anonimizar.';
  end if;
  if w.anonymized_at is not null then return w.full_name; end if;
  if w.active then raise exception 'Desligue o trabalhador antes de anonimizar.'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escreva o motivo da anonimização.'; end if;
  nome := 'Ex-colaborador ' || lpad((select count(*) + 1 from public.workers
            where organization_id = w.organization_id and anonymized_at is not null)::text, 4, '0');
  perform set_config('ehs.justification', 'Anonimização (LGPD): ' || trim(p_motivo), true);
  if w.user_id is not null then
    delete from public.memberships where organization_id = w.organization_id and user_id = w.user_id and role::text = 'trabalhador';
  end if;
  delete from public.invitations where worker_id = p_worker and accepted_at is null;
  update public.workers set full_name = nome, cpf = null, email = null, nit = null, birth_date = null, sex = null,
    user_id = null, anonymized_at = now() where id = p_worker;
  -- O histórico desta pessoa também perde os dados pessoais.
  tira := jsonb_build_object('full_name', nome, 'cpf', null, 'email', null, 'nit', null, 'birth_date', null, 'sex', null);
  update public.audit_log set
    old_data = case when old_data is not null then old_data || tira end,
    new_data = case when new_data is not null then new_data || tira end
  where organization_id = w.organization_id and table_name = 'workers' and record_id = p_worker;
  update public.audit_log set
    old_data = case when old_data is not null then old_data || '{"email": null}' end,
    new_data = case when new_data is not null then new_data || '{"email": null}' end
  where organization_id = w.organization_id and table_name = 'invitations'
    and coalesce(old_data->>'worker_id', new_data->>'worker_id') = p_worker::text;
  return nome;
end;
$f$;
revoke execute on function public.anonimizar_trabalhador(uuid, text) from public, anon;
grant execute on function public.anonimizar_trabalhador(uuid, text) to authenticated;

-- 5. Restaurar registro excluído --------------------------------------------
-- Restaura o registro e os que foram excluídos junto com ele (mesma hora e mesma pessoa).
create or replace function public.restaurar_registro(p_id bigint)
returns integer language plpgsql security definer set search_path = public as $f$
declare
  a public.audit_log;
  r record;
  n integer := 0;
  avancou boolean;
  existe boolean;
  cols text;
  fora text[] := array['organizations', 'memberships', 'invitations', 'organization_modules', 'workers', 'apr_revisions',
                       'apr_public_links', 'record_signatures', 'task_signatures', 'inspection_signatures'];
begin
  select * into a from public.audit_log where id = p_id;
  if not found or coalesce(public.meu_perfil(a.organization_id), '') not in ('proprietario', 'admin_ehs') then
    raise exception 'Só o Proprietário ou o Profissional EHS da empresa pode restaurar.';
  end if;
  if a.operation <> 'DELETE' then raise exception 'Só dá para restaurar um registro excluído.'; end if;
  if a.table_name = any(fora) or to_regclass('public.' || a.table_name) is null then
    raise exception 'Este tipo de registro não pode ser restaurado pelo histórico.';
  end if;
  perform set_config('ehs.justification', 'Restaurado do histórico #' || p_id, true);
  create temp table if not exists restaurar_fila (id bigint, tabela text, rid uuid, dados jsonb, feito boolean) on commit drop;
  delete from restaurar_fila;
  insert into restaurar_fila
    select l.id, l.table_name, l.record_id, l.old_data, false from public.audit_log l
    where l.organization_id = a.organization_id and l.operation = 'DELETE' and l.changed_at = a.changed_at
      and l.changed_by is not distinct from a.changed_by and l.old_data ? 'id'
      and l.table_name <> all(fora) and to_regclass('public.' || l.table_name) is not null;
  loop
    avancou := false;
    for r in select * from restaurar_fila where not feito order by (id <> p_id), id loop
      execute format('select exists (select 1 from public.%I where id = $1)', r.tabela) into existe using r.rid;
      if existe then
        update restaurar_fila set feito = true where id = r.id;
        continue;
      end if;
      begin
        select string_agg(quote_ident(attname), ', ' order by attnum) into cols from pg_attribute
        where attrelid = ('public.' || r.tabela)::regclass and attnum > 0 and not attisdropped
          and attgenerated = '' and attidentity <> 'a';
        execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1)',
                       r.tabela, cols, cols, r.tabela) using r.dados;
        update restaurar_fila set feito = true where id = r.id;
        n := n + 1; avancou := true;
      exception when foreign_key_violation then
        null;
      end;
    end loop;
    exit when not avancou;
  end loop;
  if not (select feito from restaurar_fila where id = p_id) then
    raise exception 'Restaure antes o registro principal ao qual este pertence.';
  end if;
  return n;
end;
$f$;
revoke execute on function public.restaurar_registro(bigint) from public, anon;
grant execute on function public.restaurar_registro(bigint) to authenticated;

commit;
