-- EHS One · testes do 0036 (relato original x validação)
-- Desde a 0050 (V1) as inspeções/checklists e as contratadas saíram do sistema; os testes delas saíram daqui.
--
-- Roda tudo dentro de uma transação e desfaz no fim (ROLLBACK): não deixa dados no banco.
-- Feito para o banco de teste (00_stub_supabase.sql + migrações 0001…0036). Também pode rodar
-- no SQL Editor do Supabase, porque termina em ROLLBACK, mas o lugar certo é o banco de teste.
-- Resultado esperado: a última linha mostra "0036: todos os testes passaram".

begin;

-- Ferramentas de teste (temporárias)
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
-- O comando precisa dar erro (e o erro precisa conter o trecho, se informado).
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

-- Dados: empresas A e B.
create temp table ids (k text primary key, v uuid);
grant select, insert on ids to authenticated;
create function pg_temp.id(k text) returns uuid language sql as $$ select v from ids where ids.k = $1 $$;
grant execute on function pg_temp.id(text) to authenticated;

insert into ids values
  ('u_gestorA', gen_random_uuid()), ('u_trabA', gen_random_uuid()), ('u_gestorB', gen_random_uuid()),
  ('orgA', gen_random_uuid()), ('orgB', gen_random_uuid());

insert into auth.users (id, email) select v, k || '@teste.local' from ids where k like 'u\_%';
insert into public.organizations (id, name) values (pg_temp.id('orgA'), 'Empresa A'), (pg_temp.id('orgB'), 'Empresa B');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('u_gestorA'), 'gestor'),
  (pg_temp.id('orgA'), pg_temp.id('u_trabA'), 'trabalhador'),
  (pg_temp.id('orgB'), pg_temp.id('u_gestorB'), 'gestor');

/* ---------- Relato original x validação ---------- */
select pg_temp.como(pg_temp.id('u_trabA'));
insert into public.events (organization_id, kind, status, occurred_at, description, reported_by, risk_type)
values (pg_temp.id('orgA'), 'quase_acidente', 'relatado', now(), 'Peça caiu perto de mim', pg_temp.id('u_trabA'), 'acidente');
insert into public.events (organization_id, kind, status, occurred_at, description, reported_by)
values (pg_temp.id('orgA'), 'desvio_seguranca', 'relatado', now(), 'Sem guarda-corpo', pg_temp.id('u_trabA'));

select pg_temp.como(pg_temp.id('u_gestorA'));
select pg_temp.falha($c$update public.events set kind = 'incidente' where description = 'Peça caiu perto de mim'$c$,
  'mudar o tipo sem motivo é recusado', 'motivo');
update public.events set kind = 'incidente', validation_reason = 'Houve dano material, não foi só quase acidente',
  description = 'Texto reescrito pela equipe', severity = 3
 where reported_description = 'Peça caiu perto de mim';
select pg_temp.ok((select reported_kind = 'quase_acidente' and reported_description = 'Peça caiu perto de mim'
                   and validated_kind = 'incidente' and validated_by = pg_temp.id('u_gestorA') and validated_at is not null
                   and validated_severity = 3
                   from public.events where reported_description = 'Peça caiu perto de mim'),
  'relato original preservado; validação com autor, data e motivo');
update public.events set reported_description = 'apagado', reported_kind = 'incidente', origin = 'recusa'
 where reported_description = 'Peça caiu perto de mim';
select pg_temp.ok((select count(*) from public.events where reported_description = 'Peça caiu perto de mim' and origin = 'campo') = 1,
  'ninguém reescreve o relato original nem a origem');
update public.events set severity = 2 where description = 'Sem guarda-corpo';
select pg_temp.ok((select validated_by = pg_temp.id('u_gestorA') and validation_reason is null
                   from public.events where description = 'Sem guarda-corpo'),
  'mudar só a gravidade (mesmo tipo) não exige motivo e registra validação');

/* ---------- Isolamento ---------- */
select pg_temp.como(pg_temp.id('u_gestorB'));
select pg_temp.ok((select count(*) from public.events) = 0, 'empresa B não vê os relatos da empresa A');

select pg_temp.admin();
select '0036: todos os testes passaram' as resultado;
rollback;
