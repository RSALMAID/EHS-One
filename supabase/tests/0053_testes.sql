-- EHS One · testes do 0053 (Checklists digitais de volta)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Só dados fictícios.
-- Resultado esperado: a última linha mostra "0053: todos os testes passaram".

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

-- Dados fictícios: Demo A e Demo B (plano Profissional, com checklists) e Demo C (módulo Checklists desligado pela equipe EHS One).
insert into ids values
  ('uProfA', gen_random_uuid()), ('uTrabA', gen_random_uuid()), ('uAudA', gen_random_uuid()), ('uGestA', gen_random_uuid()),
  ('uProfB', gen_random_uuid()), ('uDonoC', gen_random_uuid()),
  ('orgA', gen_random_uuid()), ('orgB', gen_random_uuid()), ('orgC', gen_random_uuid()),
  ('tpl', gen_random_uuid()), ('it1', gen_random_uuid()), ('it2', gen_random_uuid()), ('insp', gen_random_uuid()), ('insp2', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@demo.local' from ids where k like 'u%';
insert into public.organizations (id, name, plan, status) values
  (pg_temp.id('orgA'), 'Empresa Demo A', 'profissional', 'ativo'),
  (pg_temp.id('orgB'), 'Empresa Demo B', 'profissional', 'ativo'),
  (pg_temp.id('orgC'), 'Empresa Demo C', 'essencial', 'ativo');
insert into public.organization_modules (organization_id, module_code, enabled) values (pg_temp.id('orgC'), 'inspecoes', false);
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('uProfA'), 'admin_ehs'), (pg_temp.id('orgA'), pg_temp.id('uTrabA'), 'trabalhador'),
  (pg_temp.id('orgA'), pg_temp.id('uAudA'), 'auditor'), (pg_temp.id('orgA'), pg_temp.id('uGestA'), 'gestor'),
  (pg_temp.id('orgB'), pg_temp.id('uProfB'), 'admin_ehs'), (pg_temp.id('orgC'), pg_temp.id('uDonoC'), 'proprietario');

/* ---------- Catálogo ---------- */
select pg_temp.ok((select name from public.modules where code = 'inspecoes') = 'Checklists digitais', 'módulo Checklists digitais no catálogo');
select pg_temp.como(pg_temp.id('uProfA'));
select pg_temp.ok(public.has_module(pg_temp.id('orgA'), 'inspecoes'), 'plano Profissional inclui checklists');
select pg_temp.como(pg_temp.id('uDonoC'));
select pg_temp.ok(not public.has_module(pg_temp.id('orgC'), 'inspecoes'), 'módulo desligado para a Demo C');
select pg_temp.admin();
select pg_temp.ok((select count(*) from public.model_library where kind = 'checklist') >= 30, 'os 30 modelos da biblioteca continuam');

/* ---------- Profissional EHS monta o modelo ---------- */
select pg_temp.como(pg_temp.id('uProfA'));
insert into public.checklist_templates (id, organization_id, name, equipment) values (pg_temp.id('tpl'), pg_temp.id('orgA'), 'Checklist Demo de Empilhadeira', 'Empilhadeira');
insert into public.checklist_items (id, organization_id, template_id, position, question) values
  (pg_temp.id('it1'), pg_temp.id('orgA'), pg_temp.id('tpl'), 1, 'Freio funciona?'),
  (pg_temp.id('it2'), pg_temp.id('orgA'), pg_temp.id('tpl'), 2, 'Buzina funciona?');
select pg_temp.ok((select count(*) from public.checklist_items where template_id = pg_temp.id('tpl')) = 2, 'modelo com 2 itens gravado');

/* ---------- Trabalhador preenche no celular ---------- */
select pg_temp.como(pg_temp.id('uTrabA'));
select pg_temp.falha($$select public.submit_inspection(jsonb_build_object('id', pg_temp.id('insp'), 'template_id', pg_temp.id('tpl'), 'concluir', true,
  'answers', jsonb_build_array(jsonb_build_object('item_id', pg_temp.id('it1'), 'answer', 'sim'), jsonb_build_object('item_id', pg_temp.id('it2'), 'answer', 'nao', 'comment', 'Buzina muda'))))$$,
  'modelo com equipamento exige a TAG', 'TAG');
