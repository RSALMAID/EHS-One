-- EHS One · testes do 0057 (V1 Etapa 8: fluxo da APR, validade, risco do PGR, matriz e EPIs do cadastro)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Dados fictícios: Empresa Demo A e Empresa Demo B.
-- Resultado esperado: a última linha mostra "0057: todos os testes passaram".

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
  ('uProf', gen_random_uuid()), ('uGest', gen_random_uuid()), ('uEmit', gen_random_uuid()), ('uResp', gen_random_uuid()),
  ('uExec', gen_random_uuid()), ('uOutro', gen_random_uuid()), ('uAud', gen_random_uuid()), ('uProfB', gen_random_uuid()),
  ('orgA', gen_random_uuid()), ('orgB', gen_random_uuid()), ('un', gen_random_uuid()), ('unB', gen_random_uuid()), ('se', gen_random_uuid()), ('pr', gen_random_uuid()),
  ('at', gen_random_uuid()), ('seB', gen_random_uuid()), ('prB', gen_random_uuid()), ('atB', gen_random_uuid()),
  ('r1', gen_random_uuid()), ('rB', gen_random_uuid()), ('wE', gen_random_uuid()), ('wR', gen_random_uuid()), ('wX', gen_random_uuid()),
  ('apr', gen_random_uuid()), ('apr2', gen_random_uuid()), ('apr3', gen_random_uuid()), ('apr4', gen_random_uuid()),
  ('sE', gen_random_uuid()), ('sR', gen_random_uuid()), ('sX', gen_random_uuid()), ('sE2', gen_random_uuid()), ('sR2', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@demo.local' from ids where k like 'u%';
insert into public.organizations (id, name, plan, status) values
  (pg_temp.id('orgA'), 'Empresa Demo A', 'profissional', 'ativo'), (pg_temp.id('orgB'), 'Empresa Demo B', 'profissional', 'ativo');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('uProf'), 'admin_ehs'), (pg_temp.id('orgA'), pg_temp.id('uGest'), 'gestor'),
  (pg_temp.id('orgA'), pg_temp.id('uEmit'), 'trabalhador'), (pg_temp.id('orgA'), pg_temp.id('uResp'), 'trabalhador'),
  (pg_temp.id('orgA'), pg_temp.id('uExec'), 'trabalhador'), (pg_temp.id('orgA'), pg_temp.id('uOutro'), 'trabalhador'),
  (pg_temp.id('orgA'), pg_temp.id('uAud'), 'auditor'), (pg_temp.id('orgB'), pg_temp.id('uProfB'), 'admin_ehs');
insert into public.units (id, organization_id, name) values
  (pg_temp.id('un'), pg_temp.id('orgA'), 'Unidade Demo'), (pg_temp.id('unB'), pg_temp.id('orgB'), 'Unidade B');
insert into public.sectors (id, organization_id, unit_id, name) values
  (pg_temp.id('se'), pg_temp.id('orgA'), pg_temp.id('un'), 'Setor Demo'), (pg_temp.id('seB'), pg_temp.id('orgB'), pg_temp.id('unB'), 'Setor B');
insert into public.processes (id, organization_id, sector_id, name) values
  (pg_temp.id('pr'), pg_temp.id('orgA'), pg_temp.id('se'), 'Processo Demo'), (pg_temp.id('prB'), pg_temp.id('orgB'), pg_temp.id('seB'), 'Processo B');
insert into public.activities (id, organization_id, process_id, name) values
  (pg_temp.id('at'), pg_temp.id('orgA'), pg_temp.id('pr'), 'Troca de telhas'), (pg_temp.id('atB'), pg_temp.id('orgB'), pg_temp.id('prB'), 'Atividade B');
insert into public.workers (id, organization_id, full_name, user_id) values
  (pg_temp.id('wE'), pg_temp.id('orgA'), 'Emissor Demo', pg_temp.id('uEmit')),
  (pg_temp.id('wR'), pg_temp.id('orgA'), 'Responsável Demo', pg_temp.id('uResp')),
  (pg_temp.id('wX'), pg_temp.id('orgA'), 'Executante Demo', pg_temp.id('uExec'));
