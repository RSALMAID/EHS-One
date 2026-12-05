-- EHS One · testes do 0059 (V1 Etapa 10: eventos e desvios)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Dados fictícios: Empresa Demo A e Empresa Demo B.
-- Resultado esperado: a última linha mostra "0059: todos os testes passaram".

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
  ('uProf', gen_random_uuid()), ('uGest', gen_random_uuid()), ('uTrab', gen_random_uuid()), ('uAud', gen_random_uuid()),
  ('uProfB', gen_random_uuid()), ('orgA', gen_random_uuid()), ('orgB', gen_random_uuid()), ('wT', gen_random_uuid()),
  ('wG', gen_random_uuid()), ('evD', gen_random_uuid()), ('evA', gen_random_uuid()), ('evC', gen_random_uuid()), ('aprB', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@demo.local' from ids where k like 'u%';
insert into public.organizations (id, name, plan, status) values
  (pg_temp.id('orgA'), 'Empresa Demo A', 'profissional', 'ativo'), (pg_temp.id('orgB'), 'Empresa Demo B', 'profissional', 'ativo');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('uProf'), 'admin_ehs'), (pg_temp.id('orgA'), pg_temp.id('uGest'), 'gestor'),
  (pg_temp.id('orgA'), pg_temp.id('uTrab'), 'trabalhador'), (pg_temp.id('orgA'), pg_temp.id('uAud'), 'auditor'),
  (pg_temp.id('orgB'), pg_temp.id('uProfB'), 'admin_ehs');
insert into public.workers (id, organization_id, full_name, user_id) values
  (pg_temp.id('wT'), pg_temp.id('orgA'), 'Trabalhador Demo', pg_temp.id('uTrab')),
  (pg_temp.id('wG'), pg_temp.id('orgA'), 'Gestor Demo', pg_temp.id('uGest'));
-- A Empresa A usa matriz 3x3
insert into public.risk_matrices (organization_id, size, severity_labels, probability_labels, bands)
  values (pg_temp.id('orgA'), 3, array['Leve', 'Moderada', 'Grave'], array['Improvável', 'Possível', 'Provável'],
          '[{"nome":"Baixo","min":1},{"nome":"Moderado","min":3},{"nome":"Alto","min":6}]');
insert into public.aprs (id, organization_id, title) values (pg_temp.id('aprB'), pg_temp.id('orgB'), 'APR da Empresa B');

/* ---------- Relato com sigilo ---------- */
select pg_temp.como(pg_temp.id('uTrab'));
select pg_temp.falha(format($c$insert into public.events (organization_id, kind, description, reported_by, cat_number) values ('%s', 'desvio_seguranca', 'x', '%s', '123')$c$,
  pg_temp.id('orgA'), pg_temp.id('uTrab')), 'relato não aceita CAT', 'permission denied');
insert into public.events (id, organization_id, kind, description, reported_by, hide_reporter)
  values (pg_temp.id('evD'), pg_temp.id('orgA'), 'desvio_seguranca', 'Piso molhado sem sinalização', pg_temp.id('uTrab'), true);
select pg_temp.ok((select count(*) = 1 from public.meus_relatos(pg_temp.id('orgA'))), 'trabalhador vê o próprio relato');
select pg_temp.ok(public.evento_relator(pg_temp.id('evD')) = 'Você', 'quem relatou se vê como "Você"');
select pg_temp.admin();
select pg_temp.ok((select matrix_size = 3 and status = 'relatado' and investigation_due = (received_at at time zone 'America/Sao_Paulo')::date + 30
  from public.events where id = pg_temp.id('evD')), 'relato grava a matriz da empresa (3x3) e o prazo de 30 dias do desvio');
select pg_temp.ok((select changed_by is null and not (new_data ? 'reported_by') from public.audit_log
  where table_name = 'events' and record_id = pg_temp.id('evD') and operation = 'INSERT'), 'histórico não mostra quem relatou com sigilo');

