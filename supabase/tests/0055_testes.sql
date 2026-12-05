-- EHS One · testes do 0055 (PGR: matriz por empresa, situação do risco, revisões do inventário)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Só dados fictícios.
-- Resultado esperado: a última linha mostra "0055: todos os testes passaram".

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

-- Sessão SEM a verificação em duas etapas (aal1).
create function pg_temp.sem_mfa(u uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', u::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'aal', 'aal1')::text, true);
end $$;
grant execute on function pg_temp.sem_mfa(uuid) to authenticated;

-- Dados fictícios: Empresa Demo A e Empresa Demo B.
insert into ids values
  ('uDono', gen_random_uuid()), ('uProf', gen_random_uuid()), ('uGest', gen_random_uuid()), ('uTrab', gen_random_uuid()),
  ('uAud', gen_random_uuid()), ('uProfB', gen_random_uuid()),
  ('orgA', gen_random_uuid()), ('orgB', gen_random_uuid()), ('un', gen_random_uuid()), ('se', gen_random_uuid()),
  ('pr', gen_random_uuid()), ('at', gen_random_uuid()), ('r1', gen_random_uuid()), ('r2', gen_random_uuid()), ('fn', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@demo.local' from ids where k like 'u%';
insert into public.organizations (id, name, plan, status) values
  (pg_temp.id('orgA'), 'Empresa Demo A', 'profissional', 'ativo'), (pg_temp.id('orgB'), 'Empresa Demo B', 'profissional', 'ativo');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('uDono'), 'proprietario'), (pg_temp.id('orgA'), pg_temp.id('uProf'), 'admin_ehs'),
  (pg_temp.id('orgA'), pg_temp.id('uGest'), 'gestor'), (pg_temp.id('orgA'), pg_temp.id('uTrab'), 'trabalhador'),
  (pg_temp.id('orgA'), pg_temp.id('uAud'), 'auditor'), (pg_temp.id('orgB'), pg_temp.id('uProfB'), 'admin_ehs');
insert into public.units (id, organization_id, name) values (pg_temp.id('un'), pg_temp.id('orgA'), 'Unidade Demo');
insert into public.sectors (id, organization_id, unit_id, name) values (pg_temp.id('se'), pg_temp.id('orgA'), pg_temp.id('un'), 'Setor Demo');
insert into public.processes (id, organization_id, sector_id, name) values (pg_temp.id('pr'), pg_temp.id('orgA'), pg_temp.id('se'), 'Processo Demo');
insert into public.activities (id, organization_id, process_id, name) values (pg_temp.id('at'), pg_temp.id('orgA'), pg_temp.id('pr'), 'Atividade Demo');
insert into public.job_roles (id, organization_id, name) values (pg_temp.id('fn'), pg_temp.id('orgA'), 'Função Demo');

/* ---------- Matriz por empresa ---------- */
select pg_temp.ok(public.matriz_tamanho(pg_temp.id('orgA')) = 5, 'sem matriz configurada a empresa usa 5x5');
select pg_temp.ok((public.matriz_padrao(3::smallint)->>'size')::int = 3 and jsonb_array_length(public.matriz_padrao(4::smallint)->'bands') = 4,
  'matrizes padrão 3x3 e 4x4');

select pg_temp.como(pg_temp.id('uGest'));
insert into public.risks (id, organization_id, activity_id, risk_type, hazard, severity, probability, status, additional_controls)
  values (pg_temp.id('r1'), pg_temp.id('orgA'), pg_temp.id('at'), 'acidente', 'Queda de altura', 5, 4, 'ativo', 'Instalar guarda-corpo');
select pg_temp.ok((select matrix_size from public.risks where id = pg_temp.id('r1')) = 5, 'risco novo grava o tamanho da matriz (5)');
select pg_temp.ok((select level from public.risks where id = pg_temp.id('r1')) = 20, 'nível continua severidade x probabilidade');
select pg_temp.falha($$update public.risks set status = 'resolvido' where id = pg_temp.id('r1')$$, 'situação fora da lista é recusada', 'risks_status_check');
update public.risks set status = 'controlado' where id = pg_temp.id('r1');
select pg_temp.ok((select status from public.risks where id = pg_temp.id('r1')) = 'controlado', 'gestor muda a situação do risco');
select pg_temp.falha($$insert into public.risk_matrices (organization_id, size, severity_labels, probability_labels, bands)
  select pg_temp.id('orgA'), 3, array['a','b','c'], array['a','b','c'], '[{"nome":"Baixo","min":1},{"nome":"Alto","min":4}]'$$,
  'gestor não configura a matriz', 'row-level security');

select pg_temp.como(pg_temp.id('uProf'));
select pg_temp.falha($$insert into public.risk_matrices (organization_id, size, severity_labels, probability_labels, bands)
  select pg_temp.id('orgA'), 3, array['a','b'], array['a','b','c'], '[{"nome":"Baixo","min":1},{"nome":"Alto","min":4}]'$$,
  'nomes precisam ter o tamanho da matriz', 'Informe 3 nomes');
select pg_temp.falha($$insert into public.risk_matrices (organization_id, size, severity_labels, probability_labels, bands)
  select pg_temp.id('orgA'), 3, array['a','b','c'], array['a','b','c'], '[{"nome":"Baixo","min":1},{"nome":"Alto","min":12}]'$$,
  'faixa acima do nível máximo é recusada', 'vai até 9');
select pg_temp.falha($$insert into public.risk_matrices (organization_id, size, severity_labels, probability_labels, bands)
  select pg_temp.id('orgA'), 3, array['a','b','c'], array['a','b','c'], '[{"nome":"Baixo","min":1},{"nome":"Alto","min":1}]'$$,
  'faixas fora de ordem são recusadas', 'ordem crescente');
select pg_temp.falha($$insert into public.risk_matrices (organization_id, size, severity_labels, probability_labels, bands)
  select pg_temp.id('orgA'), 6, array['a','b','c','d','e','f'], array['a','b','c','d','e','f'], '[{"nome":"Baixo","min":1},{"nome":"Alto","min":4}]'$$,
  'só 3x3, 4x4 ou 5x5', 'risk_matrices_size_check');
insert into public.risk_matrices (organization_id, size, severity_labels, probability_labels, bands)
  select pg_temp.id('orgA'), 3, array['Leve','Moderada','Grave'], array['Improvável','Possível','Provável'],
  '[{"nome":"Baixo","min":1},{"nome":"Médio","min":3},{"nome":"Alto","min":6}]';
select pg_temp.ok(public.matriz_tamanho(pg_temp.id('orgA')) = 3, 'Profissional EHS troca a matriz para 3x3');
select pg_temp.ok((select count(*) from public.audit_log where table_name = 'risk_matrices' and organization_id = pg_temp.id('orgA')) = 1,
  'troca da matriz fica no histórico');
select pg_temp.ok((select matrix_size from public.risks where id = pg_temp.id('r1')) = 5, 'risco antigo fica marcado para reavaliar (5 <> 3)');
update public.risks set additional_controls = 'Guarda-corpo e linha de vida' where id = pg_temp.id('r1');
select pg_temp.ok((select matrix_size from public.risks where id = pg_temp.id('r1')) = 5, 'editar só o texto não apaga o "Reavaliar"');
select pg_temp.falha($$update public.risks set severity = 4, probability = 2 where id = pg_temp.id('r1')$$,
  'reavaliar com valor acima da matriz 3x3 é recusado', 'use severidade e probabilidade de 1 a 3');
update public.risks set severity = 3, probability = 2, matrix_size = 3 where id = pg_temp.id('r1');
select pg_temp.ok((select matrix_size from public.risks where id = pg_temp.id('r1')) = 3, 'risco reavaliado na matriz 3x3');
select pg_temp.falha($$insert into public.risks (organization_id, activity_id, risk_type, hazard, severity, probability)
  values (pg_temp.id('orgA'), pg_temp.id('at'), 'fisico', 'Ruído', 4, 1)$$, 'risco novo acima da matriz 3x3 é recusado', 'de 1 a 3');
insert into public.risks (id, organization_id, activity_id, risk_type, hazard, severity, probability)
  values (pg_temp.id('r2'), pg_temp.id('orgA'), pg_temp.id('at'), 'fisico', 'Ruído', 2, 3);
insert into public.risk_job_roles (risk_id, job_role_id, organization_id) values (pg_temp.id('r2'), pg_temp.id('fn'), pg_temp.id('orgA'));
insert into public.actions (organization_id, origin, origin_ref, problem, action, due_date)
  values (pg_temp.id('orgA'), 'pgr', pg_temp.id('r2'), 'Ruído acima do limite', 'Enclausurar compressor', current_date + 30);

/* ---------- Sem MFA e Auditor ---------- */
select pg_temp.sem_mfa(pg_temp.id('uProf'));
select pg_temp.falha($$update public.risk_matrices set size = 4, severity_labels = array['a','b','c','d'], probability_labels = array['a','b','c','d']
  where organization_id = pg_temp.id('orgA')$$, 'administrador sem MFA não muda a matriz', 'verificação em duas etapas');
select pg_temp.falha($$select public.publicar_revisao_pgr(pg_temp.id('orgA'), 'Teste')$$, 'administrador sem MFA não publica revisão', 'verificação em duas etapas');
select pg_temp.como(pg_temp.id('uAud'));
select pg_temp.ok((select count(*) from public.risk_matrices) = 1, 'Auditor vê a matriz');
select pg_temp.falha($$select public.publicar_revisao_pgr(pg_temp.id('orgA'), 'Teste')$$, 'Auditor não publica revisão', 'Só o Proprietário');

/* ---------- Revisões do inventário ---------- */
select pg_temp.como(pg_temp.id('uGest'));
select pg_temp.falha($$select public.publicar_revisao_pgr(pg_temp.id('orgA'), 'Teste')$$, 'gestor não publica revisão', 'Só o Proprietário');
select pg_temp.falha($$insert into public.pgr_revisions (organization_id, number, reason, snapshot) values (pg_temp.id('orgA'), 9, 'x', '{}')$$,
  'ninguém grava revisão direto na tabela', 'permission denied');
select pg_temp.como(pg_temp.id('uDono'));
select pg_temp.falha($$select public.publicar_revisao_pgr(pg_temp.id('orgA'), '  ')$$, 'revisão exige motivo', 'motivo');
select pg_temp.ok(public.publicar_revisao_pgr(pg_temp.id('orgA'), 'Emissão inicial') = 1, 'Proprietário publica a Rev. 01');
select pg_temp.como(pg_temp.id('uProf'));
select pg_temp.ok(public.publicar_revisao_pgr(pg_temp.id('orgA'), 'Inclusão do ruído') = 2, 'Profissional EHS publica a Rev. 02');
select pg_temp.ok((select risk_count from public.pgr_revisions where number = 2) = 2, 'revisão guarda os 2 riscos');
select pg_temp.ok((select snapshot->'matriz'->>'size' from public.pgr_revisions where number = 2) = '3', 'revisão guarda a matriz usada');
select pg_temp.ok((select r->'funcoes'->>0 from public.pgr_revisions, jsonb_array_elements(snapshot->'riscos') r where number = 2 and r->>'perigo' = 'Ruído') = 'Função Demo',
  'revisão guarda as funções expostas');
select pg_temp.ok((select r->'acoes'->0->>'acao' from public.pgr_revisions, jsonb_array_elements(snapshot->'riscos') r where number = 2 and r->>'perigo' = 'Ruído') = 'Enclausurar compressor',
  'revisão guarda as ações do risco');
select pg_temp.ok((select r->>'controles_adicionais' from public.pgr_revisions, jsonb_array_elements(snapshot->'riscos') r where number = 2 and r->>'perigo' = 'Queda de altura') = 'Guarda-corpo e linha de vida',
  'revisão guarda os controles adicionais');
update public.risks set hazard = 'Queda de altura (telhado)' where id = pg_temp.id('r1');
select pg_temp.ok((select r->>'perigo' from public.pgr_revisions, jsonb_array_elements(snapshot->'riscos') r where number = 2 and r->>'id' = pg_temp.id('r1')::text) = 'Queda de altura',
  'mudar o risco depois não altera a revisão publicada');
select pg_temp.falha($$update public.pgr_revisions set reason = 'mudado' where number = 1$$, 'usuário não altera revisão publicada', 'permission denied');
select pg_temp.admin();
select pg_temp.falha($$update public.pgr_revisions set reason = 'mudado' where number = 1$$, 'nem pelo banco a revisão é alterada', 'não pode ser alterada');
select pg_temp.falha($$delete from public.pgr_revisions where number = 1$$, 'nem pelo banco a revisão é apagada', 'não pode ser alterada');
select pg_temp.como(pg_temp.id('uTrab'));
select pg_temp.ok((select count(*) from public.pgr_revisions) = 0, 'trabalhador não vê as revisões');
select pg_temp.como(pg_temp.id('uAud'));
select pg_temp.ok((select count(*) from public.pgr_revisions) = 2, 'Auditor vê as revisões');

/* ---------- Empresa A x Empresa B ---------- */
select pg_temp.como(pg_temp.id('uProfB'));
select pg_temp.ok((select count(*) from public.risk_matrices) = 0, 'Empresa B não vê a matriz da A');
select pg_temp.ok((select count(*) from public.pgr_revisions) = 0, 'Empresa B não vê as revisões da A');
select pg_temp.falha($$select public.publicar_revisao_pgr(pg_temp.id('orgA'), 'invasão')$$, 'Empresa B não publica revisão na A', 'Só o Proprietário');
select pg_temp.falha($$insert into public.risk_matrices (organization_id, size, severity_labels, probability_labels, bands)
  select pg_temp.id('orgA'), 5, array['a','b','c','d','e'], array['a','b','c','d','e'], '[{"nome":"Baixo","min":1},{"nome":"Alto","min":4}]'$$,
  'Empresa B não grava matriz na A', 'row-level security');
update public.risk_matrices set size = 5 where organization_id = pg_temp.id('orgA');
select pg_temp.admin();
select pg_temp.ok(public.matriz_tamanho(pg_temp.id('orgA')) = 3, 'matriz da A continua 3x3');

/* ---------- Empresa suspensa ---------- */
update public.organizations set status = 'suspenso' where id = pg_temp.id('orgA');
select pg_temp.como(pg_temp.id('uProf'));
select pg_temp.falha($$select public.publicar_revisao_pgr(pg_temp.id('orgA'), 'Teste')$$, 'empresa suspensa não publica revisão', 'suspensa');

select pg_temp.admin();
select '0055: todos os testes passaram' as resultado;
rollback;
