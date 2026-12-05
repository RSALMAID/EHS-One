-- EHS One · testes do 0050 (V1: módulos retirados)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Banco de teste: stub + 0001…0046 + 0050.
-- Resultado esperado: a última linha mostra "0050: todos os testes passaram".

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
  ('uA', gen_random_uuid()), ('uB', gen_random_uuid()), ('uLider', gen_random_uuid()), ('uTrab', gen_random_uuid()),
  ('orgA', gen_random_uuid()), ('orgB', gen_random_uuid()),
  ('wLider', gen_random_uuid()), ('wTrab', gen_random_uuid()), ('wB', gen_random_uuid()),
  ('evA', gen_random_uuid()), ('evB', gen_random_uuid()), ('acB', gen_random_uuid()), ('aprA', gen_random_uuid()),
  ('epiA', gen_random_uuid()), ('entA', gen_random_uuid()), ('ptA', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@demo.test' from ids where k like 'u%';
insert into public.organizations (id, name) values (pg_temp.id('orgA'), 'Empresa Demo A'), (pg_temp.id('orgB'), 'Empresa Demo B');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('uA'), 'admin_ehs'), (pg_temp.id('orgB'), pg_temp.id('uB'), 'admin_ehs'),
  (pg_temp.id('orgA'), pg_temp.id('uLider'), 'trabalhador'), (pg_temp.id('orgA'), pg_temp.id('uTrab'), 'trabalhador');
insert into public.workers (id, organization_id, full_name, user_id) values
  (pg_temp.id('wLider'), pg_temp.id('orgA'), 'Líder Fictício', pg_temp.id('uLider')),
  (pg_temp.id('wB'), pg_temp.id('orgB'), 'Pessoa B Fictícia', null);
insert into public.workers (id, organization_id, full_name, user_id, leader_id) values
  (pg_temp.id('wTrab'), pg_temp.id('orgA'), 'Trabalhador Fictício', pg_temp.id('uTrab'), pg_temp.id('wLider'));

-- Estrutura
select pg_temp.ok(to_regclass('public.trainings') is null and to_regclass('public.contractors') is null
  and to_regclass('public.work_fronts') is null, 'tabelas dos módulos retirados não existem (Checklists voltaram no 0053)');
select pg_temp.ok((select count(*) from pg_tables where schemaname = 'public') >= 41, 'as 41 tabelas da V1 ficaram (migrações depois da 0050 podem criar outras)');
select pg_temp.ok(not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity), 'todas as tabelas com RLS');
select pg_temp.ok((select count(*) from public.modules where code <> 'inspecoes') = 8, 'catálogo com os 8 módulos da V1 (mais Checklists, do 0053)');

-- Dados de cada empresa (feitos por quem é dela)
select pg_temp.como(pg_temp.id('uB'));
insert into public.events (id, organization_id, kind, occurred_at, description)
  values (pg_temp.id('evB'), pg_temp.id('orgB'), 'desvio_seguranca', now(), 'Desvio fictício B');
insert into public.actions (id, organization_id, origin, problem, action) values (pg_temp.id('acB'), pg_temp.id('orgB'), 'pgr', 'Problema B', 'Ação B');

select pg_temp.como(pg_temp.id('uA'));
insert into public.events (id, organization_id, kind, occurred_at, description)
  values (pg_temp.id('evA'), pg_temp.id('orgA'), 'quase_acidente', now(), 'Quase acidente fictício A');
select pg_temp.ok((select reported_description from public.events where id = pg_temp.id('evA')) = 'Quase acidente fictício A',
  'evento guarda o relato original');
select pg_temp.falha(format($c$update public.events set kind = 'incidente' where id = '%s'$c$, pg_temp.id('evA')),
  'mudar o tipo sem motivo é recusado', 'motivo');
update public.events set kind = 'incidente', validation_reason = 'Teste' where id = pg_temp.id('evA');
select pg_temp.ok((select reported_kind::text from public.events where id = pg_temp.id('evA')) = 'quase_acidente'
  and (select validated_kind::text from public.events where id = pg_temp.id('evA')) = 'incidente', 'validação não apaga o relato');
