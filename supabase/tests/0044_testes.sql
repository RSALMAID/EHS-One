-- EHS One · testes do 0044 (foto de evidência do bloqueio)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Banco de teste: stub + 0001…0044.
-- Resultado esperado: a última linha mostra "0044: todos os testes passaram".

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

insert into ids values
  ('u_autor', gen_random_uuid()), ('u_outro', gen_random_uuid()), ('u_gestor', gen_random_uuid()), ('u_assina', gen_random_uuid()),
  ('u_fora', gen_random_uuid()),
  ('orgA', gen_random_uuid()), ('orgB', gen_random_uuid()), ('apr', gen_random_uuid()), ('wS', gen_random_uuid()), ('sS', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@teste.local' from ids where k like 'u\_%';
insert into public.organizations (id, name) values (pg_temp.id('orgA'), 'Empresa A'), (pg_temp.id('orgB'), 'Empresa B');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('u_autor'), 'trabalhador'), (pg_temp.id('orgA'), pg_temp.id('u_outro'), 'trabalhador'),
  (pg_temp.id('orgA'), pg_temp.id('u_gestor'), 'gestor'), (pg_temp.id('orgA'), pg_temp.id('u_assina'), 'trabalhador'),
  (pg_temp.id('orgB'), pg_temp.id('u_fora'), 'gestor');
insert into public.workers (id, organization_id, full_name, user_id) values
  (pg_temp.id('wS'), pg_temp.id('orgA'), 'Quem assina', pg_temp.id('u_assina'));
insert into storage.buckets (id, name) values ('evidencias', 'evidencias') on conflict do nothing;

select pg_temp.como(pg_temp.id('u_autor'));
insert into public.aprs (id, organization_id, title, created_by) values (pg_temp.id('apr'), pg_temp.id('orgA'), 'Bloqueio', pg_temp.id('u_autor'));
select pg_temp.admin();
insert into public.task_signatures (id, organization_id, apr_id, worker_id, role) values
  (pg_temp.id('sS'), pg_temp.id('orgA'), pg_temp.id('apr'), pg_temp.id('wS'), 'executante');

-- gravação
select pg_temp.como(pg_temp.id('u_autor'));
insert into storage.objects (bucket_id, name) values ('evidencias', pg_temp.id('orgA') || '/apr/' || pg_temp.id('apr') || '/bloqueio-1.jpg');
select pg_temp.ok(true, 'autor sobe foto na pasta da própria APR em rascunho');
select pg_temp.como(pg_temp.id('u_outro'));
select pg_temp.falha(format($c$insert into storage.objects (bucket_id, name) values ('evidencias', '%s/apr/%s/bloqueio-2.jpg')$c$, pg_temp.id('orgA'), pg_temp.id('apr')),
  'outro membro não sobe foto na APR dos outros');
select pg_temp.como(pg_temp.id('u_gestor'));
insert into storage.objects (bucket_id, name) values ('evidencias', pg_temp.id('orgA') || '/apr/' || pg_temp.id('apr') || '/bloqueio-3.jpg');
select pg_temp.ok(true, 'gestor sobe foto');
select pg_temp.como(pg_temp.id('u_fora'));
select pg_temp.falha(format($c$insert into storage.objects (bucket_id, name) values ('evidencias', '%s/apr/%s/bloqueio-4.jpg')$c$, pg_temp.id('orgA'), pg_temp.id('apr')),
  'outra empresa não sobe foto');
select pg_temp.como(pg_temp.id('u_outro'));
select pg_temp.falha(format($c$insert into storage.objects (bucket_id, name) values ('evidencias', '%s/apr/nao-e-uuid/x.jpg')$c$, pg_temp.id('orgA')),
  'pasta de APR com identificador inválido é recusada');
insert into storage.objects (bucket_id, name) values ('evidencias', pg_temp.id('orgA') || '/outra-pasta/x.jpg');
select pg_temp.ok(true, 'outras pastas continuam livres para membros');

-- leitura
select pg_temp.como(pg_temp.id('u_autor'));
select pg_temp.ok((select count(*) from storage.objects where name like '%/apr/%') = 2, 'autor lê as fotos da APR');
select pg_temp.como(pg_temp.id('u_gestor'));
select pg_temp.ok((select count(*) from storage.objects where name like '%/apr/%') = 2, 'gestor lê as fotos');
select pg_temp.como(pg_temp.id('u_assina'));
select pg_temp.ok((select count(*) from storage.objects where name like '%/apr/%') = 2, 'quem assina a APR lê as fotos');
select pg_temp.como(pg_temp.id('u_outro'));
select pg_temp.ok((select count(*) from storage.objects where name like '%/apr/%') = 0, 'outro trabalhador não lê as fotos');
select pg_temp.como(pg_temp.id('u_fora'));
select pg_temp.ok((select count(*) from storage.objects where name like '%/apr/%') = 0, 'outra empresa não lê as fotos');

select pg_temp.admin();
select '0044: todos os testes passaram' as resultado;
rollback;
