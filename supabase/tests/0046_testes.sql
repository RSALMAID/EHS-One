-- EHS One · testes do 0046 (PT: nova versão com assinaturas refeitas)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Banco de teste: stub + 0001…0046.
-- Resultado esperado: a última linha mostra "0045: todos os testes passaram".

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
  ('u_gestor', gen_random_uuid()), ('u_exec', gen_random_uuid()), ('u_outro', gen_random_uuid()),
  ('orgA', gen_random_uuid()), ('pt', gen_random_uuid()), ('wG', gen_random_uuid()), ('wX', gen_random_uuid()),
  ('sG', gen_random_uuid()), ('sX', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@teste.local' from ids where k like 'u\_%';
insert into public.organizations (id, name) values (pg_temp.id('orgA'), 'Empresa A');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('u_gestor'), 'gestor'), (pg_temp.id('orgA'), pg_temp.id('u_exec'), 'trabalhador'),
  (pg_temp.id('orgA'), pg_temp.id('u_outro'), 'trabalhador');
insert into public.workers (id, organization_id, full_name, user_id) values
  (pg_temp.id('wG'), pg_temp.id('orgA'), 'Gestor', pg_temp.id('u_gestor')),
  (pg_temp.id('wX'), pg_temp.id('orgA'), 'Executante', pg_temp.id('u_exec'));

select pg_temp.como(pg_temp.id('u_gestor'));
insert into public.work_permits (id, organization_id, kind, description, valid_from, valid_until, requested_by, version, previous_id)
values (pg_temp.id('pt'), pg_temp.id('orgA'), 'altura', 'Troca de telhas', now(), now() + interval '8 hours', pg_temp.id('u_gestor'), 7, pg_temp.id('pt'));
select pg_temp.ok((select version from public.work_permits where id = pg_temp.id('pt')) = 1
  and (select previous_id from public.work_permits where id = pg_temp.id('pt')) is null, 'PT nova nasce na versão 1, sem anterior (mesmo se a tela mandar outra coisa)');
insert into public.permit_checks (organization_id, permit_id, position, question, answer) values
  (pg_temp.id('orgA'), pg_temp.id('pt'), 1, 'Linha de vida instalada?', 'sim'),
  (pg_temp.id('orgA'), pg_temp.id('pt'), 2, 'Área isolada?', 'sim');
insert into public.task_signatures (id, organization_id, permit_id, worker_id, role) values
  (pg_temp.id('sG'), pg_temp.id('orgA'), pg_temp.id('pt'), pg_temp.id('wG'), 'responsavel'),
  (pg_temp.id('sX'), pg_temp.id('orgA'), pg_temp.id('pt'), pg_temp.id('wX'), 'executante');
select public.sign_task(pg_temp.id('sG'), 'teste');
select pg_temp.como(pg_temp.id('u_exec'));
select public.sign_task(pg_temp.id('sX'), 'teste');

select pg_temp.como(pg_temp.id('u_gestor'));
select pg_temp.falha(format($c$select public.new_permit_version('%s', 'x', now(), now() + interval '1 hour')$c$, pg_temp.id('pt')),
  'PT solicitada não ganha nova versão', 'solicitada ainda pode ser ajustada');
-- desde a 0049 a PT só muda de situação pelas funções do sistema; aqui o teste faz o papel delas
select set_config('ehs.pt_rpc', '1', true);
update public.work_permits set status = 'liberada', issued_by = pg_temp.id('u_gestor'), issued_at = now() where id = pg_temp.id('pt');
select set_config('ehs.pt_rpc', '', true);
select pg_temp.falha(format($c$update public.work_permits set version = 5 where id = '%s'$c$, pg_temp.id('pt')),
  'versão não muda pela tela', 'Criar nova versão');
