-- EHS One · testes do 0061 (V1 Etapa 12: indicadores)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Dados fictícios: Empresa Demo A e Empresa Demo B.
-- Resultado esperado: a última linha mostra "0061: todos os testes passaram".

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
  ('uProf', gen_random_uuid()), ('uExec', gen_random_uuid()), ('uAud', gen_random_uuid()), ('uTrab', gen_random_uuid()),
  ('uProfB', gen_random_uuid()), ('orgA', gen_random_uuid()), ('orgB', gen_random_uuid()),
  ('un1', gen_random_uuid()), ('un2', gen_random_uuid()), ('se1', gen_random_uuid()), ('se2', gen_random_uuid()), ('unB', gen_random_uuid()),
  ('wk', gen_random_uuid()), ('pr', gen_random_uuid()), ('at', gen_random_uuid()), ('apr', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@demo.local' from ids where k like 'u%' and k not like 'un%';
insert into public.organizations (id, name, plan, status) values
  (pg_temp.id('orgA'), 'Empresa Demo A', 'profissional', 'ativo'), (pg_temp.id('orgB'), 'Empresa Demo B', 'profissional', 'ativo');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('uProf'), 'admin_ehs'), (pg_temp.id('orgA'), pg_temp.id('uExec'), 'executivo'),
  (pg_temp.id('orgA'), pg_temp.id('uAud'), 'auditor'), (pg_temp.id('orgA'), pg_temp.id('uTrab'), 'trabalhador'),
  (pg_temp.id('orgB'), pg_temp.id('uProfB'), 'admin_ehs');
insert into public.units (id, organization_id, name) values
  (pg_temp.id('un1'), pg_temp.id('orgA'), 'Unidade Norte'), (pg_temp.id('un2'), pg_temp.id('orgA'), 'Unidade Sul'),
  (pg_temp.id('unB'), pg_temp.id('orgB'), 'Unidade B');
insert into public.sectors (id, organization_id, unit_id, name) values
  (pg_temp.id('se1'), pg_temp.id('orgA'), pg_temp.id('un1'), 'Manutenção'), (pg_temp.id('se2'), pg_temp.id('orgA'), pg_temp.id('un2'), 'Expedição');
insert into public.workers (id, organization_id, full_name, sector_id) values (pg_temp.id('wk'), pg_temp.id('orgA'), 'Trabalhador Demo', pg_temp.id('se1'));

-- Dados do ano corrente, gravados pelo banco
create temp table ano as select extract(year from now() at time zone 'America/Sao_Paulo')::int as a;
grant select on ano to authenticated;
insert into public.events (organization_id, kind, status, occurred_at, sector_id, description, lost_days, debited_days, investigation_due) values
  (pg_temp.id('orgA'), 'acidente_com_afastamento', 'em_investigacao', make_date((select a from ano), 1, 10), pg_temp.id('se1'), 'Corte na mão', 10, 0, current_date - 3),
  (pg_temp.id('orgA'), 'acidente_sem_afastamento', 'concluido', make_date((select a from ano), 1, 12), pg_temp.id('se2'), 'Torção', 0, 0, null),
  (pg_temp.id('orgA'), 'desvio_seguranca', 'relatado', make_date((select a from ano), 1, 15), pg_temp.id('se1'), 'Sem luva', null, null, null),
  (pg_temp.id('orgA'), 'quase_acidente', 'cancelado', make_date((select a from ano), 1, 16), pg_temp.id('se1'), 'Cancelado', null, null, null),
  (pg_temp.id('orgB'), 'acidente_com_afastamento', 'concluido', make_date((select a from ano), 1, 10), null, 'Da empresa B', 99, 0, null);
-- O banco cria todo evento como "relatado" e calcula o prazo: a situação de teste é gravada sem os gatilhos.
set local session_replication_role = replica;
update public.events e set status = x.st::public.event_status, investigation_due = x.prazo
  from (values ('Corte na mão', 'em_investigacao', current_date - 3), ('Torção', 'concluido', null::date),
               ('Sem luva', 'relatado', current_date + 5), ('Cancelado', 'cancelado', null), ('Da empresa B', 'concluido', null)) as x(d, st, prazo)
  where e.description = x.d;
set local session_replication_role = origin;
insert into public.ppe_items (organization_id, name, ca_number, ca_valid_until, stock, min_stock) values
  (pg_temp.id('orgA'), 'Luva Demo', '99901', current_date - 1, 0, null),
  (pg_temp.id('orgA'), 'Óculos Demo', '99902', current_date + 10, 5, 10),
  (pg_temp.id('orgA'), 'Capacete Demo', '99903', current_date + 400, 50, 10);
