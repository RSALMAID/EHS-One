-- EHS One · testes do 0035 (frentes, permissões, motor de modelos, fotos)
--
-- Roda tudo dentro de uma transação e desfaz no fim (ROLLBACK): não deixa dados no banco.
-- Feito para o banco de teste (00_stub_supabase.sql + migrações 0001…0035). Também pode rodar
-- no SQL Editor do Supabase, porque termina em ROLLBACK, mas o lugar certo é o banco de teste.
-- Resultado esperado: a última linha mostra "0035: todos os testes passaram".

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
create temp table ids (k text primary key, v uuid);
grant select, insert on ids to authenticated;
create function pg_temp.id(k text) returns uuid language sql as $$ select v from ids where ids.k = $1 $$;
grant execute on function pg_temp.id(text) to authenticated;

insert into ids values
  ('u_gestorA', gen_random_uuid()), ('u_trabA', gen_random_uuid()), ('u_trab2A', gen_random_uuid()),
  ('u_contrX', gen_random_uuid()), ('u_contrY', gen_random_uuid()), ('u_gestorB', gen_random_uuid()),
  ('u_admA', gen_random_uuid()),
  ('orgA', gen_random_uuid()), ('orgB', gen_random_uuid()), ('unitA', gen_random_uuid()), ('unitA2', gen_random_uuid()),
  ('setorA', gen_random_uuid()), ('setorB', gen_random_uuid()), ('cX', gen_random_uuid()), ('cY', gen_random_uuid()),
  ('wTrabA', gen_random_uuid()), ('wTrab2A', gen_random_uuid()), ('wX', gen_random_uuid()), ('wB', gen_random_uuid());

insert into auth.users (id, email) select v, k || '@teste.local' from ids where k like 'u\_%';
insert into public.organizations (id, name) values (pg_temp.id('orgA'), 'Empresa A'), (pg_temp.id('orgB'), 'Empresa B');
insert into public.units (id, organization_id, name) values
  (pg_temp.id('unitA'), pg_temp.id('orgA'), 'Unidade A1'), (pg_temp.id('unitA2'), pg_temp.id('orgA'), 'Unidade A2');
insert into public.sectors (id, organization_id, unit_id, name) values (pg_temp.id('setorA'), pg_temp.id('orgA'), pg_temp.id('unitA'), 'Manutenção');
insert into public.units (organization_id, name) values (pg_temp.id('orgB'), 'Unidade B');
insert into public.sectors (id, organization_id, unit_id, name)
  select pg_temp.id('setorB'), pg_temp.id('orgB'), id, 'Setor B' from public.units where organization_id = pg_temp.id('orgB');
insert into public.contractors (id, organization_id, name) values
  (pg_temp.id('cX'), pg_temp.id('orgA'), 'Contratada X'), (pg_temp.id('cY'), pg_temp.id('orgA'), 'Contratada Y');
insert into public.memberships (organization_id, user_id, role, contractor_id) values
  (pg_temp.id('orgA'), pg_temp.id('u_gestorA'), 'gestor', null),
  (pg_temp.id('orgA'), pg_temp.id('u_admA'), 'admin_ehs', null),
  (pg_temp.id('orgA'), pg_temp.id('u_trabA'), 'trabalhador', null),
  (pg_temp.id('orgA'), pg_temp.id('u_trab2A'), 'trabalhador', null),
  (pg_temp.id('orgA'), pg_temp.id('u_contrX'), 'contratada', pg_temp.id('cX')),
  (pg_temp.id('orgA'), pg_temp.id('u_contrY'), 'contratada', pg_temp.id('cY')),
  (pg_temp.id('orgB'), pg_temp.id('u_gestorB'), 'gestor', null);
insert into public.workers (id, organization_id, full_name, user_id, contractor_id, is_contractor) values
  (pg_temp.id('wTrabA'), pg_temp.id('orgA'), 'Trabalhador A', pg_temp.id('u_trabA'), null, false),
  (pg_temp.id('wTrab2A'), pg_temp.id('orgA'), 'Trabalhador 2 A', pg_temp.id('u_trab2A'), null, false),
  (pg_temp.id('wX'), pg_temp.id('orgA'), 'Terceiro X', null, pg_temp.id('cX'), true),
  (pg_temp.id('wB'), pg_temp.id('orgB'), 'Trabalhador B', null, null, false);