select pg_temp.como(pg_temp.id('u_outro'));
select pg_temp.falha(format($c$select public.new_permit_version('%s', 'x', now(), now() + interval '1 hour')$c$, pg_temp.id('pt')),
  'quem não é da equipe nem pediu a PT não cria versão', 'Sem permissão');
select pg_temp.como(pg_temp.id('u_gestor'));
select pg_temp.falha(format($c$select public.new_permit_version('%s', '  ', now(), now() + interval '1 hour')$c$, pg_temp.id('pt')),
  'sem motivo não cria versão', 'motivo');
select pg_temp.falha(format($c$select public.new_permit_version('%s', 'Turno 2', now(), now() - interval '1 hour')$c$, pg_temp.id('pt')),
  'fim antes do início não cria versão', 'fim depois');
insert into ids select 'pt2', public.new_permit_version(pg_temp.id('pt'), 'Turno 2', now() + interval '8 hours', now() + interval '16 hours');

select pg_temp.admin();
select pg_temp.ok((select version from public.work_permits where id = pg_temp.id('pt2')) = 2
  and (select previous_id from public.work_permits where id = pg_temp.id('pt2')) = pg_temp.id('pt')
  and (select status::text from public.work_permits where id = pg_temp.id('pt2')) = 'solicitada'
  and (select number from public.work_permits where id = pg_temp.id('pt2')) <> (select number from public.work_permits where id = pg_temp.id('pt')),
  'nova versão: PT nova, versão 2, ligada à anterior, solicitada, número próprio');
select pg_temp.ok((select count(*) from public.permit_checks where permit_id = pg_temp.id('pt2')) = 2
  and (select count(*) from public.permit_checks where permit_id = pg_temp.id('pt2') and answer is not null) = 0,
  'checklist copiado sem respostas');
select pg_temp.ok((select count(*) from public.task_signatures where permit_id = pg_temp.id('pt2')) = 2
  and (select count(*) from public.task_signatures where permit_id = pg_temp.id('pt2') and signed_at is not null) = 0,
  'mesma equipe, sem assinaturas');
select pg_temp.ok((select count(*) from public.task_signatures where permit_id = pg_temp.id('pt') and signed_at is not null) = 2
  and (select count(*) from public.permit_checks where permit_id = pg_temp.id('pt') and answer = 'sim') = 2,
  'versão anterior guarda as assinaturas e as respostas');
select pg_temp.ok((select status::text from public.work_permits where id = pg_temp.id('pt')) = 'encerrada'
  and (select closing_notes from public.work_permits where id = pg_temp.id('pt')) like 'Substituída pela versão 2%',
  'versão anterior liberada é encerrada como substituída');
select pg_temp.como(pg_temp.id('u_gestor'));
select pg_temp.falha(format($c$select public.new_permit_version('%s', 'x', now(), now() + interval '1 hour')$c$, pg_temp.id('pt')),
  'versão antiga não ganha uma segunda versão', 'versão mais nova');
-- equipe assina e libera a versão 2; quem pediu a versão 2 cria a 3
select pg_temp.como(pg_temp.id('u_exec'));
select public.sign_task((select id from public.task_signatures where permit_id = pg_temp.id('pt2') and worker_id = pg_temp.id('wX')), 'teste');
select pg_temp.como(pg_temp.id('u_gestor'));
select set_config('ehs.pt_rpc', '1', true);
update public.work_permits set status = 'encerrada', closed_at = now() where id = pg_temp.id('pt2');
select set_config('ehs.pt_rpc', '', true);
insert into ids select 'pt3', public.new_permit_version(pg_temp.id('pt2'), 'Turno 3', now(), now() + interval '4 hours');
select pg_temp.admin();
select pg_temp.ok((select version from public.work_permits where id = pg_temp.id('pt3')) = 3
  and (select status::text from public.work_permits where id = pg_temp.id('pt2')) = 'encerrada', 'versão 3 a partir de PT encerrada');

select '0046: todos os testes passaram' as resultado;
rollback;