insert into public.ppe_deliveries (organization_id, ppe_item_id, worker_id, delivered_on, quantity, reason)
  select pg_temp.id('orgA'), id, pg_temp.id('wk'), current_date, 2, 'primeira' from public.ppe_items where name = 'Capacete Demo' and organization_id = pg_temp.id('orgA');
insert into public.processes (id, organization_id, sector_id, name) values (pg_temp.id('pr'), pg_temp.id('orgA'), pg_temp.id('se1'), 'Manutenção mecânica');
insert into public.activities (id, organization_id, process_id, name) values (pg_temp.id('at'), pg_temp.id('orgA'), pg_temp.id('pr'), 'Troca de correia');
insert into public.risks (organization_id, activity_id, risk_type, hazard, severity, probability, matrix_size, status) values
  (pg_temp.id('orgA'), pg_temp.id('at'), 'acidente', 'Prensamento', 5, 4, 5, 'ativo'),
  (pg_temp.id('orgA'), pg_temp.id('at'), 'fisico', 'Ruído', 1, 3, 5, 'ativo'),
  (pg_temp.id('orgA'), pg_temp.id('at'), 'ergonomico', 'Postura', 2, 2, 3, 'ativo'),
  (pg_temp.id('orgA'), pg_temp.id('at'), 'quimico', 'Graxa', 2, 2, 5, 'eliminado');
-- Risco avaliado numa matriz 3x3 antiga (o banco grava o tamanho atual na criação).
set local session_replication_role = replica;
update public.risks set matrix_size = 3 where hazard = 'Postura' and organization_id = pg_temp.id('orgA');
set local session_replication_role = origin;
insert into public.aprs (id, organization_id, number, title, sector_id, planned_on, status, expires_at) values
  (pg_temp.id('apr'), pg_temp.id('orgA'), 901, 'Troca de correia', pg_temp.id('se1'), current_date, 'em_execucao', now() + interval '5 hours');
insert into public.aprs (organization_id, number, title, sector_id, planned_on, status, expires_at) values
  (pg_temp.id('orgA'), 902, 'Pintura', pg_temp.id('se2'), current_date, 'aprovada', now() - interval '1 hour');
insert into public.work_permits (organization_id, number, kind, apr_id, sector_id, description, valid_from, valid_until, status) values
  (pg_temp.id('orgA'), 901, 'altura', pg_temp.id('apr'), pg_temp.id('se1'), 'Telhado', now(), now() + interval '4 hours', 'liberada'),
  (pg_temp.id('orgA'), 902, 'quente', pg_temp.id('apr'), pg_temp.id('se1'), 'Solda', now() - interval '3 hours', now() - interval '1 hour', 'liberada');
-- APR e PT: o banco grava situação e validade pelo fluxo; aqui elas são postas direto, sem os gatilhos.
set local session_replication_role = replica;
update public.aprs set expires_at = case number when 901 then now() + interval '5 hours' else now() - interval '1 hour' end
  where organization_id = pg_temp.id('orgA');
update public.aprs set status = 'em_execucao' where organization_id = pg_temp.id('orgA') and number = 901;
update public.work_permits set status = 'liberada' where organization_id = pg_temp.id('orgA');
set local session_replication_role = origin;
select set_config('ehs.acao_rpc', '1', true);
insert into public.actions (organization_id, origin, problem, action, due_date, due_original, status, closed_at, due_changes, efficacy_result, efficacy_checked_at) values
  (pg_temp.id('orgA'), 'pgr', 'p1', 'atrasada', current_date - 2, current_date - 2, 'em_andamento', null, 1, null, null),
  (pg_temp.id('orgA'), 'ocorrencia', 'p2', 'no prazo', current_date + 5, current_date + 5, 'concluida', now(), 0, 'eficaz', now()),
  (pg_temp.id('orgA'), 'inspecao', 'p3', 'fora do prazo', current_date - 1, current_date - 1, 'concluida', now(), 0, null, null),
  (pg_temp.id('orgA'), 'pgr', 'p4', 'validando', current_date + 1, current_date + 1, 'aguardando_validacao', null, 0, null, null);
select set_config('ehs.acao_rpc', '', true);

/* ---------- Horas trabalhadas ---------- */
select pg_temp.como(pg_temp.id('uProf'));
insert into public.hht_records (organization_id, month, workers_count, hours_worked) values (pg_temp.id('orgA'), make_date((select a from ano), 1, 1), 50, 100000);
insert into public.hht_records (organization_id, month, unit_id, workers_count, hours_worked) values (pg_temp.id('orgA'), make_date((select a from ano), 1, 1), pg_temp.id('un1'), 20, 40000);
select pg_temp.falha(format($c$insert into public.hht_records (organization_id, month, workers_count, hours_worked) values ('%s', make_date(%s, 1, 1), 1, 1)$c$,
  pg_temp.id('orgA'), (select a from ano)), 'mesmo mês e unidade não se repete', 'duplicate');
