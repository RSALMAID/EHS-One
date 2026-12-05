-- EHS One · testes do 0041 (bloco geral da APR)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Banco de teste: stub + 0001…0041.
-- Resultado esperado: a última linha mostra "0041: todos os testes passaram".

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
  ('u_adm', gen_random_uuid()), ('u_trab', gen_random_uuid()), ('orgA', gen_random_uuid()),
  ('apr', gen_random_uuid()), ('e1', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@teste.local' from ids where k like 'u\_%';
insert into public.organizations (id, name) values (pg_temp.id('orgA'), 'Empresa A');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('u_adm'), 'admin_ehs'),
  (pg_temp.id('orgA'), pg_temp.id('u_trab'), 'trabalhador');


select pg_temp.como(pg_temp.id('u_trab'));
insert into public.aprs (id, organization_id, title, location, created_by)
values (pg_temp.id('apr'), pg_temp.id('orgA'), 'Troca de telhas', 'Galpão 2', pg_temp.id('u_trab'));
update public.aprs set blocos = '{"geral":{"posto_emergencia":"Portaria 1"}}' where id = pg_temp.id('apr');
select pg_temp.ok((select blocos #>> '{geral,posto_emergencia}' from public.aprs where id = pg_temp.id('apr')) = 'Portaria 1', 'bloco geral é aceito');
select pg_temp.falha(format($c$update public.aprs set blocos = '{"qualquer":1}' where id = '%s'$c$, pg_temp.id('apr')),
  'chave desconhecida continua recusada', 'check');

select '0041: todos os testes passaram' as resultado;
rollback;
