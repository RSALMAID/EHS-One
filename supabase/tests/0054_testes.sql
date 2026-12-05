-- EHS One · testes do 0054 (histórico completo e LGPD)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Só dados fictícios.
-- Resultado esperado: a última linha mostra "0054: todos os testes passaram".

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

-- Dados fictícios: Empresa Demo A (um perfil de cada) e Empresa Demo B.
insert into ids values
  ('uDono', gen_random_uuid()), ('uProf', gen_random_uuid()), ('uGest', gen_random_uuid()), ('uTrab', gen_random_uuid()),
  ('uAud', gen_random_uuid()), ('uProfB', gen_random_uuid()), ('uNovo', gen_random_uuid()),
  ('orgA', gen_random_uuid()), ('orgB', gen_random_uuid()), ('wTrab', gen_random_uuid()), ('ev', gen_random_uuid()),
  ('apr', gen_random_uuid()), ('tok', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@demo.local' from ids where k like 'u%';
insert into public.organizations (id, name, plan, status) values
  (pg_temp.id('orgA'), 'Empresa Demo A', 'profissional', 'ativo'), (pg_temp.id('orgB'), 'Empresa Demo B', 'profissional', 'ativo');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('uDono'), 'proprietario'), (pg_temp.id('orgA'), pg_temp.id('uProf'), 'admin_ehs'),
  (pg_temp.id('orgA'), pg_temp.id('uGest'), 'gestor'), (pg_temp.id('orgA'), pg_temp.id('uTrab'), 'trabalhador'),
  (pg_temp.id('orgA'), pg_temp.id('uAud'), 'auditor'), (pg_temp.id('orgB'), pg_temp.id('uProfB'), 'admin_ehs');
insert into public.workers (id, organization_id, full_name, cpf, email, user_id) values
  (pg_temp.id('wTrab'), pg_temp.id('orgA'), 'Pessoa Demo Silva', '123.456.789-01', 'pessoa@demo.local', pg_temp.id('uTrab'));
insert into public.aprs (id, organization_id, title, created_by) values (pg_temp.id('apr'), pg_temp.id('orgA'), 'APR Demo', pg_temp.id('uProf'));
insert into public.apr_public_links (apr_id, organization_id, token, enabled, created_by)
  values (pg_temp.id('apr'), pg_temp.id('orgA'), pg_temp.id('tok'), true, pg_temp.id('uProf'));

/* ---------- Histórico completo ---------- */
select pg_temp.ok((select count(*) from public.audit_log where table_name = 'memberships' and organization_id = pg_temp.id('orgA')) = 5,
  'equipe (memberships) entra no histórico');
select pg_temp.ok((select count(*) from public.audit_log where table_name = 'organizations' and record_id = pg_temp.id('orgA')) = 1,
  'dados da empresa entram no histórico');
select pg_temp.ok((select count(*) from public.audit_log where table_name = 'apr_public_links' and record_id = pg_temp.id('apr')) = 1,
  'link público da APR entra no histórico');
select pg_temp.ok((select new_data->>'cpf' from public.audit_log where table_name = 'workers' and record_id = pg_temp.id('wTrab')) = '***.***.***-01',
  'CPF fica mascarado no histórico');