select pg_temp.falha(format($c$insert into public.hht_records (organization_id, month, unit_id, workers_count, hours_worked) values ('%s', make_date(%s, 2, 1), '%s', 1, 1)$c$,
  pg_temp.id('orgA'), (select a from ano), pg_temp.id('unB')), 'unidade de outra empresa é recusada', 'outra empresa');
select pg_temp.falha(format($c$insert into public.hht_records (organization_id, month, workers_count, hours_worked) values ('%s', make_date(%s, 2, 15), 1, 1)$c$,
  pg_temp.id('orgA'), (select a from ano)), 'mês precisa ser o dia 1', 'check');
select pg_temp.como(pg_temp.id('uProfB'));
select pg_temp.falha(format($c$insert into public.hht_records (organization_id, month, workers_count, hours_worked) values ('%s', make_date(%s, 3, 1), 1, 1)$c$,
  pg_temp.id('orgA'), (select a from ano)), 'empresa B não lança horas na empresa A', 'row-level');
select pg_temp.ok((select count(*) = 0 from public.hht_records where organization_id = pg_temp.id('orgA')), 'empresa B não lê as horas da empresa A');
select pg_temp.como(pg_temp.id('uAud'));
select pg_temp.falha(format($c$insert into public.hht_records (organization_id, month, workers_count, hours_worked) values ('%s', make_date(%s, 4, 1), 1, 1)$c$,
  pg_temp.id('orgA'), (select a from ano)), 'auditor não lança horas');
select pg_temp.ok((select count(*) = 2 from public.hht_records where organization_id = pg_temp.id('orgA')), 'auditor lê as horas');
select pg_temp.como(pg_temp.id('uExec'));
select pg_temp.falha(format($c$insert into public.hht_records (organization_id, month, workers_count, hours_worked) values ('%s', make_date(%s, 5, 1), 1, 1)$c$,
  pg_temp.id('orgA'), (select a from ano)), 'executivo não lança horas', 'row-level');

/* ---------- Painel ---------- */
create temp table r (k text primary key, j jsonb);
grant select, insert, delete on r to authenticated;
insert into r select 'exec', public.painel_indicadores(pg_temp.id('orgA'), (select a from ano));
select pg_temp.ok((select (j -> 'meses' -> 0 ->> 'hht')::numeric = 100000 from r where k = 'exec'), 'horas da empresa toda (o lançamento geral vale sobre as unidades)');
select pg_temp.ok((select (j -> 'meses' -> 0 ->> 'comLesao')::int = 2 and (j -> 'meses' -> 0 ->> 'comAfastamento')::int = 1
  and (j -> 'meses' -> 0 ->> 'dias')::int = 10 and (j -> 'meses' -> 0 ->> 'desvios')::int = 1 from r where k = 'exec'),
  'acidentes, dias e desvios do mês (cancelado e empresa B fora)');
select pg_temp.ok((select (j -> 'eventos' ->> 'abertos')::int = 2 and (j -> 'eventos' ->> 'investigacaoAtrasada')::int = 1 from r where k = 'exec'),
  'eventos abertos e investigação atrasada');
select pg_temp.ok((select (j -> 'acoes' ->> 'abertas')::int = 2 and (j -> 'acoes' ->> 'atrasadas')::int = 1 and (j -> 'acoes' ->> 'aguardandoValidacao')::int = 1
  and (j -> 'acoes' ->> 'reprogramadas')::int = 1 and (j -> 'acoes' ->> 'concluidasNoAno')::int = 2 and (j -> 'acoes' ->> 'noPrazo')::int = 1
  and (j -> 'acoes' ->> 'eficazes')::int = 1 and (j -> 'acoes' ->> 'eficaciaPendente')::int = 1 and (j -> 'acoes' -> 'porOrigem' ->> 'pgr')::int = 2 from r where k = 'exec'),
  'ações: abertas, atrasadas, validação, reprogramadas, no prazo, eficácia e origem');
select pg_temp.ok((select (j -> 'pgr' ->> 'total')::int = 3 and (j -> 'pgr' ->> 'reavaliar')::int = 1
  and j -> 'pgr' -> 'porFaixa' = '[{"n": 1, "nome": "Baixo"}, {"n": 0, "nome": "Moderado"}, {"n": 0, "nome": "Alto"}, {"n": 1, "nome": "Crítico"}]'::jsonb from r where k = 'exec'),
  'PGR: riscos por faixa da matriz 5x5 padrão, a reavaliar e eliminado fora');
