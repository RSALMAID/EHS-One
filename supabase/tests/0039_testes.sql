-- EHS One · testes do 0039 (logo da empresa)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Banco de teste: stub + 0001…0039.
-- Resultado esperado: a última linha mostra "0039: todos os testes passaram".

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
  ('u_adm', gen_random_uuid()), ('u_gestor', gen_random_uuid()), ('u_trab', gen_random_uuid()),
  ('u_admB', gen_random_uuid()), ('orgA', gen_random_uuid()), ('orgB', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@teste.local' from ids where k like 'u\_%';
insert into public.organizations (id, name) values (pg_temp.id('orgA'), 'Empresa A'), (pg_temp.id('orgB'), 'Empresa B');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('u_adm'), 'admin_ehs'),
  (pg_temp.id('orgA'), pg_temp.id('u_gestor'), 'gestor'),
  (pg_temp.id('orgA'), pg_temp.id('u_trab'), 'trabalhador'),
  (pg_temp.id('orgB'), pg_temp.id('u_admB'), 'admin_ehs');

select pg_temp.ok(exists (select 1 from storage.buckets where id = 'logos' and public = false), 'bucket logos é privado');

-- Envio
select pg_temp.como(pg_temp.id('u_adm'));
insert into storage.objects (bucket_id, name) values ('logos', pg_temp.id('orgA')::text || '/logo-1.png');
select pg_temp.ok(true, 'administrador envia a logo na pasta da própria empresa');
select pg_temp.falha(format($c$insert into storage.objects (bucket_id, name) values ('logos', '%s/logo-x.png')$c$, pg_temp.id('orgB')),
  'administrador não envia na pasta de outra empresa');
select pg_temp.como(pg_temp.id('u_gestor'));
select pg_temp.falha(format($c$insert into storage.objects (bucket_id, name) values ('logos', '%s/logo-2.png')$c$, pg_temp.id('orgA')),
  'gestor não envia logo');

-- Leitura
select pg_temp.como(pg_temp.id('u_trab'));
select pg_temp.ok((select count(*) from storage.objects where bucket_id = 'logos') = 1, 'trabalhador da empresa vê a logo');
select pg_temp.como(pg_temp.id('u_admB'));
select pg_temp.ok((select count(*) from storage.objects where bucket_id = 'logos') = 0, 'outra empresa não vê a logo');

-- Gravar o caminho
select pg_temp.como(pg_temp.id('u_adm'));
select public.set_org_logo(pg_temp.id('orgA'), pg_temp.id('orgA')::text || '/logo-1.png');
select pg_temp.admin();
select pg_temp.ok((select logo_path from public.organizations where id = pg_temp.id('orgA')) = pg_temp.id('orgA')::text || '/logo-1.png',
  'caminho da logo gravado');
select pg_temp.como(pg_temp.id('u_adm'));
select pg_temp.falha(format($c$select public.set_org_logo('%s', '%s/logo-1.png')$c$, pg_temp.id('orgA'), pg_temp.id('orgB')),
  'caminho de outra empresa é recusado', 'própria empresa');
select pg_temp.como(pg_temp.id('u_gestor'));
select pg_temp.falha(format($c$select public.set_org_logo('%s', null)$c$, pg_temp.id('orgA')), 'gestor não troca a logo', 'Sem permissão');
select pg_temp.como(pg_temp.id('u_admB'));
select pg_temp.falha(format($c$select public.set_org_logo('%s', null)$c$, pg_temp.id('orgA')), 'administrador de outra empresa não troca', 'Sem permissão');

-- Remover
select pg_temp.como(pg_temp.id('u_adm'));
select public.set_org_logo(pg_temp.id('orgA'), null);
delete from storage.objects where bucket_id = 'logos';
select pg_temp.admin();
select pg_temp.ok((select logo_path from public.organizations where id = pg_temp.id('orgA')) is null
  and (select count(*) from storage.objects where bucket_id = 'logos') = 0, 'logo removida');

select '0039: todos os testes passaram' as resultado;
rollback;
