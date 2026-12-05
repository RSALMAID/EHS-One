-- EHS One · testes do 0052 (perfil Auditor e verificação em duas etapas conferida no banco)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Só dados fictícios.
-- Resultado esperado: a última linha mostra "0052: todos os testes passaram".

begin;

create function pg_temp.como(u uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', u::text, true);
  -- desde a 0052 administradores só gravam com MFA: o teste entra como sessão confirmada (aal2)
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'aal', 'aal2')::text, true);
end $$;
create function pg_temp.admin() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FALHOU: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;
create function pg_temp.falha(cmd text, msg text, trecho text default null) returns void language plpgsql as $$
declare e text;
begin
  begin
    execute cmd;
  exception when others then
    e := sqlerrm;
    if trecho is not null and position(lower(trecho) in lower(e)) = 0 then
      raise exception 'FALHOU: % (erro inesperado: %)', msg, e;
    end if;
    raise notice 'ok: % (recusado: %)', msg, e;
    return;
  end;
  raise exception 'FALHOU: % (o comando foi aceito)', msg;
end $$;
grant execute on all functions in schema pg_temp to authenticated;

create temp table ids (k text primary key, v uuid);
grant select, insert on ids to authenticated;
create function pg_temp.id(k text) returns uuid language sql as $$ select v from ids where ids.k = $1 $$;
grant execute on function pg_temp.id(text) to authenticated;

-- Sessão SEM a verificação em duas etapas (aal1).
create function pg_temp.sem_mfa(u uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'aal', 'aal1')::text, true);
end $$;
grant execute on function pg_temp.sem_mfa(uuid) to authenticated;

-- Dados fictícios: Empresa Demo A com um perfil de cada.
alter table auth.users add column if not exists email_confirmed_at timestamptz;
insert into ids values
  ('uDono', gen_random_uuid()), ('uProf', gen_random_uuid()), ('uGest', gen_random_uuid()), ('uTrab', gen_random_uuid()),
  ('uAud', gen_random_uuid()), ('uPlat', gen_random_uuid()), ('uNovo', gen_random_uuid()),
  ('orgA', gen_random_uuid()), ('wTrab', gen_random_uuid()), ('wNovo', gen_random_uuid()), ('apr', gen_random_uuid());
insert into auth.users (id, email, email_confirmed_at) select v, k || '@demo.local', now() from ids where k like 'u%';
insert into public.organizations (id, name, plan, status) values (pg_temp.id('orgA'), 'Empresa Demo A', 'profissional', 'ativo');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('uDono'), 'proprietario'), (pg_temp.id('orgA'), pg_temp.id('uProf'), 'admin_ehs'),
  (pg_temp.id('orgA'), pg_temp.id('uGest'), 'gestor'), (pg_temp.id('orgA'), pg_temp.id('uTrab'), 'trabalhador'),
  (pg_temp.id('orgA'), pg_temp.id('uAud'), 'auditor');
insert into public.platform_admins (user_id) values (pg_temp.id('uPlat'));
insert into public.workers (id, organization_id, full_name, user_id) values
  (pg_temp.id('wTrab'), pg_temp.id('orgA'), 'Pessoa Demo', pg_temp.id('uTrab')),
  (pg_temp.id('wNovo'), pg_temp.id('orgA'), 'Pessoa Nova Demo', null);
insert into public.units (organization_id, name) values (pg_temp.id('orgA'), 'Unidade Demo');
insert into public.aprs (id, organization_id, title, created_by) values (pg_temp.id('apr'), pg_temp.id('orgA'), 'APR Demo', pg_temp.id('uProf'));
insert into public.events (organization_id, kind, description, reported_by) values (pg_temp.id('orgA'), 'desvio_seguranca', 'Desvio Demo', pg_temp.id('uTrab'));
insert into storage.buckets (id, name) values ('evidencias', 'evidencias') on conflict do nothing;
insert into storage.objects (bucket_id, name) values ('evidencias', pg_temp.id('orgA') || '/eventos/x/foto.jpg');

/* ---------- Auditor: vê, não grava ---------- */
select pg_temp.como(pg_temp.id('uAud'));
select pg_temp.ok(public.is_staff(pg_temp.id('orgA')), 'Auditor conta como equipe para leitura');
select pg_temp.ok((select count(*) from public.aprs) = 1 and (select count(*) from public.events) = 1
  and (select count(*) from public.units) = 1, 'Auditor vê APR, eventos e cadastros');
select pg_temp.ok((select count(*) from storage.objects where name like pg_temp.id('orgA') || '/%') = 1, 'Auditor vê as fotos');
select pg_temp.ok((select count(*) from public.audit_log where organization_id = pg_temp.id('orgA')) > 0, 'Auditor lê o histórico de alterações');
select pg_temp.falha($$insert into public.units (organization_id, name) values (pg_temp.id('orgA'), 'X')$$, 'Auditor não cria cadastro', 'Auditor');
select pg_temp.falha($$insert into public.events (organization_id, kind, description, reported_by) values (pg_temp.id('orgA'), 'desvio_seguranca', 'X', pg_temp.id('uAud'))$$,
  'Auditor não relata evento', 'Auditor');
-- alterar e apagar: recusado (pela regra de acesso ou pelo gatilho); confere-se o efeito
do $$ begin update public.aprs set title = 'Mudou' where id = pg_temp.id('apr'); exception when others then null; end $$;
do $$ begin delete from public.units where organization_id = pg_temp.id('orgA'); exception when others then null; end $$;
select pg_temp.admin();
select pg_temp.ok((select title from public.aprs where id = pg_temp.id('apr')) = 'APR Demo'
  and (select count(*) from public.units where organization_id = pg_temp.id('orgA')) = 1, 'Auditor não altera nem apaga');
