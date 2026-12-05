-- EHS One · testes do 0049 (PT: liberar e encerrar só pelo servidor)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Banco de teste: stub + 0001…0050.
-- Resultado esperado: a última linha mostra "0049: todos os testes passaram".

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
  ('u_dono', gen_random_uuid()), ('u_gestor', gen_random_uuid()), ('u_perm', gen_random_uuid()), ('u_req', gen_random_uuid()),
  ('u_exec', gen_random_uuid()), ('orgA', gen_random_uuid()), ('un1', gen_random_uuid()), ('un2', gen_random_uuid()),
  ('se1', gen_random_uuid()), ('se2', gen_random_uuid()), ('apr', gen_random_uuid()),
  ('pt', gen_random_uuid()), ('pt2', gen_random_uuid()), ('pt3', gen_random_uuid()), ('wX', gen_random_uuid()), ('wR', gen_random_uuid()),
  ('sX', gen_random_uuid()), ('sX2', gen_random_uuid()), ('sX3', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@teste.local' from ids where k like 'u\_%';
insert into public.organizations (id, name) values (pg_temp.id('orgA'), 'Empresa A');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('u_dono'), 'proprietario'), (pg_temp.id('orgA'), pg_temp.id('u_gestor'), 'gestor'),
  (pg_temp.id('orgA'), pg_temp.id('u_perm'), 'gestor'), (pg_temp.id('orgA'), pg_temp.id('u_req'), 'trabalhador'),
  (pg_temp.id('orgA'), pg_temp.id('u_exec'), 'trabalhador');
insert into public.units (id, organization_id, name) values
  (pg_temp.id('un1'), pg_temp.id('orgA'), 'Unidade 1'), (pg_temp.id('un2'), pg_temp.id('orgA'), 'Unidade 2');
insert into public.sectors (id, organization_id, unit_id, name) values
  (pg_temp.id('se1'), pg_temp.id('orgA'), pg_temp.id('un1'), 'Manutenção'), (pg_temp.id('se2'), pg_temp.id('orgA'), pg_temp.id('un2'), 'Utilidades');
insert into public.workers (id, organization_id, full_name, user_id) values
  (pg_temp.id('wX'), pg_temp.id('orgA'), 'Executante', pg_temp.id('u_exec')),
  (pg_temp.id('wR'), pg_temp.id('orgA'), 'Solicitante', pg_temp.id('u_req'));
insert into public.member_capabilities (organization_id, user_id, capability, unit_id, granted_by)
values (pg_temp.id('orgA'), pg_temp.id('u_perm'), 'emitir_pt', pg_temp.id('un1'), pg_temp.id('u_dono'));
insert into public.aprs (id, organization_id, title, created_by, sector_id)
values (pg_temp.id('apr'), pg_temp.id('orgA'), 'Troca de telhas', pg_temp.id('u_req'), pg_temp.id('se1'));

-- Solicitação: nasce solicitada, mesmo se a tela mandar outra coisa
select pg_temp.como(pg_temp.id('u_req'));
insert into public.work_permits (id, organization_id, kind, description, valid_from, valid_until, requested_by, sector_id, apr_id, status, issued_by)
values (pg_temp.id('pt'), pg_temp.id('orgA'), 'altura', 'Troca de telhas', now(), now() + interval '8 hours', pg_temp.id('u_req'),
        pg_temp.id('se1'), pg_temp.id('apr'), 'solicitada', null);
insert into public.work_permits (id, organization_id, kind, description, valid_from, valid_until, requested_by, sector_id, apr_id)
values (pg_temp.id('pt2'), pg_temp.id('orgA'), 'altura', 'Na Unidade 2', now(), now() + interval '8 hours', pg_temp.id('u_req'), pg_temp.id('se2'), pg_temp.id('apr')),
       (pg_temp.id('pt3'), pg_temp.id('orgA'), 'altura', 'Vencida', now() - interval '9 hours', now() - interval '1 hour', pg_temp.id('u_req'), pg_temp.id('se1'), null);