select pg_temp.como(pg_temp.id('uGest'));
select pg_temp.falha('select reported_by from public.events', 'gestão não lê a coluna de quem relatou', 'permission denied');
select pg_temp.falha('select injury_nature from public.events', 'ninguém lê dados de lesão', 'permission denied');
select pg_temp.ok(public.evento_relator(pg_temp.id('evD')) = 'Não identificado (pediu sigilo)', 'gestão vê "pediu sigilo"');
select pg_temp.ok((select count(*) = 0 from public.meus_relatos(pg_temp.id('orgA'))), 'meus relatos só traz os da própria pessoa');

/* ---------- Matriz e situação ---------- */
select pg_temp.falha(format($c$update public.events set severity = 4, probability = 1 where id = '%s'$c$, pg_temp.id('evD')),
  'severidade acima da matriz 3x3 é recusada', 'matriz');
update public.events set severity = 3, probability = 2 where id = pg_temp.id('evD');
select pg_temp.ok((select investigation_due = (received_at at time zone 'America/Sao_Paulo')::date + 7 from public.events where id = pg_temp.id('evD')),
  'gravidade máxima encurta o prazo de investigação para 7 dias');
select pg_temp.falha(format($c$update public.events set status = 'concluido' where id = '%s'$c$, pg_temp.id('evD')),
  'situação não muda por edição direta', 'botões');
select pg_temp.falha(format($c$update public.events set apr_id = '%s' where id = '%s'$c$, pg_temp.id('aprB'), pg_temp.id('evD')),
  'não liga APR de outra empresa', 'outra empresa');
select public.analisar_evento(pg_temp.id('evD'));
select pg_temp.falha(format($c$select public.concluir_evento('%s')$c$, pg_temp.id('evD')), 'desvio sem tratamento não conclui', 'Escreva');
select public.concluir_evento(pg_temp.id('evD'), 'Área sinalizada e piso seco');
select pg_temp.ok((select status = 'concluido' and concluded_by = pg_temp.id('uGest') from public.events where id = pg_temp.id('evD')), 'desvio concluído com observação');
select pg_temp.falha(format($c$update public.events set description = 'outra' where id = '%s'$c$, pg_temp.id('evD')), 'concluído fica travado', 'reabra');
select pg_temp.falha(format($c$select public.reabrir_evento('%s', 'rever')$c$, pg_temp.id('evD')), 'gestor não reabre', 'Sem permissão');
select pg_temp.como(pg_temp.id('uProf'));
select pg_temp.falha(format($c$select public.reabrir_evento('%s', '')$c$, pg_temp.id('evD')), 'reabrir exige motivo', 'motivo');
select public.reabrir_evento(pg_temp.id('evD'), 'Faltou foto da sinalização');
select pg_temp.ok((select status = 'em_analise' and reopen_reason is not null and closed_at is null from public.events where id = pg_temp.id('evD')),
  'Profissional EHS reabre com motivo');
select pg_temp.falha(format($c$select public.cancelar_evento('%s', 'x')$c$, pg_temp.id('evD')), 'cancelar exige motivo', 'motivo');
select public.cancelar_evento(pg_temp.id('evD'), 'Registro em duplicidade');
select pg_temp.ok((select status = 'cancelado' and cancel_reason = 'Registro em duplicidade' from public.events where id = pg_temp.id('evD')), 'cancelado com motivo');

/* ---------- Acidente: investigação, causa raiz e todas as ações concluídas ---------- */
select pg_temp.como(pg_temp.id('uGest'));
insert into public.events (id, organization_id, kind, description, reported_by)
  values (pg_temp.id('evA'), pg_temp.id('orgA'), 'acidente_sem_afastamento', 'Corte na mão ao abrir caixa', pg_temp.id('uGest'));