insert into public.risk_matrices (organization_id, size, severity_labels, probability_labels, bands)
  values (pg_temp.id('orgA'), 3, array['Leve','Moderada','Grave'], array['Improvável','Possível','Provável'],
  '[{"nome":"Baixo","min":1},{"nome":"Médio","min":3},{"nome":"Alto","min":6}]');
insert into public.risks (id, organization_id, activity_id, risk_type, hazard, severity, probability, existing_controls) values
  (pg_temp.id('r1'), pg_temp.id('orgA'), pg_temp.id('at'), 'acidente', 'Queda de altura', 3, 2, 'Linha de vida'),
  (pg_temp.id('rB'), pg_temp.id('orgB'), pg_temp.id('atB'), 'acidente', 'Risco da B', 2, 2, 'Controle B');

/* ---------- Validade definida pela empresa ---------- */
select pg_temp.como(pg_temp.id('uProf'));
select pg_temp.ok(public.apr_validade_horas(pg_temp.id('orgA')) = 24, 'sem configuração a validade é 24 h');
insert into public.apr_settings (organization_id, validity_hours) values (pg_temp.id('orgA'), 8);
select pg_temp.ok(public.apr_validade_horas(pg_temp.id('orgA')) = 8, 'Profissional EHS define a validade (8 h)');
select pg_temp.falha(format($c$update public.apr_settings set validity_hours = 0 where organization_id = '%s'$c$, pg_temp.id('orgA')),
  'validade 0 h é recusada', 'check');
select pg_temp.como(pg_temp.id('uGest'));
select pg_temp.ok((select count(*) from public.apr_settings) = 1, 'gestor vê a validade da empresa');
update public.apr_settings set validity_hours = 99;
select pg_temp.ok(public.apr_validade_horas(pg_temp.id('orgA')) = 8, 'gestor não muda a validade');
select pg_temp.como(pg_temp.id('uAud'));
select pg_temp.falha(format($c$insert into public.apr_settings (organization_id, validity_hours) values ('%s', 4)
  on conflict (organization_id) do update set validity_hours = 4$c$, pg_temp.id('orgA')), 'auditor não muda a validade');
select pg_temp.como(pg_temp.id('uProfB'));
select pg_temp.ok((select count(*) from public.apr_settings) = 0, 'Empresa B não vê a validade da A');

/* ---------- APR com a matriz da empresa e o risco do PGR ---------- */
select pg_temp.como(pg_temp.id('uEmit'));
insert into public.aprs (id, organization_id, sector_id, title, description, location, created_by, window_start, blocos)
select v, pg_temp.id('orgA'), pg_temp.id('se'), 'Troca de telhas', 'Trocar telhas do galpão', 'Galpão 2', pg_temp.id('uEmit'),
  now() - interval '1 hour',
$j${"geral":{"posto_emergencia":"Portaria 1"},
 "limitacoes":{"aptidao":true,"treinamento":true,"escopo":true},
 "ambiente":{"condicao":"bom","existe_risco":false},
 "perigos":{"altura":{"presente":true,"riscos":["queda_pessoa"],"controles":["ancoragem"]},
  "eletrico":{"presente":false},"quente":{"presente":false},"confinado":{"presente":false},"movel":{"presente":false},
  "carga":{"presente":false},"quimico":{"presente":false},"mecanico":{"presente":false},"escavacao":{"presente":false},
  "ruido_calor":{"presente":false},"ergonomia":{"presente":false},"biologico":{"presente":false},"outros":{"presente":false}},
 "epis":{},
 "energias":{"precisa":false}}$j$::jsonb
from ids where k in ('apr', 'apr2', 'apr3', 'apr4');
select pg_temp.ok((select matrix_size = 3 and matrix_version = 'empresa_3x3' from public.aprs where id = pg_temp.id('apr')),
  'APR nova usa a matriz 3x3 da empresa');
select pg_temp.falha(format($c$insert into public.apr_steps (organization_id, apr_id, step, hazard, severity, probability, controls)
  values ('%s', '%s', 'Subir', 'Queda', 4, 1, 'Linha de vida')$c$, pg_temp.id('orgA'), pg_temp.id('apr')),
  'severidade 4 numa matriz 3x3 é recusada', 'matriz 3x3');