select pg_temp.falha($$select public.submit_inspection(jsonb_build_object('id', pg_temp.id('insp'), 'template_id', pg_temp.id('tpl'), 'equipment_tag', 'EMP-01', 'concluir', true,
  'answers', jsonb_build_array(jsonb_build_object('item_id', pg_temp.id('it1'), 'answer', 'sim'), jsonb_build_object('item_id', pg_temp.id('it2'), 'answer', 'nao'))))$$,
  '"Não" sem observação é recusado', 'Descreva');
select pg_temp.ok((public.submit_inspection(jsonb_build_object('id', pg_temp.id('insp'), 'template_id', pg_temp.id('tpl'), 'equipment_tag', 'EMP-01', 'concluir', true,
  'answers', jsonb_build_array(jsonb_build_object('item_id', pg_temp.id('it1'), 'answer', 'sim'),
                               jsonb_build_object('item_id', pg_temp.id('it2'), 'answer', 'nao', 'comment', 'Buzina muda',
                                                  'photo_path', pg_temp.id('orgA') || '/inspecoes/' || pg_temp.id('insp') || '/f.jpg', 'photo_name', 'f.jpg')))))->>'desvios' = '1',
  'checklist concluído: o "Não" gerou 1 desvio');
select pg_temp.ok((public.submit_inspection(jsonb_build_object('id', pg_temp.id('insp'), 'template_id', pg_temp.id('tpl'), 'equipment_tag', 'EMP-01', 'concluir', true)))->>'repetido' = 'true',
  'reenvio do celular (sem internet) não duplica');
select pg_temp.ok((public.inspection_result(pg_temp.id('insp')))->>'percentual' = '50', 'atendimento = Sim ÷ (Sim + Não) = 50%');
select pg_temp.ok(public.can_read_evidence(pg_temp.id('orgA') || '/inspecoes/' || pg_temp.id('insp') || '/f.jpg'), 'quem fez o checklist vê a foto');

select pg_temp.admin();
select pg_temp.ok((select count(*) from public.events e where e.inspection_id = pg_temp.id('insp') and e.origin = 'checklist'
                   and e.equipment_tag = 'EMP-01' and e.description like '%Buzina muda%') = 1, 'desvio ligado ao checklist, com TAG e a condição observada');
select pg_temp.ok((select count(*) from public.event_files f join public.events e on e.id = f.event_id where e.inspection_id = pg_temp.id('insp')) = 1, 'foto do "Não" copiada para o desvio');
select pg_temp.ok((select count(*) from public.inspections where id = pg_temp.id('insp') and number = 1 and status = 'concluida') = 1, 'checklist numerado e concluído');

/* ---------- Desvio não perde o vínculo ---------- */
select pg_temp.como(pg_temp.id('uProfA'));
update public.events set inspection_id = null, inspection_answer_id = null where inspection_id = pg_temp.id('insp');
select pg_temp.ok((select count(*) from public.events where inspection_id = pg_temp.id('insp')) = 1, 'vínculo do desvio com o checklist não muda');
select pg_temp.ok((public.painel_indicadores(pg_temp.id('orgA'), extract(year from now())::int))->'inspecoes'->>'concluidas' = '1', 'Painel mostra 1 checklist concluído');

/* ---------- Assinatura trava o checklist ---------- */
select pg_temp.como(pg_temp.id('uTrabA'));
insert into public.inspection_signatures (organization_id, inspection_id, role, signer_name, signer_document, image)
values (pg_temp.id('orgA'), pg_temp.id('insp'), 'Operador', 'Pessoa Demo', '000', 'data:image/png;base64,AAAA');
select pg_temp.ok((select length(hash) from public.inspection_signatures where inspection_id = pg_temp.id('insp')) = 64, 'assinatura com hash sha256');
select pg_temp.como(pg_temp.id('uProfA'));
select pg_temp.falha($$update public.inspection_answers set comment = 'mudou' where inspection_id = pg_temp.id('insp') and position = 2$$,
  'checklist assinado não muda', 'assinada');
select pg_temp.falha($$delete from public.inspections where id = pg_temp.id('insp')$$, 'checklist assinado não é excluído', 'assinada');