insert into public.work_permits (organization_id, kind, description, valid_from, valid_until, requested_by, status, issued_by, issued_at)
values (pg_temp.id('orgA'), 'altura', 'Tentativa', now(), now() + interval '1 hour', pg_temp.id('u_req'), 'liberada', pg_temp.id('u_req'), now());
select pg_temp.ok((select status = 'solicitada' and issued_by is null and issued_at is null from public.work_permits where description = 'Tentativa'),
  'não nasce liberada (o banco força solicitada)');
insert into public.permit_checks (organization_id, permit_id, position, question, answer) values
  (pg_temp.id('orgA'), pg_temp.id('pt'), 1, 'Linha de vida instalada?', null),
  (pg_temp.id('orgA'), pg_temp.id('pt'), 2, 'Área isolada?', 'nao');
insert into public.task_signatures (id, organization_id, permit_id, worker_id, role) values
  (pg_temp.id('sX'), pg_temp.id('orgA'), pg_temp.id('pt'), pg_temp.id('wX'), 'responsavel'),
  (pg_temp.id('sX2'), pg_temp.id('orgA'), pg_temp.id('pt2'), pg_temp.id('wX'), 'responsavel'),
  (pg_temp.id('sX3'), pg_temp.id('orgA'), pg_temp.id('pt3'), pg_temp.id('wX'), 'responsavel');

-- Escrita direta da situação é recusada
select pg_temp.como(pg_temp.id('u_gestor'));
select pg_temp.falha(format($c$update public.work_permits set status = 'liberada', issued_by = '%s', issued_at = now() where id = '%s'$c$,
  pg_temp.id('u_gestor'), pg_temp.id('pt')), 'gestor não libera escrevendo direto', 'botões da tela');
select pg_temp.falha(format($c$select public.issue_permit('%s')$c$, pg_temp.id('pt')), 'gestor sem a permissão não libera', 'Emitir e liberar PT');
select pg_temp.ok(not public.can_issue_permit(pg_temp.id('pt')), 'tela: gestor sem a permissão não vê o botão');

-- Pré-requisitos, conferidos pelo servidor
select pg_temp.como(pg_temp.id('u_perm'));
select pg_temp.ok(public.can_issue_permit(pg_temp.id('pt')), 'com a permissão na Unidade 1 pode liberar');
select pg_temp.falha(format($c$select public.issue_permit('%s')$c$, pg_temp.id('pt')), 'checklist incompleto trava', 'todo o checklist');
update public.permit_checks set answer = 'sim' where permit_id = pg_temp.id('pt') and position = 1;
select pg_temp.falha(format($c$select public.issue_permit('%s')$c$, pg_temp.id('pt')), 'item com Não trava', 'Não');
update public.permit_checks set answer = 'sim' where permit_id = pg_temp.id('pt');
select pg_temp.falha(format($c$select public.issue_permit('%s')$c$, pg_temp.id('pt')), 'falta assinatura trava', 'assinar');
select pg_temp.como(pg_temp.id('u_exec'));
select public.sign_task(pg_temp.id('sX'), 'teste'); select public.sign_task(pg_temp.id('sX2'), 'teste'); select public.sign_task(pg_temp.id('sX3'), 'teste');
select pg_temp.como(pg_temp.id('u_perm'));
select pg_temp.falha(format($c$select public.issue_permit('%s')$c$, pg_temp.id('pt')), 'APR em rascunho trava', 'APR ligada');
select pg_temp.admin();
select set_config('ehs.apr_rpc', '1', true);
update public.aprs set status = 'aprovada', revision = 3 where id = pg_temp.id('apr');
select set_config('ehs.apr_rpc', '', true);
select pg_temp.como(pg_temp.id('u_perm'));
select public.issue_permit(pg_temp.id('pt'));
select pg_temp.ok((select status = 'liberada' and issued_by = pg_temp.id('u_perm') and issued_at is not null and apr_revision = 3
  from public.work_permits where id = pg_temp.id('pt')), 'liberada pelo servidor, com quem, quando e a versão da APR');