insert into public.apr_steps (organization_id, apr_id, position, step, hazard, severity, probability, controls, risk_id)
  values (pg_temp.id('orgA'), pg_temp.id('apr'), 1, 'Troca de telhas', 'Queda de altura', 3, 2, 'Linha de vida', pg_temp.id('r1'));
select pg_temp.ok((select risk_id from public.apr_steps where apr_id = pg_temp.id('apr')) = pg_temp.id('r1'),
  'etapa trazida do PGR guarda o risco de origem');
select pg_temp.falha(format($c$insert into public.apr_steps (organization_id, apr_id, step, hazard, severity, probability, controls, risk_id)
  values ('%s', '%s', 'X', 'Y', 1, 1, 'Z', '%s')$c$, pg_temp.id('orgA'), pg_temp.id('apr'), pg_temp.id('rB')),
  'risco da Empresa B não entra na APR da A', 'outra empresa');

/* ---------- EPIs do cadastro contam para o bloco EPI ---------- */
select pg_temp.ok(public.apr_blocos_falta(pg_temp.id('apr')) like '%EPI específico%', 'sem EPI escolhido o bloco EPI fica pendente');
update public.aprs set blocos = jsonb_set(blocos, '{epis}', '{"cadastro":[{"id":"x","nome":"Cinto paraquedista","ca":"12345"}]}')
where id in (pg_temp.id('apr'), pg_temp.id('apr2'), pg_temp.id('apr3'), pg_temp.id('apr4'));
select pg_temp.ok(public.apr_blocos_falta(pg_temp.id('apr')) = '', 'EPI do cadastro da empresa atende o bloco EPI');

/* ---------- Rascunho → Em revisão → Aprovada ---------- */
select public.enviar_apr(pg_temp.id('apr'));
select pg_temp.ok((select status::text from public.aprs where id = pg_temp.id('apr')) = 'aguardando_aprovacao', 'enviada para revisão');
select pg_temp.como(pg_temp.id('uProf'));
select pg_temp.falha(format($c$update public.aprs set title = 'Outra' where id = '%s'$c$, pg_temp.id('apr')),
  'em revisão o conteúdo não muda', 'fora do rascunho');
select pg_temp.falha(format($c$update public.apr_steps set controls = 'Outro' where apr_id = '%s'$c$, pg_temp.id('apr')),
  'em revisão as etapas não mudam', 'fora do rascunho');
select pg_temp.como(pg_temp.id('uEmit'));
select public.voltar_apr_rascunho(pg_temp.id('apr'));
select pg_temp.ok((select status::text from public.aprs where id = pg_temp.id('apr')) = 'rascunho', 'volta para rascunho para ajustar');
select public.enviar_apr(pg_temp.id('apr'));
select pg_temp.como(pg_temp.id('uOutro'));
select pg_temp.falha(format($c$select public.voltar_apr_rascunho('%s')$c$, pg_temp.id('apr')), 'quem não participa não mexe no fluxo', 'Sem permissão');

select pg_temp.como(pg_temp.id('uProf'));
insert into public.task_signatures (id, organization_id, apr_id, worker_id, role) values
  (pg_temp.id('sE'), pg_temp.id('orgA'), pg_temp.id('apr'), pg_temp.id('wE'), 'emitente'),
  (pg_temp.id('sR'), pg_temp.id('orgA'), pg_temp.id('apr'), pg_temp.id('wR'), 'responsavel'),
  (pg_temp.id('sX'), pg_temp.id('orgA'), pg_temp.id('apr'), pg_temp.id('wX'), 'executante'),
  (pg_temp.id('sE2'), pg_temp.id('orgA'), pg_temp.id('apr2'), pg_temp.id('wE'), 'emitente'),
  (pg_temp.id('sR2'), pg_temp.id('orgA'), pg_temp.id('apr2'), pg_temp.id('wR'), 'responsavel');