select pg_temp.como(pg_temp.id('uAud'));
select pg_temp.falha($$insert into storage.objects (bucket_id, name) values ('evidencias', pg_temp.id('orgA') || '/eventos/x/aud.jpg')$$, 'Auditor não envia foto');
select pg_temp.falha($$insert into public.invitations (organization_id, email, role) values (pg_temp.id('orgA'), 'x@demo.local', 'trabalhador')$$,
  'Auditor não convida ninguém');

/* ---------- Administradores só gravam com MFA ---------- */
select pg_temp.sem_mfa(pg_temp.id('uProf'));
select pg_temp.ok((select count(*) from public.aprs) = 1, 'Profissional EHS sem MFA ainda lê');
select pg_temp.falha($$insert into public.units (organization_id, name) values (pg_temp.id('orgA'), 'Sem MFA')$$, 'Profissional EHS sem MFA não grava', 'duas etapas');
select pg_temp.falha($$insert into storage.objects (bucket_id, name) values ('evidencias', pg_temp.id('orgA') || '/eventos/x/semmfa.jpg')$$, 'Profissional EHS sem MFA não envia foto');
select pg_temp.falha($$insert into public.invitations (organization_id, email, role) values (pg_temp.id('orgA'), 'y@demo.local', 'gestor')$$,
  'Profissional EHS sem MFA não convida', 'duas etapas');
select pg_temp.como(pg_temp.id('uProf'));
insert into public.units (organization_id, name) values (pg_temp.id('orgA'), 'Com MFA');
insert into storage.objects (bucket_id, name) values ('evidencias', pg_temp.id('orgA') || '/eventos/x/commfa.jpg');
select pg_temp.ok((select count(*) from public.units where name = 'Com MFA') = 1, 'Profissional EHS com MFA grava e envia foto');

select pg_temp.sem_mfa(pg_temp.id('uDono'));
select pg_temp.falha($$update public.organizations set name = 'Outro nome' where id = pg_temp.id('orgA')$$, 'proprietário sem MFA não muda a empresa', 'duas etapas');
select pg_temp.como(pg_temp.id('uDono'));
update public.organizations set name = 'Empresa Demo A Ltda' where id = pg_temp.id('orgA');
select pg_temp.ok((select name from public.organizations where id = pg_temp.id('orgA')) = 'Empresa Demo A Ltda', 'proprietário com MFA muda a empresa');

/* ---------- Os demais perfis não mudam ---------- */
select pg_temp.sem_mfa(pg_temp.id('uGest'));
insert into public.units (organization_id, name) values (pg_temp.id('orgA'), 'Do gestor');
select pg_temp.sem_mfa(pg_temp.id('uTrab'));
insert into public.events (organization_id, kind, description, reported_by) values (pg_temp.id('orgA'), 'quase_acidente', 'Relato do trabalhador', pg_temp.id('uTrab'));
select pg_temp.admin();
select pg_temp.ok((select count(*) from public.units where name = 'Do gestor') = 1
  and (select count(*) from public.events where description = 'Relato do trabalhador') = 1,
  'gestor e trabalhador continuam gravando sem MFA');

/* ---------- Equipe EHS One ---------- */
select pg_temp.sem_mfa(pg_temp.id('uPlat'));
select pg_temp.falha($$select public.admin_set_status(pg_temp.id('orgA'), 'suspenso', null, 'teste')$$, 'equipe EHS One sem MFA não muda a situação', 'duas etapas');
select pg_temp.falha($$select public.admin_set_module(pg_temp.id('orgA'), 'epi', false)$$, 'equipe EHS One sem MFA não muda módulos', 'duas etapas');
select pg_temp.como(pg_temp.id('uPlat'));
select public.admin_set_status(pg_temp.id('orgA'), 'piloto', current_date + 30, 'Piloto Demo');
select pg_temp.admin();
select pg_temp.ok((select status from public.organizations where id = pg_temp.id('orgA')) = 'piloto', 'equipe EHS One com MFA muda a situação');

/* ---------- Convite aceito no primeiro acesso, antes do MFA ---------- */
select pg_temp.como(pg_temp.id('uDono'));
insert into public.invitations (organization_id, email, role, worker_id) values (pg_temp.id('orgA'), 'uNovo@demo.local', 'admin_ehs', pg_temp.id('wNovo'));
select pg_temp.sem_mfa(pg_temp.id('uNovo'));
select pg_temp.ok(public.accept_invitations() = 1, 'novo Profissional EHS aceita o convite sem ter MFA ainda');
select pg_temp.admin();
select pg_temp.ok((select role::text from public.memberships where user_id = pg_temp.id('uNovo')) = 'admin_ehs'
  and (select user_id from public.workers where id = pg_temp.id('wNovo')) = pg_temp.id('uNovo'),
  'convite liga o login à empresa e à ficha');
select pg_temp.sem_mfa(pg_temp.id('uNovo'));
select pg_temp.falha($$insert into public.units (organization_id, name) values (pg_temp.id('orgA'), 'Novo sem MFA')$$, 'depois do aceite, sem MFA não grava', 'duas etapas');

select pg_temp.admin();
select '0052: todos os testes passaram' as resultado;
rollback;