/* ---------- Frentes: criar e ver ---------- */
select pg_temp.como(pg_temp.id('u_gestorA'));
insert into public.work_fronts (organization_id, title, unit_id, sector_id, location, contractor_id, responsible_worker_id, created_by)
values (pg_temp.id('orgA'), 'Troca de rolamento', pg_temp.id('unitA'), pg_temp.id('setorA'), 'Bomba 3', pg_temp.id('cX'), pg_temp.id('wTrabA'), pg_temp.id('u_gestorA'));
insert into public.work_fronts (organization_id, title, contractor_id, created_by)
values (pg_temp.id('orgA'), 'Pintura do galpão', pg_temp.id('cY'), pg_temp.id('u_gestorA'));
select pg_temp.admin();
insert into ids select 'f1', id from public.work_fronts where title = 'Troca de rolamento';
insert into ids select 'f2', id from public.work_fronts where title = 'Pintura do galpão';
select pg_temp.ok((select number from public.work_fronts where id = pg_temp.id('f1')) = 1, 'frente recebe número 1 na empresa');

select pg_temp.como(pg_temp.id('u_gestorA'));
insert into public.front_members (organization_id, front_id, worker_id, role)
values (pg_temp.id('orgA'), pg_temp.id('f1'), pg_temp.id('wX'), 'executante');

select pg_temp.como(pg_temp.id('u_gestorB'));
select pg_temp.ok((select count(*) from public.work_fronts) = 0, 'gestor da empresa B não vê frentes da empresa A');
select pg_temp.falha($$insert into public.front_members (organization_id, front_id, worker_id) values (pg_temp.id('orgA'), pg_temp.id('f1'), pg_temp.id('wTrabA'))$$,
  'gestor da empresa B não inclui pessoas em frente da empresa A');
select pg_temp.falha($$insert into public.work_fronts (organization_id, title, created_by) values (pg_temp.id('orgA'), 'Invasão', pg_temp.id('u_gestorB'))$$,
  'gestor da empresa B não cria frente na empresa A');

select pg_temp.como(pg_temp.id('u_gestorA'));
select pg_temp.falha($$insert into public.front_members (organization_id, front_id, worker_id) values (pg_temp.id('orgA'), pg_temp.id('f1'), pg_temp.id('wB'))$$,
  'trabalhador de outra empresa não entra na equipe', 'outra empresa');
select pg_temp.falha($$insert into public.work_fronts (organization_id, title, sector_id, created_by) values (pg_temp.id('orgA'), 'X', pg_temp.id('setorB'), pg_temp.id('u_gestorA'))$$,
  'frente não aponta para setor de outra empresa', 'outra empresa');

select pg_temp.como(pg_temp.id('u_trabA'));
select pg_temp.ok((select count(*) from public.work_fronts) = 1, 'responsável vê só a frente dele');
update public.work_fronts set status = 'em_preparacao' where id = pg_temp.id('f1');
select pg_temp.ok((select status from public.work_fronts where id = pg_temp.id('f1')) = 'planejada',
  'trabalhador comum tenta alterar a frente e nada muda');

select pg_temp.como(pg_temp.id('u_trab2A'));
select pg_temp.ok((select count(*) from public.work_fronts) = 0, 'trabalhador fora da frente não vê a frente');

select pg_temp.como(pg_temp.id('u_contrX'));
select pg_temp.ok((select array_agg(title) from public.work_fronts) = array['Troca de rolamento'], 'contratada X vê só a frente em que executa');
select pg_temp.como(pg_temp.id('u_contrY'));
select pg_temp.ok((select array_agg(title) from public.work_fronts) = array['Pintura do galpão'], 'contratada Y não vê a frente da contratada X');
select pg_temp.ok((select count(*) from public.front_members) = 0, 'contratada Y não vê a equipe da frente da X');

/* ---------- Frentes: situação ---------- */
select pg_temp.como(pg_temp.id('u_gestorA'));
select pg_temp.falha($$update public.work_fronts set status = 'encerrada', closing_notes = 'x' where id = pg_temp.id('f1')$$,
  'frente planejada não pula para encerrada', 'não permitida');
select pg_temp.falha($$update public.work_fronts set status = 'cancelada' where id = pg_temp.id('f2')$$,
  'cancelar exige motivo', 'motivo');
update public.work_fronts set status = 'em_preparacao' where id = pg_temp.id('f1');
update public.work_fronts set status = 'em_execucao' where id = pg_temp.id('f1');
select pg_temp.falha($$update public.work_fronts set status = 'encerrada' where id = pg_temp.id('f1')$$,
  'encerrar exige a condição final', 'condição final');