/* ---------- Trabalhador só vê os dele ---------- */
select pg_temp.como(pg_temp.id('uGestA'));
select public.submit_inspection(jsonb_build_object('id', pg_temp.id('insp2'), 'template_id', pg_temp.id('tpl'), 'equipment_tag', 'EMP-02'));
select pg_temp.como(pg_temp.id('uTrabA'));
select pg_temp.ok((select count(*) from public.inspections) = 1, 'trabalhador vê só o checklist que ele fez');
select pg_temp.falha($$insert into public.checklist_templates (organization_id, name) values (pg_temp.id('orgA'), 'X')$$, 'trabalhador não cria modelo');

/* ---------- Auditor só consulta ---------- */
select pg_temp.como(pg_temp.id('uAudA'));
select pg_temp.ok((select count(*) from public.inspections) = 2, 'Auditor vê os checklists da empresa');
select pg_temp.falha($$select public.submit_inspection(jsonb_build_object('id', gen_random_uuid(), 'template_id', pg_temp.id('tpl'), 'equipment_tag', 'EMP-03'))$$,
  'Auditor não preenche checklist', 'Auditor');

/* ---------- Administrador sem verificação em duas etapas ---------- */
select pg_temp.sem_mfa(pg_temp.id('uProfA'));
select pg_temp.falha($$insert into public.checklist_templates (organization_id, name) values (pg_temp.id('orgA'), 'Sem MFA')$$,
  'Profissional EHS sem MFA não grava modelo', 'duas etapas');

/* ---------- Demo B não vê nada da Demo A ---------- */
select pg_temp.como(pg_temp.id('uProfB'));
select pg_temp.ok((select count(*) from public.checklist_templates) = 0, 'Demo B não vê modelos da Demo A');
select pg_temp.ok((select count(*) from public.inspections) = 0, 'Demo B não vê checklists da Demo A');
select pg_temp.ok((select count(*) from public.inspection_answers) = 0, 'Demo B não vê respostas da Demo A');
select pg_temp.ok(not public.can_read_evidence(pg_temp.id('orgA') || '/inspecoes/' || pg_temp.id('insp') || '/f.jpg'), 'Demo B não vê a foto da Demo A');
select pg_temp.ok(public.inspection_result(pg_temp.id('insp')) is null, 'Demo B não lê o resultado da Demo A');
select pg_temp.falha($$select public.submit_inspection(jsonb_build_object('id', gen_random_uuid(), 'template_id', pg_temp.id('tpl'), 'equipment_tag', 'X'))$$,
  'Demo B não usa modelo da Demo A', 'não encontrado');
select pg_temp.falha($$insert into public.checklist_items (organization_id, template_id, question) values (pg_temp.id('orgB'), pg_temp.id('tpl'), 'Invasão?')$$,
  'Demo B não põe item no modelo da Demo A', 'outra empresa');
select pg_temp.falha($$select public.conclude_inspection(pg_temp.id('insp2'))$$, 'Demo B não conclui checklist da Demo A', 'permissão');

/* ---------- Empresa com o módulo desligado ---------- */
select pg_temp.como(pg_temp.id('uDonoC'));
select pg_temp.falha($$insert into public.checklist_templates (organization_id, name) values (pg_temp.id('orgC'), 'Modelo C')$$,
  'módulo desligado: não grava checklist', 'não está liberado');

/* ---------- Empresa suspensa ---------- */
select pg_temp.admin();
update public.organizations set status = 'suspenso' where id = pg_temp.id('orgA');
select pg_temp.como(pg_temp.id('uGestA'));
select pg_temp.falha($$insert into public.checklist_templates (organization_id, name) values (pg_temp.id('orgA'), 'Modelo novo')$$, 'empresa suspensa não grava', 'suspensa');
update public.inspections set notes = 'x' where id = pg_temp.id('insp2');
select pg_temp.admin();
select pg_temp.ok((select notes from public.inspections where id = pg_temp.id('insp2')) is null, 'empresa suspensa: alteração não tem efeito');
select pg_temp.como(pg_temp.id('uGestA'));
select pg_temp.ok((select count(*) from public.inspections) = 0, 'empresa suspensa: checklists ficam escondidos');

select pg_temp.admin();
select '0053: todos os testes passaram' as resultado;
rollback;