select pg_temp.como(pg_temp.id('uProf'));
insert into public.invitations (organization_id, email, role, worker_id) values (pg_temp.id('orgA'), 'novo@demo.local', 'gestor', null);
select pg_temp.ok((select count(*) from public.audit_log where table_name = 'invitations') = 1, 'convite entra no histórico, com quem fez');
select pg_temp.ok((select changed_by from public.audit_log where table_name = 'invitations') = pg_temp.id('uProf'), 'histórico guarda quem fez');
select pg_temp.falha($$delete from public.audit_log$$, 'ninguém apaga o histórico', 'permission denied');
select pg_temp.falha($$update public.audit_log set justification = 'x'$$, 'ninguém altera o histórico', 'permission denied');
select pg_temp.como(pg_temp.id('uAud'));
select pg_temp.ok((select count(*) from public.audit_log) > 0, 'Auditor lê o histórico');
select pg_temp.ok((select count(*) from public.org_people(pg_temp.id('orgA'))) = 5, 'Auditor vê os nomes das pessoas no histórico');
select pg_temp.como(pg_temp.id('uGest'));
select pg_temp.ok((select count(*) from public.audit_log) = 0, 'gestor não lê o histórico');
select pg_temp.como(pg_temp.id('uProfB'));
select pg_temp.ok((select count(*) from public.audit_log where organization_id = pg_temp.id('orgA')) = 0, 'Demo B não lê o histórico da Demo A');

/* ---------- Registro de acessos ---------- */
select pg_temp.como(pg_temp.id('uTrab'));
select public.registrar_acesso(null, 'login');
select pg_temp.como(pg_temp.id('uProf'));
select public.registrar_acesso(pg_temp.id('orgA'), 'exportacao', '{"o": "Painel"}');
select public.registrar_acesso(pg_temp.id('orgA'), 'foto', '{"tabela": "events"}');
select public.registrar_acesso(pg_temp.id('orgB'), 'exportacao', '{}');
select pg_temp.admin();
select set_config('teste.tok', pg_temp.id('tok')::text, true);
set local role anon;
select public.registrar_consulta_publica(current_setting('teste.tok')::uuid);
select public.registrar_consulta_publica(gen_random_uuid());
select pg_temp.admin();
select pg_temp.ok((select count(*) from public.access_log where organization_id = pg_temp.id('orgA')) = 4, 'login, exportação, foto e QR registrados');
select pg_temp.ok((select count(*) from public.access_log where organization_id = pg_temp.id('orgB')) = 0, 'não registra em empresa de que não faz parte');
select pg_temp.ok((select user_id from public.access_log where kind = 'login') = pg_temp.id('uTrab'), 'login com a pessoa certa');
select pg_temp.como(pg_temp.id('uAud'));
select pg_temp.ok((select count(*) from public.access_log) = 4, 'Auditor vê os acessos');
select pg_temp.como(pg_temp.id('uGest'));
select pg_temp.ok((select count(*) from public.access_log) = 0, 'gestor não vê os acessos');
select pg_temp.falha($$insert into public.access_log (organization_id, kind) values (pg_temp.id('orgA'), 'login')$$, 'ninguém grava acesso direto', 'permission denied');

/* ---------- CPF restrito ---------- */
select pg_temp.falha($$select cpf from public.workers$$, 'gestor não lê a coluna CPF', 'permission denied');
select pg_temp.ok((select count(*) from public.workers where full_name like 'Pessoa%') = 1, 'gestor continua vendo o cadastro sem o CPF');
select pg_temp.ok(public.worker_cpf(pg_temp.id('wTrab')) = '***.***.***-01', 'gestor vê o CPF mascarado');
select pg_temp.como(pg_temp.id('uProf'));
select pg_temp.ok(public.worker_cpf(pg_temp.id('wTrab')) = '123.456.789-01', 'Profissional EHS vê o CPF');
select pg_temp.como(pg_temp.id('uTrab'));
select pg_temp.ok(public.worker_cpf(pg_temp.id('wTrab')) = '123.456.789-01', 'o próprio trabalhador vê o CPF dele');
select pg_temp.como(pg_temp.id('uProfB'));
select pg_temp.ok(public.worker_cpf(pg_temp.id('wTrab')) is null, 'Demo B não vê o CPF');