update public.work_fronts set status = 'encerrada', closing_notes = 'Serviço concluído, área liberada pelo responsável.' where id = pg_temp.id('f1');
select pg_temp.ok((select closed_at is not null and closed_by = pg_temp.id('u_gestorA') from public.work_fronts where id = pg_temp.id('f1')),
  'encerramento grava data e autor do servidor');
select pg_temp.falha($$update public.work_fronts set title = 'mudou' where id = pg_temp.id('f1')$$,
  'frente encerrada não muda mais', 'não pode mais');
select pg_temp.falha($$insert into public.front_members (organization_id, front_id, worker_id) values (pg_temp.id('orgA'), pg_temp.id('f1'), pg_temp.id('wTrabA'))$$,
  'frente encerrada não muda a equipe', 'fechada');
select pg_temp.falha($$delete from public.work_fronts where id = pg_temp.id('f2')$$, 'frente não se apaga (só cancela)', 'permission denied');

/* ---------- Dossiê: requisitos ---------- */
select pg_temp.como(pg_temp.id('u_gestorA'));
select pg_temp.ok((select situation from public.front_requirements(pg_temp.id('f2')) where code = 'apr') = 'nao_verificado',
  'sem APR vinculada a situação é "não verificado", não "atendido"');
select pg_temp.ok((select situation from public.front_requirements(pg_temp.id('f2')) where code = 'responsavel') = 'nao_atendido',
  'sem responsável a situação é "não atendido"');
select pg_temp.ok((select situation from public.front_requirements(pg_temp.id('f1')) where code like 'liberacao:%') = 'nao_atendido',
  'terceiro sem integração e ASO aparece como não liberado');
select pg_temp.ok((select evidence from public.front_requirements(pg_temp.id('f1')) where code like 'liberacao:%') like '%sem integração%',
  'a equipe vê o motivo do bloqueio do terceiro');
select pg_temp.como(pg_temp.id('u_contrX'));
select pg_temp.ok((select evidence from public.front_requirements(pg_temp.id('f1')) where code like 'liberacao:%') not like '%ASO%',
  'a contratada não vê o motivo de saúde do bloqueio');
select pg_temp.como(pg_temp.id('u_contrY'));
select pg_temp.ok((select count(*) from public.front_requirements(pg_temp.id('f1'))) = 0, 'contratada Y não lê requisitos da frente da X');

/* ---------- Vínculo front_id nos registros ---------- */
select pg_temp.como(pg_temp.id('u_trab2A'));
select pg_temp.falha($$insert into public.aprs (organization_id, title, created_by, front_id) values (pg_temp.id('orgA'), 'APR', pg_temp.id('u_trab2A'), pg_temp.id('f2'))$$,
  'trabalhador não liga APR a frente que não vê', 'não tem acesso');
select pg_temp.como(pg_temp.id('u_gestorB'));
select pg_temp.falha($$insert into public.aprs (organization_id, title, created_by, front_id) values (pg_temp.id('orgB'), 'APR', pg_temp.id('u_gestorB'), pg_temp.id('f2'))$$,
  'APR da empresa B não aponta para frente da empresa A', 'outra empresa');
select pg_temp.como(pg_temp.id('u_gestorA'));
insert into public.aprs (organization_id, title, created_by, front_id) values (pg_temp.id('orgA'), 'APR pintura', pg_temp.id('u_gestorA'), pg_temp.id('f2'));
select pg_temp.ok((select situation from public.front_requirements(pg_temp.id('f2')) where code = 'apr') = 'nao_atendido',
  'APR em rascunho vinculada: "não atendido" (ainda não aprovada)');

/* ---------- client_op_id: reenvio do celular não duplica ---------- */
select pg_temp.como(pg_temp.id('u_trabA'));
insert into ids values ('op1', gen_random_uuid());
insert into public.events (organization_id, kind, description, reported_by, client_op_id)
values (pg_temp.id('orgA'), 'desvio_seguranca', 'Guarda-corpo solto', pg_temp.id('u_trabA'), pg_temp.id('op1'));
select pg_temp.falha($$insert into public.events (organization_id, kind, description, reported_by, client_op_id) values (pg_temp.id('orgA'), 'desvio_seguranca', 'Guarda-corpo solto', pg_temp.id('u_trabA'), pg_temp.id('op1'))$$,
  'o mesmo envio (client_op_id) não grava duas vezes', 'events_op_idx');

