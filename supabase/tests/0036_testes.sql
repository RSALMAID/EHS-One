-- EHS One · testes do 0036 (checklist com desvio vinculado, envio único, relato x validação)
--
-- Roda tudo dentro de uma transação e desfaz no fim (ROLLBACK): não deixa dados no banco.
-- Feito para o banco de teste (00_stub_supabase.sql + migrações 0001…0036). Também pode rodar
-- no SQL Editor do Supabase, porque termina em ROLLBACK, mas o lugar certo é o banco de teste.
-- Resultado esperado: a última linha mostra "0036: todos os testes passaram".

begin;

-- Ferramentas de teste (temporárias)
create function pg_temp.como(u uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claim.sub', u::text, true);
end $$;
create function pg_temp.admin() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
create function pg_temp.ok(cond boolean, msg text) returns void language plpgsql as $$
begin
  if cond is not true then raise exception 'FALHOU: %', msg; end if;
  raise notice 'ok: %', msg;
end $$;
-- O comando precisa dar erro (e o erro precisa conter o trecho, se informado).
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

-- Dados: empresas A e B; contratadas X e Y na empresa A.

-- Dados: empresas A e B; contratadas X e Y na empresa A.
create temp table ids (k text primary key, v uuid);
grant select, insert on ids to authenticated;
create function pg_temp.id(k text) returns uuid language sql as $$ select v from ids where ids.k = $1 $$;
grant execute on function pg_temp.id(text) to authenticated;

insert into ids values
  ('u_gestorA', gen_random_uuid()), ('u_trabA', gen_random_uuid()), ('u_contrX', gen_random_uuid()),
  ('u_contrY', gen_random_uuid()), ('u_gestorB', gen_random_uuid()),
  ('orgA', gen_random_uuid()), ('orgB', gen_random_uuid()), ('cX', gen_random_uuid()), ('cY', gen_random_uuid()),
  ('tpl', gen_random_uuid()), ('tplB', gen_random_uuid()),
  ('it1', gen_random_uuid()), ('it2', gen_random_uuid()), ('it3', gen_random_uuid()), ('it4', gen_random_uuid()),
  ('insp1', gen_random_uuid()), ('insp2', gen_random_uuid()), ('insp3', gen_random_uuid()), ('insp4', gen_random_uuid()),
  ('inspX', gen_random_uuid());

insert into auth.users (id, email) select v, k || '@teste.local' from ids where k like 'u\_%';
insert into public.organizations (id, name) values (pg_temp.id('orgA'), 'Empresa A'), (pg_temp.id('orgB'), 'Empresa B');
insert into public.contractors (id, organization_id, name) values
  (pg_temp.id('cX'), pg_temp.id('orgA'), 'Contratada X'), (pg_temp.id('cY'), pg_temp.id('orgA'), 'Contratada Y');
insert into public.memberships (organization_id, user_id, role, contractor_id) values
  (pg_temp.id('orgA'), pg_temp.id('u_gestorA'), 'gestor', null),
  (pg_temp.id('orgA'), pg_temp.id('u_trabA'), 'trabalhador', null),
  (pg_temp.id('orgA'), pg_temp.id('u_contrX'), 'contratada', pg_temp.id('cX')),
  (pg_temp.id('orgA'), pg_temp.id('u_contrY'), 'contratada', pg_temp.id('cY')),
  (pg_temp.id('orgB'), pg_temp.id('u_gestorB'), 'gestor', null);

-- Modelo com 4 itens: 1 comum, 2 crítico com foto obrigatória no "Não", 3 sem N/A, 4 comum.
insert into public.checklist_templates (id, organization_id, name) values
  (pg_temp.id('tpl'), pg_temp.id('orgA'), 'Pré-uso de talha'), (pg_temp.id('tplB'), pg_temp.id('orgB'), 'Modelo B');
insert into public.checklist_items (id, organization_id, template_id, position, question, allow_na, critical, photo_required) values
  (pg_temp.id('it1'), pg_temp.id('orgA'), pg_temp.id('tpl'), 1, 'Gancho com trava?', true, false, false),
  (pg_temp.id('it2'), pg_temp.id('orgA'), pg_temp.id('tpl'), 2, 'Cabo sem fios rompidos?', true, true, true),
  (pg_temp.id('it3'), pg_temp.id('orgA'), pg_temp.id('tpl'), 3, 'Botoeira de emergência funciona?', false, false, false),
  (pg_temp.id('it4'), pg_temp.id('orgA'), pg_temp.id('tpl'), 4, 'Área isolada?', true, false, false);

/* ---------- Envio único do celular ---------- */
select pg_temp.como(pg_temp.id('u_trabA'));

select pg_temp.falha(format($c$select public.submit_inspection('{"id":"%s","template_id":"%s","concluir":true,
  "answers":[{"item_id":"%s","answer":"sim"},{"item_id":"%s","answer":"sim"},{"item_id":"%s","answer":"na"},{"item_id":"%s","answer":"sim"}]}')$c$,
  pg_temp.id('insp1'), pg_temp.id('tpl'), pg_temp.id('it1'), pg_temp.id('it2'), pg_temp.id('it3'), pg_temp.id('it4')),
  'N/A em item que não aceita é recusado', 'não aceita');
select pg_temp.ok(not exists (select 1 from public.inspections where id = pg_temp.id('insp1')),
  'envio recusado não deixa inspeção pela metade (tudo ou nada)');

select pg_temp.falha(format($c$select public.submit_inspection('{"id":"%s","template_id":"%s","concluir":true,
  "answers":[{"item_id":"%s","answer":"na"},{"item_id":"%s","answer":"sim"},{"item_id":"%s","answer":"sim"},{"item_id":"%s","answer":"sim"}]}')$c$,
  pg_temp.id('insp1'), pg_temp.id('tpl'), pg_temp.id('it1'), pg_temp.id('it2'), pg_temp.id('it3'), pg_temp.id('it4')),
  'N/A sem justificativa é recusado', 'Justifique');

select pg_temp.falha(format($c$select public.submit_inspection('{"id":"%s","template_id":"%s","concluir":true,
  "answers":[{"item_id":"%s","answer":"nao"},{"item_id":"%s","answer":"sim"},{"item_id":"%s","answer":"sim"},{"item_id":"%s","answer":"sim"}]}')$c$,
  pg_temp.id('insp1'), pg_temp.id('tpl'), pg_temp.id('it1'), pg_temp.id('it2'), pg_temp.id('it3'), pg_temp.id('it4')),
  '"Não" sem descrição da condição é recusado', 'condição observada');

select pg_temp.falha(format($c$select public.submit_inspection('{"id":"%s","template_id":"%s","concluir":true,
  "answers":[{"item_id":"%s","answer":"sim"},{"item_id":"%s","answer":"nao","comment":"fios rompidos"},{"item_id":"%s","answer":"sim"},{"item_id":"%s","answer":"sim"}]}')$c$,
  pg_temp.id('insp1'), pg_temp.id('tpl'), pg_temp.id('it1'), pg_temp.id('it2'), pg_temp.id('it3'), pg_temp.id('it4')),
  '"Não" em item com foto obrigatória, sem foto, é recusado', 'exige(m) foto');

select pg_temp.falha(format($c$select public.submit_inspection('{"id":"%s","template_id":"%s","concluir":true,
  "answers":[{"item_id":"%s","answer":"sim"},{"item_id":"%s","answer":"nao","comment":"x","photo_path":"%s/inspecoes/outra/f.jpg"},{"item_id":"%s","answer":"sim"},{"item_id":"%s","answer":"sim"}]}')$c$,
  pg_temp.id('insp1'), pg_temp.id('tpl'), pg_temp.id('it1'), pg_temp.id('it2'), pg_temp.id('orgA'), pg_temp.id('it3'), pg_temp.id('it4')),
  'foto fora da pasta da própria inspeção é recusada', 'Caminho de foto');

-- Envio válido: item 1 "Não", item 2 "Não" (crítico, com foto), 3 "Sim", 4 N/A justificado.
create temp table envio1 as select format($c${"id":"%s","template_id":"%s","concluir":true,"equipment_tag":"TL-01",
  "answers":[{"item_id":"%s","answer":"nao","comment":"trava quebrada"},
             {"item_id":"%s","answer":"nao","comment":"fios rompidos","photo_path":"%s/inspecoes/%s/cabo.jpg","photo_name":"cabo.jpg"},
             {"item_id":"%s","answer":"sim"},
             {"item_id":"%s","answer":"na","na_reason":"talha em oficina, sem área de trabalho"}]}$c$,
  pg_temp.id('insp1'), pg_temp.id('tpl'), pg_temp.id('it1'), pg_temp.id('it2'), pg_temp.id('orgA'), pg_temp.id('insp1'),
  pg_temp.id('it3'), pg_temp.id('it4'))::jsonb as p;
grant select on envio1 to authenticated;

create temp table r1 as select public.submit_inspection(p) as r from envio1;
grant select on r1 to authenticated;
select pg_temp.ok((select (r->>'repetido')::boolean = false and (r->>'desvios')::int = 2 and r->>'status' = 'concluida' from r1),
  'envio válido conclui e informa 2 desvios');
select pg_temp.ok((select count(*) from public.events where inspection_id = pg_temp.id('insp1')) = 2,
  'cada "Não" virou exatamente um desvio');
select pg_temp.ok((select bool_and(kind = 'desvio_seguranca' and origin = 'checklist' and status = 'relatado'
                    and reported_by = pg_temp.id('u_trabA') and equipment_tag = 'TL-01')
                   from public.events where inspection_id = pg_temp.id('insp1')),
  'desvio nasce como desvio de segurança, origem checklist, relatado por quem inspecionou, com a TAG');
select pg_temp.ok((select count(*) from public.inspection_answers a join public.events e on e.id = a.event_id
                   where a.inspection_id = pg_temp.id('insp1') and e.inspection_answer_id = a.id) = 2,
  'resposta e desvio apontam um para o outro');
select pg_temp.ok((select count(*) from public.event_files f join public.events e on e.id = f.event_id
                   where e.inspection_id = pg_temp.id('insp1') and f.file_name = 'cabo.jpg') = 1,
  'a foto do "Não" vai junto para o desvio');
select pg_temp.ok((select na_reason from public.inspection_answers where item_id = pg_temp.id('it4') and inspection_id = pg_temp.id('insp1'))
                  = 'talha em oficina, sem área de trabalho', 'justificativa do N/A guardada');
select pg_temp.ok((select critical and photo_required and not allow_na from public.inspection_answers
                   where item_id = pg_temp.id('it2') and inspection_id = pg_temp.id('insp1')) is not null
                  and (select critical from public.inspection_answers where item_id = pg_temp.id('it2') and inspection_id = pg_temp.id('insp1')),
  'marcas do item copiadas para a resposta');

-- Resultado: Sim ÷ (Sim + Não) = 1 ÷ 3 = 33%, com falha crítica.
select pg_temp.ok((select r->>'rotulo' = '33%' and (r->>'falha_critica')::boolean and (r->>'na')::int = 1
                   from (select public.inspection_result(pg_temp.id('insp1')) r) x),
  'resultado 33% (N/A fora da conta) e falha crítica marcada');

-- Reenvio do mesmo pacote (fila offline repetindo): nada novo.
create temp table r2 as select public.submit_inspection(p) as r from envio1;
select pg_temp.ok((select (r->>'repetido')::boolean from r2), 'reenvio devolve a mesma inspeção marcada como repetida');
select pg_temp.ok((select count(*) from public.events where inspection_id = pg_temp.id('insp1')) = 2, 'reenvio não duplica desvio');
select pg_temp.ok((select count(*) from public.inspection_answers where inspection_id = pg_temp.id('insp1')) = 4, 'reenvio não duplica respostas');
select pg_temp.ok(public.conclude_inspection(pg_temp.id('insp1')) = 0, 'concluir de novo não cria nada');

/* ---------- Concluir de novo após reabrir (gestor) não duplica ---------- */
select pg_temp.admin();
update public.inspections set status = 'em_andamento', concluded_at = null where id = pg_temp.id('insp1');
select pg_temp.como(pg_temp.id('u_gestorA'));
select pg_temp.ok(public.conclude_inspection(pg_temp.id('insp1')) = 0, 'reconcluir não gera desvio para "Não" que já tem desvio');
select pg_temp.ok((select count(*) from public.events where inspection_id = pg_temp.id('insp1')) = 2, 'continua com 2 desvios');
select pg_temp.falha(format($c$update public.inspection_answers set event_id = null where inspection_id = '%s' and event_id is not null$c$,
  pg_temp.id('insp1')), 'o desvio ligado a um item não pode ser trocado', 'não muda');
select pg_temp.falha(format($c$insert into public.events (organization_id, kind, status, occurred_at, description, reported_by, inspection_answer_id)
  select '%s', 'desvio_seguranca', 'relatado', now(), 'dup', '%s', id from public.inspection_answers where inspection_id = '%s' and event_id is not null limit 1$c$,
  pg_temp.id('orgA'), pg_temp.id('u_gestorA'), pg_temp.id('insp1')), 'o banco recusa segundo desvio para o mesmo item', 'duplicate');

/* ---------- Inspeção antiga (Não que já virou ação) ---------- */
select pg_temp.admin();
insert into ids values ('inspOld', gen_random_uuid()), ('acaoOld', gen_random_uuid());
insert into public.actions (id, organization_id, problem, action)
values (pg_temp.id('acaoOld'), pg_temp.id('orgA'), 'antigo', 'corrigir');
insert into public.inspections (id, organization_id, template_id, created_by, status)
values (pg_temp.id('inspOld'), pg_temp.id('orgA'), pg_temp.id('tpl'), pg_temp.id('u_gestorA'), 'em_andamento');
insert into public.inspection_answers (organization_id, inspection_id, item_id, position, question, answer, comment, action_id)
select pg_temp.id('orgA'), pg_temp.id('inspOld'), id, position, question, 'nao_conforme', 'antigo', pg_temp.id('acaoOld')
  from public.checklist_items where template_id = pg_temp.id('tpl') and position = 1;
select pg_temp.como(pg_temp.id('u_gestorA'));
select pg_temp.ok(public.conclude_inspection(pg_temp.id('inspOld')) = 0, '"Não" antigo que já virou ação não gera desvio');

/* ---------- Tudo N/A ---------- */
select pg_temp.como(pg_temp.id('u_trabA'));
select public.submit_inspection(format($c${"id":"%s","template_id":"%s","concluir":true,
  "answers":[{"item_id":"%s","answer":"na","na_reason":"a"},{"item_id":"%s","answer":"na","na_reason":"b"},
             {"item_id":"%s","answer":"sim"},{"item_id":"%s","answer":"na","na_reason":"c"}]}$c$,
  pg_temp.id('insp2'), pg_temp.id('tpl'), pg_temp.id('it1'), pg_temp.id('it2'), pg_temp.id('it3'), pg_temp.id('it4'))::jsonb);
select pg_temp.ok((select public.inspection_result(pg_temp.id('insp2'))->>'rotulo') = '100%', 'só um Sim aplicável = 100%');
select pg_temp.admin();
update public.checklist_items set allow_na = true where id = pg_temp.id('it3');
select pg_temp.como(pg_temp.id('u_trabA'));
select public.submit_inspection(format($c${"id":"%s","template_id":"%s","concluir":true,
  "answers":[{"item_id":"%s","answer":"na","na_reason":"a"},{"item_id":"%s","answer":"na","na_reason":"b"},
             {"item_id":"%s","answer":"na","na_reason":"c"},{"item_id":"%s","answer":"na","na_reason":"d"}]}$c$,
  pg_temp.id('insp3'), pg_temp.id('tpl'), pg_temp.id('it1'), pg_temp.id('it2'), pg_temp.id('it3'), pg_temp.id('it4'))::jsonb);
select pg_temp.ok((select r->>'rotulo' = 'Sem itens aplicáveis' and r->>'percentual' is null
                   from (select public.inspection_result(pg_temp.id('insp3')) r) x), 'tudo N/A = "Sem itens aplicáveis", sem percentual');
select pg_temp.ok((select allow_na from public.inspection_answers where inspection_id = pg_temp.id('insp1') and item_id = pg_temp.id('it3')) = false,
  'mudar o modelo não muda as respostas antigas');
select pg_temp.admin();
update public.inspection_answers set critical = true, allow_na = false where inspection_id = pg_temp.id('insp3');
select pg_temp.ok((select count(*) from public.inspection_answers a join public.checklist_items i on i.id = a.item_id
                   where a.inspection_id = pg_temp.id('insp3') and (a.critical, a.allow_na) is distinct from (i.critical, i.allow_na)) = 0,
  'marcas copiadas não mudam na resposta, nem por update direto');

/* ---------- Isolamento ---------- */
select pg_temp.como(pg_temp.id('u_contrX'));
select public.submit_inspection(format($c${"id":"%s","template_id":"%s",
  "answers":[{"item_id":"%s","answer":"sim"}]}$c$, pg_temp.id('inspX'), pg_temp.id('tpl'), pg_temp.id('it1'))::jsonb);
select pg_temp.ok(exists (select 1 from public.inspections where id = pg_temp.id('inspX')), 'contratada X vê a própria inspeção');
select pg_temp.ok(not exists (select 1 from public.inspections where id = pg_temp.id('insp1')), 'contratada X não vê inspeção de outro');
select pg_temp.ok(not exists (select 1 from public.events where inspection_id = pg_temp.id('insp1')), 'contratada X não vê desvios de outro');
select pg_temp.ok(public.inspection_result(pg_temp.id('insp1')) is null, 'contratada X não lê o resultado de inspeção de outro');
select pg_temp.falha(format($c$select public.conclude_inspection('%s')$c$, pg_temp.id('insp1')), 'contratada X não conclui inspeção de outro', 'Sem permissão');
select pg_temp.como(pg_temp.id('u_contrY'));
select pg_temp.ok(not exists (select 1 from public.inspections where id = pg_temp.id('inspX')), 'contratada Y não vê inspeção da X');
select pg_temp.falha(format($c$select public.submit_inspection('{"id":"%s","template_id":"%s"}')$c$, pg_temp.id('inspX'), pg_temp.id('tpl')),
  'contratada Y não reaproveita o identificador da X', 'duplicate');
select pg_temp.como(pg_temp.id('u_gestorB'));
select pg_temp.falha(format($c$select public.submit_inspection('{"id":"%s","template_id":"%s"}')$c$, pg_temp.id('insp4'), pg_temp.id('tpl')),
  'empresa B não usa modelo da empresa A', 'não encontrado');
select pg_temp.ok(not exists (select 1 from public.events where inspection_id = pg_temp.id('insp1')), 'empresa B não vê desvios da A');
select pg_temp.ok(public.inspection_result(pg_temp.id('insp1')) is null, 'empresa B não lê o resultado da A');

/* ---------- Relato original x validação ---------- */
select pg_temp.como(pg_temp.id('u_trabA'));
insert into public.events (organization_id, kind, status, occurred_at, description, reported_by, risk_type)
values (pg_temp.id('orgA'), 'quase_acidente', 'relatado', now(), 'Peça caiu perto de mim', pg_temp.id('u_trabA'), 'acidente');
select pg_temp.como(pg_temp.id('u_contrX'));
insert into public.events (organization_id, kind, status, occurred_at, description, reported_by)
values (pg_temp.id('orgA'), 'desvio_seguranca', 'relatado', now(), 'Sem guarda-corpo', pg_temp.id('u_contrX'));
select pg_temp.ok((select reporter_contractor_id from public.events where description = 'Sem guarda-corpo') = pg_temp.id('cX'),
  'relato de terceiro guarda a contratada de quem relatou');

select pg_temp.como(pg_temp.id('u_gestorA'));
select pg_temp.falha($c$update public.events set kind = 'incidente' where description = 'Peça caiu perto de mim'$c$,
  'mudar o tipo sem motivo é recusado', 'motivo');
update public.events set kind = 'incidente', validation_reason = 'Houve dano material, não foi só quase acidente',
  description = 'Texto reescrito pela equipe', severity = 3
 where reported_description = 'Peça caiu perto de mim';
select pg_temp.ok((select reported_kind = 'quase_acidente' and reported_description = 'Peça caiu perto de mim'
                   and validated_kind = 'incidente' and validated_by = pg_temp.id('u_gestorA') and validated_at is not null
                   and validated_severity = 3
                   from public.events where reported_description = 'Peça caiu perto de mim'),
  'relato original preservado; validação com autor, data e motivo');
update public.events set reported_description = 'apagado', reported_kind = 'incidente', origin = 'recusa'
 where reported_description = 'Peça caiu perto de mim';
select pg_temp.ok((select count(*) from public.events where reported_description = 'Peça caiu perto de mim' and origin = 'campo') = 1,
  'ninguém reescreve o relato original nem a origem');
update public.events set severity = 2 where description = 'Sem guarda-corpo';
select pg_temp.ok((select validated_by = pg_temp.id('u_gestorA') and validation_reason is null
                   from public.events where description = 'Sem guarda-corpo'),
  'mudar só a gravidade (mesmo tipo) não exige motivo e registra validação');

select pg_temp.admin();
select '0036: todos os testes passaram' as resultado;
rollback;