select pg_temp.ok((select (j -> 'aprPt' ->> 'aprAno')::int = 2 and (j -> 'aprPt' -> 'aprPorSituacao' ->> 'expirada')::int = 1
  and (j -> 'aprPt' ->> 'aprEmExecucao')::int = 1 and (j -> 'aprPt' ->> 'ptLiberadas')::int = 1
  and (j -> 'aprPt' -> 'ptPorSituacao' ->> 'expirada')::int = 1 from r where k = 'exec'),
  'APR e PT: do ano, em execução, liberadas e vencidas contadas como expiradas');
select pg_temp.ok((select (j -> 'epi' ->> 'itens')::int = 3 and (j -> 'epi' ->> 'caVencido')::int = 1 and (j -> 'epi' ->> 'caVence30')::int = 1
  and (j -> 'epi' ->> 'estoqueBaixo')::int = 2 and (j -> 'epi' ->> 'unidadesAno')::int = 2 from r where k = 'exec'),
  'EPI: CA vencido, a vencer, estoque baixo e entregas');
select pg_temp.ok((select j -> 'inspecoes' is not null and j ->> 'versao' = '61' from r where k = 'exec'), 'checklists no painel do executivo');

insert into r select 'unidade', public.painel_indicadores(pg_temp.id('orgA'), (select a from ano), pg_temp.id('un1'), null);
select pg_temp.ok((select (j -> 'meses' -> 0 ->> 'hht')::numeric = 40000 and (j -> 'meses' -> 0 ->> 'comLesao')::int = 1
  and (j -> 'aprPt' ->> 'aprAno')::int = 1 and (j -> 'pgr' ->> 'total')::int = 3 from r where k = 'unidade'), 'filtro por unidade: horas, acidentes, APR e PGR da unidade');
insert into r select 'setor', public.painel_indicadores(pg_temp.id('orgA'), (select a from ano), null, pg_temp.id('se2'));
select pg_temp.ok((select j -> 'meses' -> 0 -> 'hht' = 'null'::jsonb and (j -> 'meses' -> 0 ->> 'comLesao')::int = 1
  and (j -> 'pgr' ->> 'total')::int = 0 and (j -> 'epi' ->> 'entregasAno')::int = 0 from r where k = 'setor'), 'filtro por setor: sem horas (sem taxa), só o setor');

select pg_temp.como(pg_temp.id('uAud'));
select pg_temp.ok(public.painel_indicadores(pg_temp.id('orgA'), (select a from ano)) is not null, 'auditor lê o painel');
select pg_temp.ok(public.painel_filtros(pg_temp.id('orgA')) -> 'unidades' is not null, 'auditor lê os filtros');
select pg_temp.como(pg_temp.id('uTrab'));
select pg_temp.falha(format('select public.painel_indicadores(%L, 2026)', pg_temp.id('orgA')), 'trabalhador não vê o painel', 'Sem acesso');
select pg_temp.ok(public.painel_filtros(pg_temp.id('orgA')) is null, 'trabalhador não vê os filtros');
select pg_temp.como(pg_temp.id('uProfB'));
select pg_temp.falha(format('select public.painel_indicadores(%L, 2026)', pg_temp.id('orgA')), 'empresa B não vê o painel da empresa A', 'Sem acesso');
select pg_temp.ok((select (public.painel_indicadores(pg_temp.id('orgB'), (select a from ano)) -> 'meses' -> 0 ->> 'dias')::int = 99), 'empresa B vê só os próprios números');

/* ---------- Módulos e situação da empresa ---------- */
select pg_temp.admin();
insert into public.organization_modules (organization_id, module_code, enabled) values (pg_temp.id('orgA'), 'epi', false);
select pg_temp.como(pg_temp.id('uExec'));
select pg_temp.ok((select j -> 'epi' = 'null'::jsonb and j -> 'acoes' <> 'null'::jsonb
  from (select public.painel_indicadores(pg_temp.id('orgA'), (select a from ano)) as j) x), 'sem o módulo EPI, o bloco de EPI some');
select pg_temp.admin();
update public.organizations set status = 'suspenso' where id = pg_temp.id('orgA');
select pg_temp.como(pg_temp.id('uProf'));
select pg_temp.falha(format('select public.painel_indicadores(%L, 2026)', pg_temp.id('orgA')), 'empresa suspensa não vê o painel', 'Sem acesso');
select pg_temp.falha(format($c$insert into public.hht_records (organization_id, month, workers_count, hours_worked) values ('%s', make_date(%s, 6, 1), 1, 1)$c$,
  pg_temp.id('orgA'), (select a from ano)), 'empresa suspensa não lança horas');

select pg_temp.admin();
select '0061: todos os testes passaram' as resultado;
rollback;