select pg_temp.falha(format($c$select public.issue_permit('%s')$c$, pg_temp.id('pt2')), 'permissão da Unidade 1 não libera PT da Unidade 2', 'Sem permissão');
select pg_temp.como(pg_temp.id('u_dono'));
select pg_temp.falha(format($c$select public.issue_permit('%s')$c$, pg_temp.id('pt3')), 'PT com fim já passado não libera', 'já passou');
select public.issue_permit(pg_temp.id('pt2'));
select pg_temp.ok((select status from public.work_permits where id = pg_temp.id('pt2')) = 'liberada', 'proprietário libera em qualquer unidade');

-- PT liberada é registro
select pg_temp.como(pg_temp.id('u_gestor'));
select pg_temp.falha(format($c$update public.work_permits set description = 'outra' where id = '%s'$c$, pg_temp.id('pt')), 'serviço não muda depois de liberada', 'nova versão');
select pg_temp.falha(format($c$update public.permit_checks set answer = 'na' where permit_id = '%s'$c$, pg_temp.id('pt')), 'checklist não muda depois de liberada', 'nova versão');
select pg_temp.falha(format($c$insert into public.task_signatures (organization_id, permit_id, worker_id, role) values ('%s', '%s', '%s', 'vigia')$c$,
  pg_temp.id('orgA'), pg_temp.id('pt'), pg_temp.id('wR')), 'equipe não muda depois de liberada', 'nova versão');
select pg_temp.falha(format($c$delete from public.work_permits where id = '%s'$c$, pg_temp.id('pt')), 'PT liberada não é apagada', 'registro');

-- Encerrar e cancelar
select pg_temp.como(pg_temp.id('u_req'));
-- 0058: encerrar é encerrar_pt (com checklist de encerramento); close_permit só cancela
select pg_temp.falha(format($c$select public.encerrar_pt('%s', '{"area_liberada":true,"ferramentas_retiradas":true,"bloqueios_removidos":true,"equipe_avisada":true}', 'Turno B')$c$, pg_temp.id('pt')),
  'solicitante não encerra PT liberada', 'Sem permissão');
select pg_temp.falha(format($c$select public.close_permit('%s', false, null)$c$, pg_temp.id('pt3')), 'close_permit não encerra', 'checklist de encerramento');
select public.close_permit(pg_temp.id('pt3'), true, 'Desistiu');
select pg_temp.ok((select status from public.work_permits where id = pg_temp.id('pt3')) = 'cancelada', 'solicitante cancela a própria PT solicitada');
select pg_temp.como(pg_temp.id('u_perm'));
select public.encerrar_pt(pg_temp.id('pt'), '{"area_liberada":true,"ferramentas_retiradas":true,"bloqueios_removidos":true,"equipe_avisada":true}', 'Turno B', 'Serviço concluído');
select pg_temp.ok((select status = 'encerrada' and closed_at is not null and closing_notes = 'Serviço concluído'
  from public.work_permits where id = pg_temp.id('pt')), 'quem liberou encerra');

-- Nova versão continua funcionando
select pg_temp.como(pg_temp.id('u_gestor'));
insert into ids select 'ptv', public.new_permit_version(pg_temp.id('pt2'), 'Troca de turno', now(), now() + interval '4 hours');
select pg_temp.ok((select status from public.work_permits where id = pg_temp.id('ptv')) = 'solicitada',
  'nova versão de PT liberada nasce solicitada');
select pg_temp.ok((select status from public.work_permits where id = pg_temp.id('pt2')) = 'encerrada', 'a anterior é encerrada como substituída');

select '0049: todos os testes passaram' as resultado;
rollback;