insert into public.aprs (id, organization_id, title) values (pg_temp.id('aprA'), pg_temp.id('orgA'), 'APR fictícia');
update public.aprs set location = 'Galpão 1' where id = pg_temp.id('aprA');
select pg_temp.ok((select location from public.aprs where id = pg_temp.id('aprA')) = 'Galpão 1', 'APR em rascunho continua editável');
insert into public.ppe_items (id, organization_id, name, stock) values (pg_temp.id('epiA'), pg_temp.id('orgA'), 'Luva fictícia', 10);
insert into public.ppe_deliveries (id, organization_id, ppe_item_id, worker_id, quantity, reason)
  values (pg_temp.id('entA'), pg_temp.id('orgA'), pg_temp.id('epiA'), pg_temp.id('wTrab'), 1, 'primeira');

-- Isolamento entre empresas
select pg_temp.ok((select count(*) from public.events where organization_id = pg_temp.id('orgB')) = 0, 'A não vê eventos de B');
select pg_temp.ok((select count(*) from public.actions where organization_id = pg_temp.id('orgB')) = 0, 'A não vê ações de B');
select pg_temp.ok((select count(*) from public.workers where organization_id = pg_temp.id('orgB')) = 0, 'A não vê trabalhadores de B');
select pg_temp.falha(format($c$insert into public.events (organization_id, kind, occurred_at, description) values ('%s', 'desvio_seguranca', now(), 'x')$c$, pg_temp.id('orgB')),
  'A não grava evento em B (tenant trocado no envio)');
update public.actions set action = 'invadido' where id = pg_temp.id('acB');
select pg_temp.admin();
select pg_temp.ok((select action from public.actions where id = pg_temp.id('acB')) = 'Ação B', 'A não altera ação de B pelo ID');
select pg_temp.como(pg_temp.id('uA'));
select pg_temp.ok(not public.can_read_evidence(pg_temp.id('orgB') || '/eventos/' || pg_temp.id('evB') || '/foto.jpg'), 'A não lê foto de B');
select pg_temp.ok(public.can_read_evidence(pg_temp.id('orgA') || '/eventos/' || pg_temp.id('evA') || '/foto.jpg'), 'A lê foto da própria empresa');
select pg_temp.ok(not public.can_read_evidence(pg_temp.id('orgA') || '/recusas/' || gen_random_uuid() || '/x.jpg')
  or public.is_staff(pg_temp.id('orgA')), 'caminho de recusa não abre nada novo');

-- Painel
select pg_temp.ok(jsonb_array_length(public.painel_indicadores(pg_temp.id('orgA'), extract(year from now())::int) -> 'meses') = 12,
  'painel da própria empresa responde, 12 meses');
select pg_temp.ok(not (public.painel_indicadores(pg_temp.id('orgA'), extract(year from now())::int) ? 'dds'), 'painel sem DDS e inspeções');
select pg_temp.falha(format($c$select public.painel_indicadores('%s', 2026)$c$, pg_temp.id('orgB')), 'A não abre o painel de B', 'Sem acesso');

-- Equipe do líder e assinatura de EPI
select pg_temp.como(pg_temp.id('uLider'));
select pg_temp.ok((select count(*) from public.my_team()) = 1
  and (select ppe_unconfirmed from public.my_team()) = 1, 'líder vê a equipe com 1 EPI sem confirmar');
select pg_temp.como(pg_temp.id('uTrab'));
select public.sign_record('epi', pg_temp.id('entA'), 'data:image/png;base64,AAAA');
select pg_temp.ok((select confirmed_at is not null from public.ppe_deliveries where id = pg_temp.id('entA')), 'trabalhador assina a entrega de EPI');
select pg_temp.falha(format($c$select public.sign_record('treinamento', '%s', 'data:image/png;base64,AAAA')$c$, gen_random_uuid()),
  'assinatura de treinamento não existe mais', 'inválido');

-- PT nova versão (0046) sem frente
select pg_temp.como(pg_temp.id('uA'));
insert into public.work_permits (id, organization_id, kind, description, valid_from, valid_until, requested_by)
  values (pg_temp.id('ptA'), pg_temp.id('orgA'), 'altura', 'Serviço fictício', now(), now() + interval '8 hours', pg_temp.id('uA'));
-- desde a 0049 a PT só muda de situação pelas funções do sistema; aqui o teste faz o papel delas
select set_config('ehs.pt_rpc', '1', true);
update public.work_permits set status = 'liberada', issued_by = pg_temp.id('uA'), issued_at = now() where id = pg_temp.id('ptA');
select set_config('ehs.pt_rpc', '', true);
select pg_temp.ok(public.new_permit_version(pg_temp.id('ptA'), 'Teste', now(), now() + interval '4 hours') is not null, 'PT ganha nova versão');

select pg_temp.admin();
select '0050: todos os testes passaram' as resultado;
rollback;
