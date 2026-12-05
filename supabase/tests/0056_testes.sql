-- EHS One · testes do 0056 (EPI: catálogo de CAs, entrega, devolução, estoque, EPI x risco)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Só dados fictícios.
-- Resultado esperado: a última linha mostra "0056: todos os testes passaram".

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

-- Dados fictícios: Empresa Demo A, Empresa Demo B e um administrador da plataforma.
insert into ids values
  ('uPlat', gen_random_uuid()), ('uProf', gen_random_uuid()), ('uGest', gen_random_uuid()), ('uTrab', gen_random_uuid()),
  ('uAud', gen_random_uuid()), ('uProfB', gen_random_uuid()),
  ('orgA', gen_random_uuid()), ('orgB', gen_random_uuid()), ('wA', gen_random_uuid()), ('wA2', gen_random_uuid()),
  ('epi', gen_random_uuid()), ('epiV', gen_random_uuid()), ('epiB', gen_random_uuid()), ('e1', gen_random_uuid()), ('e2', gen_random_uuid()),
  ('un', gen_random_uuid()), ('se', gen_random_uuid()), ('pr', gen_random_uuid()), ('at', gen_random_uuid()), ('r1', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@demo.local' from ids where k like 'u%';
insert into public.platform_admins (user_id) values (pg_temp.id('uPlat'));
insert into public.organizations (id, name, plan, status) values
  (pg_temp.id('orgA'), 'Empresa Demo A', 'profissional', 'ativo'), (pg_temp.id('orgB'), 'Empresa Demo B', 'profissional', 'ativo');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('uProf'), 'admin_ehs'), (pg_temp.id('orgA'), pg_temp.id('uGest'), 'gestor'),
  (pg_temp.id('orgA'), pg_temp.id('uTrab'), 'trabalhador'), (pg_temp.id('orgA'), pg_temp.id('uAud'), 'auditor'),
  (pg_temp.id('orgB'), pg_temp.id('uProfB'), 'admin_ehs');
insert into public.workers (id, organization_id, full_name, user_id) values
  (pg_temp.id('wA'), pg_temp.id('orgA'), 'Pessoa Demo Um', pg_temp.id('uTrab')), (pg_temp.id('wA2'), pg_temp.id('orgA'), 'Pessoa Demo Dois', null);
insert into public.units (id, organization_id, name) values (pg_temp.id('un'), pg_temp.id('orgA'), 'Unidade Demo');
insert into public.sectors (id, organization_id, unit_id, name) values (pg_temp.id('se'), pg_temp.id('orgA'), pg_temp.id('un'), 'Setor Demo');
insert into public.processes (id, organization_id, sector_id, name) values (pg_temp.id('pr'), pg_temp.id('orgA'), pg_temp.id('se'), 'Processo Demo');
insert into public.activities (id, organization_id, process_id, name) values (pg_temp.id('at'), pg_temp.id('orgA'), pg_temp.id('pr'), 'Atividade Demo');
insert into public.risks (id, organization_id, activity_id, risk_type, hazard, severity, probability)
  values (pg_temp.id('r1'), pg_temp.id('orgA'), pg_temp.id('at'), 'fisico', 'Ruído', 3, 4);

/* ---------- Catálogo de CAs ---------- */
select pg_temp.como(pg_temp.id('uProf'));
select pg_temp.falha($$select public.importar_cas('[{"ca":"900001","validade":"2030-01-01","situacao":"VÁLIDO","equipamento":"PROTETOR AUDITIVO"}]')$$,
  'empresa não carrega a base de CAs', 'Só a equipe EHS One');
