-- EHS One · testes do 0060 (V1 Etapa 11: plano de ação)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Dados fictícios: Empresa Demo A e Empresa Demo B.
-- Resultado esperado: a última linha mostra "0060: todos os testes passaram".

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
  ('uProf', gen_random_uuid()), ('uGest', gen_random_uuid()), ('uResp', gen_random_uuid()), ('uOutro', gen_random_uuid()),
  ('uAud', gen_random_uuid()), ('uProfB', gen_random_uuid()), ('orgA', gen_random_uuid()), ('orgB', gen_random_uuid()),
  ('wR', gen_random_uuid()), ('wG', gen_random_uuid()), ('ac', gen_random_uuid()), ('ac2', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@demo.local' from ids where k like 'u%';
insert into public.organizations (id, name, plan, status) values
  (pg_temp.id('orgA'), 'Empresa Demo A', 'profissional', 'ativo'), (pg_temp.id('orgB'), 'Empresa Demo B', 'profissional', 'ativo');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('uProf'), 'admin_ehs'), (pg_temp.id('orgA'), pg_temp.id('uGest'), 'gestor'),
  (pg_temp.id('orgA'), pg_temp.id('uResp'), 'trabalhador'), (pg_temp.id('orgA'), pg_temp.id('uOutro'), 'trabalhador'),
  (pg_temp.id('orgA'), pg_temp.id('uAud'), 'auditor'), (pg_temp.id('orgB'), pg_temp.id('uProfB'), 'admin_ehs');
insert into public.workers (id, organization_id, full_name, user_id) values
  (pg_temp.id('wR'), pg_temp.id('orgA'), 'Responsável Demo', pg_temp.id('uResp')),
  (pg_temp.id('wG'), pg_temp.id('orgA'), 'Gestor Demo', pg_temp.id('uGest'));

/* ---------- Origem ---------- */
select pg_temp.como(pg_temp.id('uGest'));
select pg_temp.falha(format($c$insert into public.actions (organization_id, origin, problem, action) values ('%s', 'treinamento', 'p', 'a')$c$,
  pg_temp.id('orgA')), 'ação de origem fora da V1 é recusada', 'evento, de um checklist');
select pg_temp.falha(format($c$insert into public.action_plans (organization_id, title, origin) values ('%s', 'Plano', 'outro')$c$,
  pg_temp.id('orgA')), 'plano de origem fora da V1 é recusado', 'eventos, de checklists');
insert into public.actions (id, organization_id, origin, problem, action, responsible_id, due_date, status)
  values (pg_temp.id('ac'), pg_temp.id('orgA'), 'pgr', 'Esmeril sem proteção', 'Instalar proteção fixa', pg_temp.id('wR'), current_date + 10, 'concluida');
select pg_temp.ok((select status = 'aberta' and due_original = current_date + 10 from public.actions where id = pg_temp.id('ac')),
  'ação nasce aberta (a situação informada é ignorada) e guarda o prazo original');
select pg_temp.ok((select p.status = 'aberto' from public.action_plans p join public.actions a on a.plan_id = p.id where a.id = pg_temp.id('ac')),
  'plano criado sozinho, aberto');

/* ---------- Prazo ---------- */
select pg_temp.falha(format($c$update public.actions set due_date = current_date + 20 where id = '%s'$c$, pg_temp.id('ac')),
  'prazo não muda por edição direta', 'Reprogramar');
select pg_temp.falha(format($c$select public.reprogramar_acao('%s', current_date + 20, '')$c$, pg_temp.id('ac')), 'reprogramar exige motivo', 'motivo');
select public.reprogramar_acao(pg_temp.id('ac'), current_date + 20, 'Peça importada atrasou');
select pg_temp.ok((select due_date = current_date + 20 and due_changes = 1 and due_original = current_date + 10 from public.actions where id = pg_temp.id('ac')),
  'reprogramação registrada (prazo novo, contador e prazo original)');
select pg_temp.ok((select count(*) = 1 from public.action_due_changes where action_id = pg_temp.id('ac') and reason = 'Peça importada atrasou'),
  'histórico do prazo guarda o motivo');
select pg_temp.falha(format($c$update public.actions set status = 'concluida' where id = '%s'$c$, pg_temp.id('ac')), 'situação não muda por edição direta', 'botões');

/* ---------- Responsável: iniciar e enviar com evidência ---------- */
select pg_temp.como(pg_temp.id('uOutro'));
select pg_temp.falha(format($c$select public.iniciar_acao('%s')$c$, pg_temp.id('ac')), 'quem não é responsável não inicia', '');
select pg_temp.como(pg_temp.id('uResp'));
select public.iniciar_acao(pg_temp.id('ac'));
select pg_temp.falha(format($c$select public.submit_action('%s', null)$c$, pg_temp.id('ac')), 'enviar sem evidência é recusado', 'evidência');
select pg_temp.falha(format($c$insert into public.action_evidences (organization_id, action_id) values ('%s', '%s')$c$, pg_temp.id('orgA'), pg_temp.id('ac')),
  'evidência vazia é recusada', 'foto, um arquivo ou um texto');
select public.submit_action(pg_temp.id('ac'), 'Proteção instalada e testada');
select pg_temp.ok((select status = 'aguardando_validacao' and submitted_at is not null from public.actions where id = pg_temp.id('ac')),
  'enviada para validação com evidência');
select pg_temp.admin();
select pg_temp.ok((select p.status = 'em_andamento' from public.action_plans p join public.actions a on a.plan_id = p.id where a.id = pg_temp.id('ac')),
  'plano passa a em andamento');