select pg_temp.como(pg_temp.id('uProf'));
select pg_temp.ok(public.evento_relator(pg_temp.id('evA')) = 'Gestor Demo', 'sem sigilo, a gestão vê o nome de quem relatou');
select pg_temp.como(pg_temp.id('uGest'));
select pg_temp.falha(format($c$select public.concluir_evento('%s', 'ok')$c$, pg_temp.id('evA')), 'sem classificação não conclui', 'Classifique');
update public.events set severity = 2, probability = 2 where id = pg_temp.id('evA');
select public.investigar_evento(pg_temp.id('evA'));
select pg_temp.falha(format($c$select public.concluir_evento('%s', 'ok')$c$, pg_temp.id('evA')), 'sem investigação concluída não conclui', 'investigação');
update public.event_investigations set concluded_at = now(), summary = 'Faca inadequada' where event_id = pg_temp.id('evA');
select pg_temp.falha(format($c$select public.concluir_evento('%s', 'ok')$c$, pg_temp.id('evA')), 'sem causa raiz não conclui', 'causa raiz');
insert into public.event_causes (organization_id, event_id, description, is_root) values (pg_temp.id('orgA'), pg_temp.id('evA'), 'Ferramenta inadequada', true);
select pg_temp.falha(format($c$select public.concluir_evento('%s', 'ok')$c$, pg_temp.id('evA')), 'acidente sem acidentado não conclui', 'acidentado');
update public.events set injured_worker_id = pg_temp.id('wT') where id = pg_temp.id('evA');
select pg_temp.falha(format($c$select public.concluir_evento('%s', 'ok')$c$, pg_temp.id('evA')), 'sem ação não conclui', 'ação');
insert into public.actions (organization_id, origin, origin_ref, problem, action)
  values (pg_temp.id('orgA'), 'ocorrencia', pg_temp.id('evA'), 'Ferramenta inadequada', 'Trocar por estilete de segurança');
select pg_temp.falha(format($c$select public.concluir_evento('%s', 'ok')$c$, pg_temp.id('evA')), 'ação aberta impede concluir', 'ações abertas');
select pg_temp.admin();
update public.actions set status = 'concluida', closed_at = now() where origin_ref = pg_temp.id('evA');
select pg_temp.como(pg_temp.id('uGest'));
select public.concluir_evento(pg_temp.id('evA'), 'Ferramenta trocada');
select pg_temp.ok((select status = 'concluido' from public.events where id = pg_temp.id('evA')), 'acidente concluído com todas as ações concluídas');
select pg_temp.falha(format($c$insert into public.event_causes (organization_id, event_id, description) values ('%s', '%s', 'nova')$c$,
  pg_temp.id('orgA'), pg_temp.id('evA')), 'concluído não recebe causa nova', 'reabra');
select pg_temp.como(pg_temp.id('uProf'));
select public.reabrir_evento(pg_temp.id('evA'), 'Revisar a análise');
select pg_temp.ok((select e.status = 'em_investigacao' and i.concluded_at is null from public.events e
  join public.event_investigations i on i.event_id = e.id where e.id = pg_temp.id('evA')), 'reaberto volta à investigação, que precisa ser concluída de novo');

/* ---------- Auditor e Empresa B ---------- */
select pg_temp.como(pg_temp.id('uAud'));
select pg_temp.ok((select count(*) = 2 from public.events), 'auditor consulta os eventos');
select pg_temp.falha(format($c$select public.analisar_evento('%s')$c$, pg_temp.id('evA')), 'auditor não muda situação', 'Sem permissão');
update public.events set description = 'x' where id = pg_temp.id('evA');
select pg_temp.ok((select description <> 'x' from public.events where id = pg_temp.id('evA')), 'auditor não edita');
select pg_temp.como(pg_temp.id('uProfB'));
select pg_temp.ok((select count(*) = 0 from public.events where organization_id = pg_temp.id('orgA')), 'Empresa B não vê eventos da A');
select pg_temp.falha(format($c$select public.cancelar_evento('%s', 'Teste B')$c$, pg_temp.id('evA')), 'Empresa B não mexe em evento da A', 'Sem permissão');
select pg_temp.ok(public.evento_relator(pg_temp.id('evA')) is null, 'Empresa B não vê quem relatou na A');

select pg_temp.admin();
select '0059: todos os testes passaram' as resultado;
rollback;