select pg_temp.como(pg_temp.id('uEmit'));
select public.sign_task(pg_temp.id('sE'), 'teste'); select public.sign_task(pg_temp.id('sE2'), 'teste');
select pg_temp.como(pg_temp.id('uResp'));
select public.sign_task(pg_temp.id('sR'), 'teste'); select public.sign_task(pg_temp.id('sR2'), 'teste');
select pg_temp.ok(public.finalize_apr(pg_temp.id('apr')) = 1, 'em revisão, com Emissor e Responsável assinados, finaliza');
select pg_temp.ok((select status::text = 'aprovada' and abs(extract(epoch from expires_at - (window_start + interval '8 hours'))) < 1
  from public.aprs where id = pg_temp.id('apr')), 'aprovada vale até o início + 8 h da empresa');
select pg_temp.como(pg_temp.id('uProf'));
select pg_temp.falha(format($c$update public.aprs set status = 'em_execucao' where id = '%s'$c$, pg_temp.id('apr')),
  'situação não muda por atualização direta', 'botões do fluxo');
select pg_temp.falha(format($c$update public.aprs set expires_at = now() + interval '30 days' where id = '%s'$c$, pg_temp.id('apr')),
  'validade não muda por atualização direta', 'botões do fluxo');
select pg_temp.como(pg_temp.id('uResp'));

/* ---------- Em execução ---------- */
select pg_temp.falha(format($c$select public.iniciar_apr('%s')$c$, pg_temp.id('apr')), 'sem toda a equipe assinada não inicia', 'Toda a equipe');
select pg_temp.como(pg_temp.id('uExec'));
select public.sign_task(pg_temp.id('sX'), 'teste');
select pg_temp.como(pg_temp.id('uAud'));
select pg_temp.falha(format($c$select public.iniciar_apr('%s')$c$, pg_temp.id('apr')), 'auditor não inicia', 'Sem permissão');
select pg_temp.como(pg_temp.id('uProfB'));
select pg_temp.falha(format($c$select public.iniciar_apr('%s')$c$, pg_temp.id('apr')), 'Empresa B não inicia APR da A', 'Sem permissão');
select pg_temp.ok((select count(*) from public.aprs where organization_id = pg_temp.id('orgA')) = 0, 'Empresa B não vê APRs da A');
select pg_temp.ok(public.expirar_aprs(pg_temp.id('orgA')) = 0, 'Empresa B não expira APRs da A');
select pg_temp.como(pg_temp.id('uResp'));
select public.iniciar_apr(pg_temp.id('apr'));
select pg_temp.ok((select status::text = 'em_execucao' and started_by = pg_temp.id('uResp') and started_at is not null
  from public.aprs where id = pg_temp.id('apr')), 'Responsável inicia: em execução, com quem e quando');
select pg_temp.falha(format($c$select public.iniciar_apr('%s')$c$, pg_temp.id('apr')), 'não inicia duas vezes', 'aprovada');

/* ---------- Encerrar (entrega da tarefa) ---------- */
select pg_temp.falha(format($c$select public.deliver_apr('%s', true, true, '')$c$, pg_temp.id('apr')), 'encerrar exige quem recebeu', 'recebeu');
select public.deliver_apr(pg_temp.id('apr'), true, true, 'Turno B');
select pg_temp.ok((select status::text = 'encerrada' and ended_by = pg_temp.id('uResp') and ended_at is not null
  and end_reason = 'Tarefa entregue a Turno B' from public.aprs where id = pg_temp.id('apr')), 'encerrada com quem, quando e o motivo');
select pg_temp.falha(format($c$select public.cancelar_apr('%s', 'Engano')$c$, pg_temp.id('apr')), 'encerrada não é cancelada', 'já terminou');

/* ---------- Cancelar ---------- */
select pg_temp.como(pg_temp.id('uAud'));
select pg_temp.falha(format($c$select public.cancelar_apr('%s', 'Teste')$c$, pg_temp.id('apr3')), 'auditor não cancela', 'Sem permissão');
select pg_temp.como(pg_temp.id('uGest'));
select pg_temp.falha(format($c$select public.cancelar_apr('%s', ' ')$c$, pg_temp.id('apr3')), 'cancelar exige motivo', 'motivo');
select public.cancelar_apr(pg_temp.id('apr3'), 'Serviço adiado pela produção');
select pg_temp.ok((select status::text = 'cancelada' and ended_by = pg_temp.id('uGest') and end_reason = 'Serviço adiado pela produção'
  from public.aprs where id = pg_temp.id('apr3')), 'cancelada com quem, quando e o motivo');