/* ---------- Permissões operacionais ---------- */
select pg_temp.como(pg_temp.id('u_gestorA'));
select pg_temp.falha($$insert into public.member_capabilities (organization_id, user_id, capability, granted_by) values (pg_temp.id('orgA'), pg_temp.id('u_gestorA'), 'emitir_pt', pg_temp.id('u_gestorA'))$$,
  'gestor não concede permissão a si mesmo');
select pg_temp.como(pg_temp.id('u_admA'));
insert into public.member_capabilities (organization_id, user_id, capability, unit_id, granted_by)
values (pg_temp.id('orgA'), pg_temp.id('u_gestorA'), 'emitir_pt', pg_temp.id('unitA'), pg_temp.id('u_admA'));
select pg_temp.falha($$insert into public.member_capabilities (organization_id, user_id, capability, granted_by) values (pg_temp.id('orgA'), pg_temp.id('u_gestorB'), 'emitir_pt', pg_temp.id('u_admA'))$$,
  'não concede permissão a quem não é da empresa', 'não é membro');
select pg_temp.como(pg_temp.id('u_gestorA'));
select pg_temp.ok(public.has_capability(pg_temp.id('orgA'), 'emitir_pt', pg_temp.id('unitA')), 'permissão vale na unidade concedida');
select pg_temp.ok(not public.has_capability(pg_temp.id('orgA'), 'emitir_pt', pg_temp.id('unitA2')), 'permissão não vale em outra unidade');
select pg_temp.como(pg_temp.id('u_admA'));
select pg_temp.falha($$update public.member_capabilities set revoked_at = now() where user_id = pg_temp.id('u_gestorA')$$,
  'revogar exige motivo', 'motivo da revogação');
update public.member_capabilities set revoked_at = now(), revoke_reason = 'Mudou de função' where user_id = pg_temp.id('u_gestorA');
select pg_temp.como(pg_temp.id('u_gestorA'));
select pg_temp.ok(not public.has_capability(pg_temp.id('orgA'), 'emitir_pt', pg_temp.id('unitA')), 'permissão revogada deixa de valer');

/* ---------- Motor de modelos ---------- */
select pg_temp.admin();
insert into ids select 'v_chk', v.id from public.form_definition_versions v
  join public.form_definitions d on d.id = v.definition_id where d.code = 'checklist.pre_uso_equipamento' and d.organization_id is null;
select pg_temp.ok((select count(*) from public.form_definition_versions where organization_id is null
                   and status = 'publicado' and validation = 'pendente_validacao_local') = 5,
  'cinco modelos iniciais publicados e pendentes de validação local');

select pg_temp.como(pg_temp.id('u_trabA'));
select pg_temp.ok((select count(*) from public.form_definitions where organization_id is null) = 5, 'qualquer membro lê a biblioteca global');
select pg_temp.como(pg_temp.id('u_admA'));
update public.form_definition_versions set status = 'retirado', retire_reason = 'teste' where id = pg_temp.id('v_chk');
select pg_temp.ok((select status from public.form_definition_versions where id = pg_temp.id('v_chk')) = 'publicado',
  'empresa tenta retirar modelo global e nada muda');
select pg_temp.admin();
select pg_temp.falha($$update public.form_definition_versions set schema = '{"x":1}'::jsonb where id = pg_temp.id('v_chk')$$,
  'versão publicada não muda nem pelo banco', 'não muda');
select pg_temp.falha($$update public.form_definition_versions set validation = 'validado_cliente', validation_note = 'ok' where id = pg_temp.id('v_chk')$$,
  'modelo global não é marcado como validado', 'copie');

select pg_temp.como(pg_temp.id('u_admA'));
insert into ids select 'd_copia', public.clone_form_version(pg_temp.id('v_chk'), pg_temp.id('orgA'), null, 'Pré-uso empilhadeira');
select pg_temp.admin();
insert into ids select 'v_copia', id from public.form_definition_versions where definition_id = pg_temp.id('d_copia');
select pg_temp.como(pg_temp.id('u_admA'));
select pg_temp.ok((select status from public.form_definition_versions where id = pg_temp.id('v_copia')) = 'rascunho', 'cópia nasce em rascunho');
update public.form_definition_versions set schema = schema || '{"ajuste":"empresa A"}'::jsonb where id = pg_temp.id('v_copia');
select pg_temp.falha($$update public.form_definition_versions set status = 'publicado' where id = pg_temp.id('v_copia')$$,
  'rascunho não pula direto para publicado', 'não permitida');