/* ---------- Anonimizar ex-trabalhador ---------- */
select pg_temp.como(pg_temp.id('uProf'));
select pg_temp.falha($$select public.anonimizar_trabalhador(pg_temp.id('wTrab'), 'Saiu da empresa')$$, 'só anonimiza desligado', 'Desligue');
update public.workers set active = false where id = pg_temp.id('wTrab');
select pg_temp.como(pg_temp.id('uGest'));
select pg_temp.falha($$select public.anonimizar_trabalhador(pg_temp.id('wTrab'), 'Saiu')$$, 'gestor não anonimiza', 'Proprietário');
select pg_temp.como(pg_temp.id('uProf'));
select pg_temp.falha($$select public.anonimizar_trabalhador(pg_temp.id('wTrab'), ' ')$$, 'anonimizar exige motivo', 'motivo');
select pg_temp.ok(public.anonimizar_trabalhador(pg_temp.id('wTrab'), 'Pedido do titular') = 'Ex-colaborador 0001', 'anonimizado como Ex-colaborador 0001');
select pg_temp.admin();
select pg_temp.ok((select cpf is null and email is null and user_id is null and anonymized_at is not null from public.workers where id = pg_temp.id('wTrab')),
  'CPF, e-mail e login apagados da ficha');
select pg_temp.ok(not exists (select 1 from public.memberships where user_id = pg_temp.id('uTrab')), 'ex-trabalhador perde o acesso');
select pg_temp.ok(not exists (select 1 from public.audit_log where table_name = 'workers' and record_id = pg_temp.id('wTrab')
  and (coalesce(old_data::text, '') || coalesce(new_data::text, '')) like '%Pessoa Demo%'), 'nome some também do histórico');
select pg_temp.ok((select justification from public.audit_log where table_name = 'workers' and operation = 'UPDATE' order by id desc limit 1) like 'Anonimização%',
  'histórico registra o motivo');

/* ---------- Restaurar excluído ---------- */
select pg_temp.como(pg_temp.id('uProf'));
insert into public.events (id, organization_id, kind, description, reported_by)
  values (pg_temp.id('ev'), pg_temp.id('orgA'), 'desvio_seguranca', 'Desvio Demo', pg_temp.id('uProf'));
insert into public.event_files (organization_id, event_id, file_path, file_name, created_by)
  values (pg_temp.id('orgA'), pg_temp.id('ev'), pg_temp.id('orgA') || '/eventos/' || pg_temp.id('ev') || '/f.jpg', 'f.jpg', pg_temp.id('uProf'));
delete from public.events where id = pg_temp.id('ev');
select pg_temp.admin();
select pg_temp.ok(not exists (select 1 from public.events where id = pg_temp.id('ev')), 'evento excluído');
create temp table aud as select id from public.audit_log where table_name = 'events' and record_id = pg_temp.id('ev') and operation = 'DELETE';
grant select on aud to authenticated;
select pg_temp.como(pg_temp.id('uGest'));
select pg_temp.falha($$select public.restaurar_registro((select id from aud))$$, 'gestor não restaura', 'Proprietário');
select pg_temp.sem_mfa(pg_temp.id('uProf'));
select pg_temp.falha($$select public.restaurar_registro((select id from aud))$$, 'restaurar exige verificação em duas etapas', 'duas etapas');
select pg_temp.como(pg_temp.id('uProf'));
select pg_temp.ok(public.restaurar_registro((select id from aud)) = 2, 'restaurado o evento e a foto excluída junto');
select pg_temp.ok((select count(*) from public.event_files where event_id = pg_temp.id('ev')) = 1, 'foto do evento voltou');
select pg_temp.ok(public.restaurar_registro((select id from aud)) = 0, 'restaurar de novo não duplica');
select pg_temp.falha($$select public.restaurar_registro((select max(id) from public.audit_log where operation = 'INSERT'))$$,
  'só restaura exclusão', 'excluído');
select pg_temp.como(pg_temp.id('uProfB'));
select pg_temp.falha($$select public.restaurar_registro((select id from aud))$$, 'Demo B não restaura na Demo A', 'Proprietário');

select pg_temp.admin();
select '0054: todos os testes passaram' as resultado;
rollback;