select pg_temp.como(pg_temp.id('uResp'));
select pg_temp.falha(format($c$select public.validar_acao('%s')$c$, pg_temp.id('ac')), 'responsável não valida (nem é gestão)', 'Quem valida');

/* ---------- Gestão: devolver, validar ---------- */
select pg_temp.como(pg_temp.id('uGest'));
select pg_temp.falha(format($c$select public.devolver_acao('%s', '')$c$, pg_temp.id('ac')), 'devolver exige motivo', 'motivo');
select public.devolver_acao(pg_temp.id('ac'), 'Falta foto da proteção');
select pg_temp.ok((select status = 'em_andamento' and return_reason = 'Falta foto da proteção' from public.actions where id = pg_temp.id('ac')), 'devolvida com motivo');
select public.validar_acao(pg_temp.id('ac'));
select pg_temp.ok((select status = 'concluida' and validated_by = pg_temp.id('uGest') and efficacy_due = current_date + 30 from public.actions where id = pg_temp.id('ac')),
  'gestão valida (conclui) e a verificação de eficácia fica para 30 dias');
select pg_temp.ok((select p.status = 'concluido' from public.action_plans p join public.actions a on a.plan_id = p.id where a.id = pg_temp.id('ac')),
  'plano fecha sozinho com todas as ações concluídas');
select pg_temp.falha(format($c$update public.actions set action = 'outra' where id = '%s'$c$, pg_temp.id('ac')), 'concluída fica travada', 'reabra');
select pg_temp.falha(format($c$insert into public.action_evidences (organization_id, action_id, note) values ('%s', '%s', 'x')$c$, pg_temp.id('orgA'), pg_temp.id('ac')),
  'concluída não recebe evidência', 'reabra');

-- Gestor que é o responsável não valida a própria ação
insert into public.actions (id, organization_id, origin, problem, action, responsible_id)
  values (pg_temp.id('ac2'), pg_temp.id('orgA'), 'inspecao', 'Extintor vencido', 'Recarregar extintor', pg_temp.id('wG'));
insert into public.action_evidences (organization_id, action_id, note) values (pg_temp.id('orgA'), pg_temp.id('ac2'), 'Recarregado');
select pg_temp.falha(format($c$select public.validar_acao('%s')$c$, pg_temp.id('ac2')), 'responsável não valida a própria ação', 'própria');

/* ---------- Eficácia ---------- */
select pg_temp.falha(format($c$select public.avaliar_eficacia('%s', 'nao_eficaz', 'Proteção solta', null, null)$c$, pg_temp.id('ac')),
  'não eficaz exige nova ação', 'nova ação');
select public.avaliar_eficacia(pg_temp.id('ac'), 'nao_eficaz', 'Proteção soltou na vibração', 'Fixar proteção com parafusos travantes', current_date + 15);
select pg_temp.ok((select count(*) = 1 from public.actions where followup_of = pg_temp.id('ac') and status = 'aberta' and origin = 'pgr'
  and due_date = current_date + 15), 'não eficaz gera ação nova ligada, aberta, com o prazo informado');
select pg_temp.ok((select p.status = 'em_andamento' from public.action_plans p join public.actions a on a.plan_id = p.id where a.id = pg_temp.id('ac')),
  'plano reabre (em andamento) com a ação nova');
select pg_temp.falha(format($c$select public.avaliar_eficacia('%s', 'eficaz', 'ok ok', null, null)$c$, pg_temp.id('ac')), 'eficácia só se avalia uma vez', 'já foi avaliada');

/* ---------- Reabrir e cancelar ---------- */
select pg_temp.falha(format($c$select public.reabrir_acao('%s', 'rever')$c$, pg_temp.id('ac')), 'gestor não reabre', 'Quem reabre');
select pg_temp.como(pg_temp.id('uProf'));
select public.reabrir_acao(pg_temp.id('ac'), 'Auditoria pediu revisão');
select pg_temp.ok((select status = 'em_andamento' and validated_at is null and efficacy_result is null from public.actions where id = pg_temp.id('ac')),
  'Profissional EHS reabre com motivo e a validação é desfeita');
select pg_temp.falha(format($c$select public.cancelar_acao('%s', 'x')$c$, pg_temp.id('ac')), 'cancelar exige motivo', 'motivo');
select public.cancelar_acao(pg_temp.id('ac'), 'Equipamento desativado');
select pg_temp.ok((select status = 'cancelada' and cancel_reason = 'Equipamento desativado' from public.actions where id = pg_temp.id('ac')), 'cancelada com motivo');

/* ---------- Auditor e Empresa B ---------- */
select pg_temp.como(pg_temp.id('uAud'));
select pg_temp.ok((select count(*) >= 3 from public.actions), 'auditor consulta as ações');
select pg_temp.falha(format($c$select public.validar_acao('%s')$c$, pg_temp.id('ac2')), 'auditor não valida', 'Quem valida');
select pg_temp.como(pg_temp.id('uProfB'));
select pg_temp.ok((select count(*) = 0 from public.actions where organization_id = pg_temp.id('orgA')), 'Empresa B não vê ações da A');
select pg_temp.ok((select count(*) = 0 from public.action_due_changes), 'Empresa B não vê o histórico de prazos da A');
select pg_temp.falha(format($c$select public.validar_acao('%s')$c$, pg_temp.id('ac2')), 'Empresa B não valida ação da A', 'não encontrada');

select pg_temp.admin();
select '0060: todos os testes passaram' as resultado;
rollback;