update public.form_definition_versions set status = 'revisao' where id = pg_temp.id('v_copia');
update public.form_definition_versions set status = 'publicado' where id = pg_temp.id('v_copia');
select pg_temp.ok((select content_hash is not null and published_by = pg_temp.id('u_admA') from public.form_definition_versions where id = pg_temp.id('v_copia')),
  'publicação grava autor e hash do conteúdo');
select pg_temp.falha($$update public.form_definition_versions set validation = 'validado_cliente' where id = pg_temp.id('v_copia')$$,
  'validar exige justificativa', 'justificativa');
select pg_temp.como(pg_temp.id('u_gestorA'));
update public.form_definition_versions set validation = 'validado_cliente', validation_note = 'PRO-001 rev 3' where id = pg_temp.id('v_copia');
select pg_temp.ok((select validation from public.form_definition_versions where id = pg_temp.id('v_copia')) = 'pendente_validacao_local',
  'gestor sem permissão tenta validar modelo e nada muda');
select pg_temp.como(pg_temp.id('u_admA'));
update public.form_definition_versions set validation = 'validado_cliente', validation_note = 'Conferido com PRO-001 rev 3' where id = pg_temp.id('v_copia');
select pg_temp.ok((select validated_by = pg_temp.id('u_admA') from public.form_definition_versions where id = pg_temp.id('v_copia')), 'validação registra quem validou');
insert into public.form_definition_versions (definition_id, version, status, schema)
values (pg_temp.id('d_copia'), 2, 'revisao', '{"versao":2}'::jsonb);
update public.form_definition_versions set status = 'publicado' where definition_id = pg_temp.id('d_copia') and version = 2;
select pg_temp.ok((select status from public.form_definition_versions where id = pg_temp.id('v_copia')) = 'retirado',
  'publicar a versão 2 retira a versão 1, que continua guardada');
select pg_temp.como(pg_temp.id('u_gestorB'));
select pg_temp.ok((select count(*) from public.form_definitions where organization_id is not null) = 0, 'empresa B não vê modelos da empresa A');

-- Registro usa a versão e não troca depois
select pg_temp.como(pg_temp.id('u_trabA'));
select pg_temp.falha($$insert into public.inspections (organization_id, template_id, created_by, form_version_id)
  select pg_temp.id('orgA'), gen_random_uuid(), pg_temp.id('u_trabA'), pg_temp.id('v_copia')$$,
  'registro não usa versão retirada');

/* ---------- Fotos (bucket evidencias) ---------- */
select pg_temp.admin();
insert into storage.buckets (id, name) values ('evidencias', 'evidencias') on conflict do nothing;
insert into ids select 'ev1', id from public.events where client_op_id = pg_temp.id('op1');
insert into storage.objects (bucket_id, name) values
  ('evidencias', pg_temp.id('orgA') || '/eventos/' || pg_temp.id('ev1') || '/foto.jpg'),
  ('evidencias', pg_temp.id('orgA') || '/outra-coisa/foto.jpg');
select pg_temp.como(pg_temp.id('u_trabA'));
select pg_temp.ok((select count(*) from storage.objects where name like '%/eventos/%') = 1, 'quem relatou vê a foto do próprio relato');
select pg_temp.como(pg_temp.id('u_contrX'));
select pg_temp.ok((select count(*) from storage.objects) = 0, 'contratada não vê fotos de relatos de outros');
select pg_temp.como(pg_temp.id('u_trab2A'));
select pg_temp.ok((select count(*) from storage.objects) = 0, 'outro trabalhador não vê a foto');
select pg_temp.como(pg_temp.id('u_gestorA'));
select pg_temp.ok((select count(*) from storage.objects) = 2, 'equipe da empresa vê todas as fotos');
select pg_temp.como(pg_temp.id('u_gestorB'));
select pg_temp.ok((select count(*) from storage.objects) = 0, 'outra empresa não vê nenhuma foto');

/* ---------- Auditoria ---------- */
select pg_temp.admin();
select pg_temp.ok((select count(*) from public.audit_log where table_name = 'work_fronts' and record_id = pg_temp.id('f1')) >= 4,
  'cada mudança da frente fica no histórico (audit_log)');

select '0035: todos os testes passaram' as resultado;
rollback;
