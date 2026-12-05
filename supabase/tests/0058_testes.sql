-- EHS One · testes do 0058 (V1 Etapa 9: PT suspensa/expirada, APR obrigatória, medições de gás, vigia e encerramento)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Dados fictícios: Empresa Demo A e Empresa Demo B.
-- Resultado esperado: a última linha mostra "0058: todos os testes passaram".

begin;

create function pg_temp.como(u uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', u::text, true);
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
  ('uProf', gen_random_uuid()), ('uGest', gen_random_uuid()), ('uExec', gen_random_uuid()), ('uVig', gen_random_uuid()),
  ('uOutro', gen_random_uuid()), ('uAud', gen_random_uuid()), ('uProfB', gen_random_uuid()),
  ('orgA', gen_random_uuid()), ('orgB', gen_random_uuid()), ('un', gen_random_uuid()), ('se', gen_random_uuid()),
  ('wX', gen_random_uuid()), ('wV', gen_random_uuid()), ('apr', gen_random_uuid()), ('apr2', gen_random_uuid()),
  ('pt', gen_random_uuid()), ('ptSem', gen_random_uuid()), ('ptLonga', gen_random_uuid()), ('pt4', gen_random_uuid()), ('pt5', gen_random_uuid()),
  ('sX', gen_random_uuid()), ('sV', gen_random_uuid()), ('sL', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@demo.local' from ids where k like 'u%';
insert into public.organizations (id, name, plan, status) values
  (pg_temp.id('orgA'), 'Empresa Demo A', 'profissional', 'ativo'), (pg_temp.id('orgB'), 'Empresa Demo B', 'profissional', 'ativo');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('uProf'), 'admin_ehs'), (pg_temp.id('orgA'), pg_temp.id('uGest'), 'gestor'),
  (pg_temp.id('orgA'), pg_temp.id('uExec'), 'trabalhador'), (pg_temp.id('orgA'), pg_temp.id('uVig'), 'trabalhador'),
  (pg_temp.id('orgA'), pg_temp.id('uOutro'), 'trabalhador'), (pg_temp.id('orgA'), pg_temp.id('uAud'), 'auditor'),
  (pg_temp.id('orgB'), pg_temp.id('uProfB'), 'admin_ehs');
insert into public.units (id, organization_id, name) values (pg_temp.id('un'), pg_temp.id('orgA'), 'Unidade Demo');
insert into public.sectors (id, organization_id, unit_id, name) values (pg_temp.id('se'), pg_temp.id('orgA'), pg_temp.id('un'), 'Setor Demo');
insert into public.workers (id, organization_id, full_name, user_id) values
  (pg_temp.id('wX'), pg_temp.id('orgA'), 'Executante Demo', pg_temp.id('uExec')),
  (pg_temp.id('wV'), pg_temp.id('orgA'), 'Vigia Demo', pg_temp.id('uVig'));
-- Duas APRs aprovadas (o teste faz o papel da finalização): a 1ª vale 8 h, a 2ª já venceu
insert into public.aprs (id, organization_id, title, sector_id) select v, pg_temp.id('orgA'), 'Limpeza de tanque', pg_temp.id('se')
  from ids where k in ('apr', 'apr2');
select set_config('ehs.apr_rpc', '1', true);
update public.aprs set status = 'aprovada', revision = 1, expires_at = now() + interval '8 hours' where id = pg_temp.id('apr');
update public.aprs set status = 'aprovada', revision = 1, expires_at = now() - interval '1 minute' where id = pg_temp.id('apr2');
select set_config('ehs.apr_rpc', '', true);

select pg_temp.como(pg_temp.id('uGest'));
insert into public.work_permits (id, organization_id, kind, description, valid_from, valid_until, requested_by, sector_id, apr_id) values
  (pg_temp.id('pt'), pg_temp.id('orgA'), 'espaco_confinado', 'Limpeza do tanque 3', now(), now() + interval '4 hours', pg_temp.id('uGest'), pg_temp.id('se'), pg_temp.id('apr')),
  (pg_temp.id('ptSem'), pg_temp.id('orgA'), 'altura', 'Sem APR', now(), now() + interval '4 hours', pg_temp.id('uGest'), pg_temp.id('se'), null),
  (pg_temp.id('ptLonga'), pg_temp.id('orgA'), 'altura', 'Passa da APR', now(), now() + interval '10 hours', pg_temp.id('uGest'), pg_temp.id('se'), pg_temp.id('apr'));
insert into public.permit_checks (organization_id, permit_id, position, question)
select pg_temp.id('orgA'), v, n, 'Pergunta ' || n from ids, generate_series(1, 2) n where k in ('pt', 'ptLonga');
update public.permit_checks set answer = 'sim';
insert into public.task_signatures (id, organization_id, permit_id, worker_id, role) values
  (pg_temp.id('sX'), pg_temp.id('orgA'), pg_temp.id('pt'), pg_temp.id('wX'), 'executante'),
  (pg_temp.id('sL'), pg_temp.id('orgA'), pg_temp.id('ptLonga'), pg_temp.id('wX'), 'executante');
select pg_temp.como(pg_temp.id('uExec'));
select public.sign_task(pg_temp.id('sX'), 'teste'); select public.sign_task(pg_temp.id('sL'), 'teste');

/* ---------- APR obrigatória e validade ---------- */
select pg_temp.como(pg_temp.id('uProf'));
select pg_temp.falha(format($c$select public.issue_permit('%s')$c$, pg_temp.id('ptSem')), 'PT sem APR não libera', 'APR ligada');
select pg_temp.falha(format($c$select public.issue_permit('%s')$c$, pg_temp.id('ptLonga')), 'PT não passa da validade da APR', 'validade da APR');

/* ---------- Espaço confinado: vigia e medição de gás ---------- */
select pg_temp.falha(format($c$select public.issue_permit('%s')$c$, pg_temp.id('pt')), 'espaço confinado exige vigia', 'vigia');
select pg_temp.como(pg_temp.id('uGest'));
insert into public.task_signatures (id, organization_id, permit_id, worker_id, role)
  values (pg_temp.id('sV'), pg_temp.id('orgA'), pg_temp.id('pt'), pg_temp.id('wV'), 'vigia');
select pg_temp.como(pg_temp.id('uVig'));
select public.sign_task(pg_temp.id('sV'), 'teste');
select pg_temp.como(pg_temp.id('uProf'));
select pg_temp.falha(format($c$select public.issue_permit('%s')$c$, pg_temp.id('pt')), 'sem medição de gás não libera', 'medição de gás');
select pg_temp.como(pg_temp.id('uVig'));
insert into public.permit_gas_readings (organization_id, permit_id, o2, lel, h2s, co, measured_by, within_limits)
  values (pg_temp.id('orgA'), pg_temp.id('pt'), 18.0, 2, 0, 0, pg_temp.id('uProf'), true);
select pg_temp.ok((select not within_limits and measured_by = pg_temp.id('uVig') from public.permit_gas_readings where o2 = 18.0),
  'medição com O2 baixo fica fora dos limites (o banco calcula e grava quem mediu)');
select pg_temp.como(pg_temp.id('uProf'));
select pg_temp.falha(format($c$select public.issue_permit('%s')$c$, pg_temp.id('pt')), 'medição fora dos limites não libera', 'fora dos limites');
select pg_temp.como(pg_temp.id('uAud'));
select pg_temp.falha(format($c$insert into public.permit_gas_readings (organization_id, permit_id, o2, lel) values ('%s', '%s', 20.9, 0)$c$,
  pg_temp.id('orgA'), pg_temp.id('pt')), 'auditor não registra medição', 'Auditor');
select pg_temp.como(pg_temp.id('uProfB'));
select pg_temp.falha(format($c$insert into public.permit_gas_readings (organization_id, permit_id, o2, lel) values ('%s', '%s', 20.9, 0)$c$,
  pg_temp.id('orgA'), pg_temp.id('pt')), 'Empresa B não registra medição na A', 'row-level security');
select pg_temp.ok((select count(*) from public.permit_gas_readings) = 0, 'Empresa B não vê medições da A');
select pg_temp.ok((select count(*) from public.work_permits where organization_id = pg_temp.id('orgA')) = 0, 'Empresa B não vê PTs da A');
select pg_temp.falha(format($c$select public.suspender_pt('%s', 'Teste B')$c$, pg_temp.id('pt')), 'Empresa B não suspende PT da A', 'Sem permissão');
select pg_temp.como(pg_temp.id('uVig'));
insert into public.permit_gas_readings (organization_id, permit_id, o2, lel, h2s, co, instrument)
  values (pg_temp.id('orgA'), pg_temp.id('pt'), 20.9, 0, 0, 2, 'Detector Demo');
select pg_temp.como(pg_temp.id('uProf'));
select public.issue_permit(pg_temp.id('pt'));
select pg_temp.ok((select status::text = 'liberada' and apr_revision = 1 from public.work_permits where id = pg_temp.id('pt')),
  'com vigia, APR válida e medição dentro dos limites, libera');
select pg_temp.falha(format($c$update public.work_permits set status = 'suspensa' where id = '%s'$c$, pg_temp.id('pt')),
  'situação não muda por atualização direta', 'botões da tela');

/* ---------- Suspender e retomar ---------- */
select pg_temp.como(pg_temp.id('uOutro'));
select pg_temp.falha(format($c$select public.suspender_pt('%s', 'Vi vazamento')$c$, pg_temp.id('pt')), 'quem não é da equipe não suspende', 'Sem permissão');
select pg_temp.como(pg_temp.id('uExec'));
select pg_temp.falha(format($c$select public.suspender_pt('%s', ' ')$c$, pg_temp.id('pt')), 'suspender exige motivo', 'motivo');
select public.suspender_pt(pg_temp.id('pt'), 'Alarme de gás disparou');
select pg_temp.ok((select status::text = 'suspensa' and suspended_by = pg_temp.id('uExec') and suspend_reason = 'Alarme de gás disparou'
  from public.work_permits where id = pg_temp.id('pt')), 'executante da equipe suspende, com quem, quando e motivo');
select pg_temp.falha(format($c$select public.retomar_pt('%s')$c$, pg_temp.id('pt')), 'executante não retoma', 'Sem permissão');
select pg_temp.como(pg_temp.id('uProf'));
select pg_temp.ok((select count(*) from public.permit_checks where permit_id = pg_temp.id('pt') and answer is null) = 2,
  'ao suspender, o checklist volta sem respostas');
select pg_temp.falha(format($c$select public.retomar_pt('%s')$c$, pg_temp.id('pt')), 'sem refazer o checklist não retoma', 'checklist');
update public.permit_checks set answer = 'sim' where permit_id = pg_temp.id('pt');
select public.retomar_pt(pg_temp.id('pt'));
select pg_temp.ok((select status::text = 'liberada' and suspend_reason is null and closing_notes like 'Suspensa em % (Alarme de gás disparou), retomada em %'
  from public.work_permits where id = pg_temp.id('pt')), 'retomada pelo emissor, com a suspensão no registro');

/* ---------- Encerrar com checklist ---------- */
select pg_temp.falha(format($c$select public.close_permit('%s', false, 'fim')$c$, pg_temp.id('pt')), 'encerrar sem checklist não vale', 'checklist de encerramento');
select pg_temp.falha(format($c$select public.encerrar_pt('%s', '{"area_liberada":true}', 'Turno B')$c$, pg_temp.id('pt')),
  'checklist de encerramento incompleto', 'checklist de encerramento');
select pg_temp.falha(format($c$select public.encerrar_pt('%s', '{"area_liberada":true,"ferramentas_retiradas":true,"bloqueios_removidos":true,"equipe_avisada":true}', '')$c$,
  pg_temp.id('pt')), 'encerrar exige quem recebeu', 'recebeu');
select public.encerrar_pt(pg_temp.id('pt'), '{"area_liberada":true,"ferramentas_retiradas":true,"bloqueios_removidos":true,"equipe_avisada":true}', 'Operação turno B');
select pg_temp.ok((select status::text = 'encerrada' and closed_by = pg_temp.id('uProf') and received_by = 'Operação turno B'
  and closing_checks ->> 'bloqueios_removidos' = 'true' from public.work_permits where id = pg_temp.id('pt')), 'encerrada com checklist, quem e quem recebeu');
select pg_temp.falha(format($c$insert into public.permit_gas_readings (organization_id, permit_id, o2, lel) values ('%s', '%s', 20.9, 0)$c$,
  pg_temp.id('orgA'), pg_temp.id('pt')), 'PT encerrada não recebe medição', 'encerrada');

/* ---------- Cancelar ---------- */
select pg_temp.como(pg_temp.id('uGest'));
select pg_temp.falha(format($c$select public.close_permit('%s', true, 'x')$c$, pg_temp.id('ptLonga')), 'cancelar exige motivo', 'motivo');
select public.close_permit(pg_temp.id('ptLonga'), true, 'Serviço adiado');
select pg_temp.ok((select status::text = 'cancelada' and closed_by = pg_temp.id('uGest') and closing_notes = 'Serviço adiado'
  from public.work_permits where id = pg_temp.id('ptLonga')), 'cancelada com quem e motivo');

/* ---------- Expirada e APR que deixou de valer ---------- */
select pg_temp.admin();
insert into public.work_permits (id, organization_id, kind, description, valid_from, valid_until, requested_by, apr_id) values
  (pg_temp.id('pt4'), pg_temp.id('orgA'), 'altura', 'Fim já passou', now() - interval '3 hours', now() - interval '1 minute', pg_temp.id('uGest'), pg_temp.id('apr')),
  (pg_temp.id('pt5'), pg_temp.id('orgA'), 'altura', 'APR vencida', now(), now() + interval '2 hours', pg_temp.id('uGest'), pg_temp.id('apr2'));
insert into public.permit_checks (organization_id, permit_id, position, question, answer) values (pg_temp.id('orgA'), pg_temp.id('pt5'), 1, 'Pergunta', 'sim');
select set_config('ehs.pt_rpc', '1', true);
update public.work_permits set status = 'liberada', issued_at = now() where id in (pg_temp.id('pt4'), pg_temp.id('pt5'));
select set_config('ehs.pt_rpc', '', true);
select pg_temp.como(pg_temp.id('uAud'));
select pg_temp.ok(public.expirar_pts(pg_temp.id('orgA')) = 0, 'auditor só consulta: a tela não grava a expiração');
select pg_temp.como(pg_temp.id('uGest'));
select pg_temp.ok(public.expirar_pts(pg_temp.id('orgA')) = 2, 'ao abrir a tela, uma PT expira e outra é suspensa');
select pg_temp.ok((select status::text = 'expirada' and closed_at = valid_until from public.work_permits where id = pg_temp.id('pt4')),
  'PT com o fim vencido fica Expirada');
select pg_temp.ok((select status::text = 'suspensa' and suspend_reason like 'A APR ligada deixou de valer%' from public.work_permits where id = pg_temp.id('pt5'))
  and (select status::text from public.aprs where id = pg_temp.id('apr2')) = 'expirada'
  and (select answer from public.permit_checks where permit_id = pg_temp.id('pt5')) is null, 'APR vencida: ela expira e a PT ligada é suspensa');
insert into ids select 'ptv', public.new_permit_version(pg_temp.id('pt4'), 'Continuar amanhã', now(), now() + interval '2 hours');
select pg_temp.ok((select status::text from public.work_permits where id = pg_temp.id('ptv')) = 'solicitada', 'PT expirada renova por nova versão');

select '0058: todos os testes passaram' as resultado;
rollback;