select pg_temp.sem_mfa(pg_temp.id('uPlat'));
select pg_temp.falha($$select public.importar_cas('[{"ca":"900001"}]')$$, 'equipe EHS One sem MFA não carrega', 'verificação em duas etapas');
select pg_temp.como(pg_temp.id('uPlat'));
select pg_temp.ok(public.importar_cas('[
  {"ca":"900001","validade":"2030-01-01","situacao":"VÁLIDO","fabricante":"Fabricante Demo","equipamento":"PROTETOR AUDITIVO","aprovado":"Proteção auditiva"},
  {"ca":"900002","validade":"2020-01-01","situacao":"VENCIDO","equipamento":"LUVA"},
  {"ca":"900003","validade":"2030-01-01","situacao":"CANCELADO","equipamento":"ÓCULOS"},
  {"ca":"abc","equipamento":"inválido"}]') = 3, 'equipe EHS One carrega 3 CAs (número inválido ignorado)');
select pg_temp.falha($$select public.importar_cas((select jsonb_agg(jsonb_build_object('ca', g::text)) from generate_series(1, 1001) g))$$,
  'lote acima de 1000 é recusado', '1 a 1000');
select pg_temp.como(pg_temp.id('uTrab'));
select pg_temp.ok((select count(*) from public.ca_catalog where ca like '9000%') = 3, 'qualquer usuário consulta o catálogo');
select pg_temp.falha($$insert into public.ca_catalog (ca) values ('900009')$$, 'ninguém grava no catálogo direto', 'permission denied');
select pg_temp.ok(public.ca_situacao('900001', null) = 'valido' and public.ca_situacao('900002', '2031-01-01') = 'vencido'
  and public.ca_situacao('900003', null) = 'cancelado' and public.ca_situacao('', null) = 'sem_ca'
  and public.ca_situacao('123456', current_date + 10) = 'vence_30', 'situação do CA (catálogo primeiro, depois a validade do EPI)');

/* ---------- Cadastro e estoque ---------- */
select pg_temp.como(pg_temp.id('uGest'));
insert into public.ppe_items (id, organization_id, name, ca_number, ca_valid_until, stock, replacement_days, category, purpose)
  values (pg_temp.id('epi'), pg_temp.id('orgA'), 'Protetor auricular', '900001', '2029-01-01', 10, 90, 'auditiva', 'Proteção auditiva');
insert into public.ppe_items (id, organization_id, name, ca_number, stock) values (pg_temp.id('epiV'), pg_temp.id('orgA'), 'Luva vencida', '900002', 5);
select pg_temp.ok((select count(*) from public.ppe_stock_moves where ppe_item_id = pg_temp.id('epi') and kind = 'entrada' and quantity = 10) = 1,
  'estoque inicial vira movimento de entrada');
select pg_temp.falha($$update public.ppe_items set category = 'pernas' where id = pg_temp.id('epi')$$, 'categoria fora da NR-6 é recusada', 'category_check');
select pg_temp.ok(public.movimentar_estoque(pg_temp.id('epi'), 5, 'Compra NF 123') = 15, 'entrada de estoque');
select pg_temp.falha($$select public.movimentar_estoque(pg_temp.id('epi'), -2, '')$$, 'baixa sem motivo é recusada', 'motivo');
select pg_temp.falha($$select public.movimentar_estoque(pg_temp.id('epi'), -50, 'Perda')$$, 'estoque não fica negativo', 'negativo');
select pg_temp.ok(public.movimentar_estoque(pg_temp.id('epi'), -1, 'Avariado no almoxarifado') = 14, 'baixa com motivo');
select pg_temp.ok((select reason from public.ppe_stock_moves where ppe_item_id = pg_temp.id('epi') and kind = 'ajuste') = 'Avariado no almoxarifado'
  and (select created_by from public.ppe_stock_moves where ppe_item_id = pg_temp.id('epi') and kind = 'ajuste') = pg_temp.id('uGest'),
  'movimento guarda motivo e quem fez');
select pg_temp.falha($$insert into public.ppe_stock_moves (organization_id, ppe_item_id, kind, quantity, balance) values (pg_temp.id('orgA'), pg_temp.id('epi'), 'entrada', 1, 1)$$,
  'ninguém grava movimento direto', 'permission denied');

/* ---------- Entrega ---------- */
insert into public.ppe_deliveries (id, organization_id, ppe_item_id, worker_id, delivered_on, quantity, size)
  values (pg_temp.id('e1'), pg_temp.id('orgA'), pg_temp.id('epi'), pg_temp.id('wA'), current_date, 2, 'M');
select pg_temp.ok((select use_until from public.ppe_deliveries where id = pg_temp.id('e1')) = current_date + 90, '"usar até" = entrega + prazo de troca');
select pg_temp.ok((select stock from public.ppe_items where id = pg_temp.id('epi')) = 12
  and exists (select 1 from public.ppe_stock_moves where ppe_item_id = pg_temp.id('epi') and kind = 'entrega' and quantity = -2), 'entrega baixa o estoque e vira movimento');
select pg_temp.ok((select ca_status from public.ppe_deliveries where id = pg_temp.id('e1')) = 'valido', 'entrega guarda a situação do CA no dia (válido)');
insert into public.ppe_deliveries (organization_id, ppe_item_id, worker_id, delivered_on, quantity)
  values (pg_temp.id('orgA'), pg_temp.id('epiV'), pg_temp.id('wA'), current_date, 1);
select pg_temp.ok((select ca_status from public.ppe_deliveries where ppe_item_id = pg_temp.id('epiV')) = 'vencido', 'CA vencido não bloqueia a entrega e fica registrado');
update public.ppe_items set ca_number = '900003' where id = pg_temp.id('epiV');
insert into public.ppe_deliveries (organization_id, ppe_item_id, worker_id, delivered_on, quantity)
  values (pg_temp.id('orgA'), pg_temp.id('epiV'), pg_temp.id('wA'), current_date, 1);
select pg_temp.ok((select count(*) from public.ppe_deliveries where ppe_item_id = pg_temp.id('epiV') and ca_status = 'cancelado') = 1, 'CA cancelado também entrega, com registro');

/* ---------- Devolução e substituição ---------- */
select pg_temp.falha($$select public.devolver_epi(pg_temp.id('e1'), current_date, 'sumiu', true)$$, 'motivo fora da lista é recusado', 'motivo');
select pg_temp.falha($$select public.devolver_epi(pg_temp.id('e1'), current_date - 5, 'desgaste', false)$$, 'devolução antes da entrega é recusada', 'antes da entrega');
select public.devolver_epi(pg_temp.id('e1'), current_date, 'troca_tamanho', true);
select pg_temp.ok((select returned_to_stock and return_reason = 'troca_tamanho' from public.ppe_deliveries where id = pg_temp.id('e1'))
  and (select stock from public.ppe_items where id = pg_temp.id('epi')) = 14, 'devolução para troca de tamanho volta ao estoque');
select pg_temp.falha($$select public.devolver_epi(pg_temp.id('e1'), current_date, 'desgaste', false)$$, 'não devolve duas vezes', 'já foi devolvida');
insert into public.ppe_deliveries (id, organization_id, ppe_item_id, worker_id, delivered_on, quantity, size, replaces_id)
  values (pg_temp.id('e2'), pg_temp.id('orgA'), pg_temp.id('epi'), pg_temp.id('wA'), current_date, 2, 'G', pg_temp.id('e1'));
select pg_temp.ok((select replaces_id from public.ppe_deliveries where id = pg_temp.id('e2')) = pg_temp.id('e1'), 'substituição ligada à entrega anterior');
select pg_temp.falha($$insert into public.ppe_deliveries (organization_id, ppe_item_id, worker_id, delivered_on, quantity, replaces_id)
  values (pg_temp.id('orgA'), pg_temp.id('epi'), pg_temp.id('wA2'), current_date, 1, pg_temp.id('e1'))$$, 'substituição só do mesmo trabalhador', 'mesmo trabalhador');
select public.devolver_epi(pg_temp.id('e2'), current_date, 'perda', true);
select pg_temp.ok((select not returned_to_stock from public.ppe_deliveries where id = pg_temp.id('e2'))
  and (select stock from public.ppe_items where id = pg_temp.id('epi')) = 12, 'EPI perdido não volta ao estoque');
select pg_temp.admin();
select pg_temp.ok((select count(*) from public.audit_log where table_name = 'ppe_deliveries' and record_id = pg_temp.id('e1') and operation = 'UPDATE' and new_data->>'return_reason' = 'troca_tamanho') = 1,
  'devolução fica no histórico');

/* ---------- Trabalhador e Auditor ---------- */
select pg_temp.como(pg_temp.id('uTrab'));
select pg_temp.falha($$select public.devolver_epi(pg_temp.id('e2'), current_date, 'desgaste', false)$$, 'trabalhador não registra devolução', 'Sem permissão');
select pg_temp.falha($$select public.movimentar_estoque(pg_temp.id('epi'), 5, 'x')$$, 'trabalhador não movimenta estoque', 'Sem permissão');
select pg_temp.ok((select count(*) from public.ppe_stock_moves) = 0, 'trabalhador não vê movimentos de estoque');
select pg_temp.como(pg_temp.id('uAud'));
select pg_temp.ok((select count(*) from public.ppe_stock_moves where ppe_item_id = pg_temp.id('epi')) >= 5, 'Auditor vê os movimentos');
select pg_temp.falha($$select public.movimentar_estoque(pg_temp.id('epi'), 5, 'x')$$, 'Auditor não movimenta estoque', 'Sem permissão');

/* ---------- EPI x risco do PGR ---------- */
select pg_temp.como(pg_temp.id('uGest'));
insert into public.ppe_risks (risk_id, ppe_item_id, organization_id) values (pg_temp.id('r1'), pg_temp.id('epi'), pg_temp.id('orgA'));
select pg_temp.ok((select count(*) from public.ppe_risks where risk_id = pg_temp.id('r1')) = 1, 'gestor liga EPI ao risco');
select pg_temp.admin();
select pg_temp.ok((select count(*) from public.audit_log where table_name = 'ppe_risks') = 1, 'ligação EPI x risco no histórico');
insert into public.ppe_items (id, organization_id, name, stock) values (pg_temp.id('epiB'), pg_temp.id('orgB'), 'EPI da B', 0);
select pg_temp.como(pg_temp.id('uGest'));
select pg_temp.falha($$insert into public.ppe_risks (risk_id, ppe_item_id, organization_id) values (pg_temp.id('r1'), pg_temp.id('epiB'), pg_temp.id('orgA'))$$,
  'EPI de outra empresa não liga ao risco', 'mesma empresa');

/* ---------- Empresa A x Empresa B ---------- */
select pg_temp.como(pg_temp.id('uProfB'));
select pg_temp.ok((select count(*) from public.ppe_stock_moves) = 0, 'Empresa B não vê movimentos da A');
select pg_temp.ok((select count(*) from public.ppe_risks) = 0, 'Empresa B não vê ligações EPI x risco da A');
select pg_temp.falha($$select public.movimentar_estoque(pg_temp.id('epi'), 5, 'x')$$, 'Empresa B não movimenta estoque da A', 'Sem permissão');
select pg_temp.falha($$select public.devolver_epi(pg_temp.id('e2'), current_date, 'desgaste', false)$$, 'Empresa B não registra devolução na A', 'Sem permissão');
select pg_temp.ok((select count(*) from public.ca_catalog where ca like '9000%') = 3, 'Empresa B também consulta o catálogo global');

/* ---------- Catálogo atualiza a validade dos EPIs ---------- */
select pg_temp.como(pg_temp.id('uPlat'));
select public.importar_cas('[{"ca":"900001","validade":"2031-06-30","situacao":"VÁLIDO","equipamento":"PROTETOR AUDITIVO"}]');
select pg_temp.admin();
select pg_temp.ok((select ca_valid_until from public.ppe_items where id = pg_temp.id('epi')) = '2031-06-30', 'nova carga do catálogo atualiza a validade do CA no EPI');

/* ---------- Empresa suspensa ---------- */
update public.organizations set status = 'suspenso' where id = pg_temp.id('orgA');
select pg_temp.como(pg_temp.id('uGest'));
select pg_temp.falha($$select public.movimentar_estoque(pg_temp.id('epi'), 5, 'x')$$, 'empresa suspensa não movimenta estoque', 'suspensa');

select pg_temp.admin();
select '0056: todos os testes passaram' as resultado;
rollback;