select pg_temp.falha(format($c$update public.aprs set title = 'Outra' where id = '%s'$c$, pg_temp.id('apr3')),
  'cancelada não muda', 'fora do rascunho');
select pg_temp.admin();
select pg_temp.ok((select count(*) from public.audit_log where record_id = pg_temp.id('apr3') and new_data ->> 'status' = 'cancelada') = 1,
  'cancelamento fica no histórico (auditoria)');

/* ---------- Validade vencida ---------- */
select pg_temp.como(pg_temp.id('uProf'));
update public.aprs set window_start = now() - interval '9 hours' where id = pg_temp.id('apr2');
select pg_temp.como(pg_temp.id('uResp'));
select pg_temp.falha(format($c$select public.finalize_apr('%s')$c$, pg_temp.id('apr2')), 'início + validade já passados não finaliza', 'já passou');
select pg_temp.admin();
select set_config('ehs.apr_rpc', '1', true);
update public.aprs set status = 'aprovada', revision = 1, expires_at = now() - interval '1 minute' where id = pg_temp.id('apr2');
select set_config('ehs.apr_rpc', '', true);
select pg_temp.como(pg_temp.id('uResp'));
select pg_temp.falha(format($c$select public.iniciar_apr('%s')$c$, pg_temp.id('apr2')), 'APR vencida não inicia', 'expirou');
select pg_temp.falha(format($c$select public.deliver_apr('%s', true, true, 'X')$c$, pg_temp.id('apr2')), 'APR vencida não encerra', 'expirou');
select pg_temp.como(pg_temp.id('uAud'));
select pg_temp.ok(public.expirar_aprs(pg_temp.id('orgA')) = 0
  and (select status::text from public.aprs where id = pg_temp.id('apr2')) = 'aprovada', 'auditor só consulta: a tela não grava a expiração');
select pg_temp.como(pg_temp.id('uExec'));
select pg_temp.ok(public.expirar_aprs(pg_temp.id('orgA')) = 1, 'ao abrir a tela, a APR vencida é marcada');
select pg_temp.admin();
select pg_temp.ok((select status::text = 'expirada' and ended_at = expires_at and end_reason like 'Validade de % h vencida'
  from public.aprs where id = pg_temp.id('apr2')), 'expirada com a hora do vencimento e o motivo');
select pg_temp.como(pg_temp.id('uProf'));
select public.start_apr_revision(pg_temp.id('apr2'), 'Renovar para o dia seguinte',
  '{"escopo_local":{"resposta":false},"equipamento_equipe":{"resposta":false},"atividade_simultanea":{"resposta":false},"controle_nao_confirmado":{"resposta":false}}');
select pg_temp.ok((select status::text = 'rascunho' and expires_at is null and ended_at is null from public.aprs where id = pg_temp.id('apr2')),
  'APR expirada renova por nova versão (volta a rascunho, sem validade)');

/* ---------- Motivo do cancelamento ---------- */
select pg_temp.falha(format($c$select public.cancelar_apr('%s', 'x')$c$, pg_temp.id('apr4')), 'motivo curto demais é recusado', 'motivo');

/* ---------- Consulta pública (QR) ---------- */
select pg_temp.admin();
insert into public.apr_public_links (apr_id, organization_id, token) values (pg_temp.id('apr'), pg_temp.id('orgA'), pg_temp.id('sE'));
select pg_temp.ok(public.apr_public_view(pg_temp.id('sE')) ->> 'situacao' = 'encerrada', 'QR mostra a APR encerrada');
select pg_temp.ok(public.apr_public_view(pg_temp.id('sE')) #>> '{epis,cadastro,0,nome}' = 'Cinto paraquedista', 'QR mostra o EPI do cadastro');
update public.organizations set status = 'suspenso' where id = pg_temp.id('orgA');
select pg_temp.ok(public.apr_public_view(pg_temp.id('sE')) is null, 'empresa suspensa: o QR não mostra nada');

select '0057: todos os testes passaram' as resultado;
rollback;
