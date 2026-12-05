-- EHS One · testes do 0051 (estado da empresa, módulo no banco, isolamento Empresa Demo A × Demo B)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Só dados fictícios.
-- Resultado esperado: a última linha mostra "0051: todos os testes passaram".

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

-- Dados fictícios: Empresa Demo A e Empresa Demo B, cada uma com registros em todos os módulos da V1.
insert into ids values
  ('uA', gen_random_uuid()), ('uTrabA', gen_random_uuid()), ('uB', gen_random_uuid()), ('uPlat', gen_random_uuid()),
  ('orgA', gen_random_uuid()), ('orgB', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@demo.local' from ids where k like 'u%';
insert into public.organizations (id, name, plan, status) values
  (pg_temp.id('orgA'), 'Empresa Demo A', 'profissional', 'ativo'),
  (pg_temp.id('orgB'), 'Empresa Demo B', 'profissional', 'ativo');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('uA'), 'admin_ehs'), (pg_temp.id('orgA'), pg_temp.id('uTrabA'), 'trabalhador'),
  (pg_temp.id('orgB'), pg_temp.id('uB'), 'admin_ehs');
insert into public.platform_admins (user_id) values (pg_temp.id('uPlat'));

create function pg_temp.semear(org uuid, dono uuid) returns void language plpgsql as $$
declare
  un uuid; se uuid; jr uuid; wk uuid; pr uuid; ac uuid; ri uuid; ap uuid; act uuid; pi uuid; ev uuid; apr uuid; pt uuid;
begin
  insert into public.units (organization_id, name) values (org, 'Unidade Demo') returning id into un;
  insert into public.sectors (organization_id, unit_id, name) values (org, un, 'Setor Demo') returning id into se;
  insert into public.job_roles (organization_id, name) values (org, 'Função Demo') returning id into jr;
  insert into public.workers (organization_id, full_name, user_id) values (org, 'Pessoa Demo', dono) returning id into wk;
  insert into public.processes (organization_id, sector_id, name) values (org, se, 'Processo Demo') returning id into pr;
  insert into public.activities (organization_id, process_id, name) values (org, pr, 'Atividade Demo') returning id into ac;
  insert into public.risks (organization_id, activity_id, risk_type, hazard, probability, severity)
    values (org, ac, 'acidente', 'Perigo Demo', 2, 2) returning id into ri;
  insert into public.risk_job_roles (organization_id, risk_id, job_role_id) values (org, ri, jr);
  insert into public.action_plans (organization_id, title, origin) values (org, 'Plano Demo', 'pgr') returning id into ap;
  insert into public.actions (organization_id, plan_id, origin, problem, action) values (org, ap, 'pgr', 'Problema Demo', 'Ação Demo') returning id into act;
  insert into public.action_evidences (organization_id, action_id, note) values (org, act, 'Evidência Demo');
  insert into public.ppe_items (organization_id, name, stock) values (org, 'Luva Demo', 10) returning id into pi;
  insert into public.ppe_job_roles (organization_id, ppe_item_id, job_role_id) values (org, pi, jr);
  insert into public.ppe_deliveries (organization_id, ppe_item_id, worker_id, quantity, reason) values (org, pi, wk, 1, 'primeira');
  insert into public.events (organization_id, kind, description, reported_by) values (org, 'desvio_seguranca', 'Desvio Demo', dono) returning id into ev;
  insert into public.event_files (organization_id, event_id, file_path) values (org, ev, org || '/eventos/' || ev || '/foto.jpg');
  insert into public.event_investigations (organization_id, event_id) values (org, ev);
  insert into public.event_causes (organization_id, event_id, description) values (org, ev, 'Causa Demo');
  insert into public.aprs (organization_id, title, created_by) values (org, 'APR Demo', dono) returning id into apr;
  insert into public.apr_steps (organization_id, apr_id, step, hazard, controls, severity, probability)
    values (org, apr, 'Etapa Demo', 'Perigo Demo', 'Controle Demo', 2, 2);
  insert into public.task_signatures (organization_id, apr_id, worker_id, role) values (org, apr, wk, 'emitente');
  insert into public.work_permits (organization_id, kind, description, valid_from, valid_until, requested_by)
    values (org, 'altura', 'PT Demo', now(), now() + interval '8 hours', dono) returning id into pt;
  insert into public.permit_checks (organization_id, permit_id, question) values (org, pt, 'Pergunta Demo');
  insert into public.member_capabilities (organization_id, user_id, capability, granted_by) values (org, dono, 'emitir_pt', dono);
  insert into ids values ('apr_' || org, apr), ('pt_' || org, pt), ('wk_' || org, wk), ('un_' || org, un);
  insert into storage.objects (bucket_id, name) values ('evidencias', org || '/eventos/' || ev || '/foto.jpg');
end $$;
insert into storage.buckets (id, name) values ('evidencias', 'evidencias') on conflict do nothing;
select pg_temp.semear(pg_temp.id('orgA'), pg_temp.id('uA'));
select pg_temp.semear(pg_temp.id('orgB'), pg_temp.id('uB'));

-- Todas as tabelas da empresa (as que têm organization_id), exceto o histórico, que tem regra própria.
create temp table tabelas as
  select c.table_name::text as t from information_schema.columns c
  join information_schema.tables x on x.table_schema = c.table_schema and x.table_name = c.table_name and x.table_type = 'BASE TABLE'
  where c.table_schema = 'public' and c.column_name = 'organization_id';
grant select on tabelas to authenticated;

-- Conta, como o usuário atual, quantas linhas de uma empresa aparecem em cada tabela.
create function pg_temp.visiveis(org uuid) returns table (t text, n bigint) language plpgsql as $$
declare r record; c bigint;
begin
  for r in select tabelas.t from tabelas order by 1 loop
    begin
      execute format('select count(*) from public.%I where organization_id = $1', r.t) into c using org;
    exception when insufficient_privilege then
      c := 0;  -- tabela sem acesso nenhum pela API também conta como "não vê"
    end;
    t := r.t; n := c; return next;
  end loop;
end $$;
grant execute on function pg_temp.visiveis(uuid) to authenticated;

/* ---------- Isolamento: Empresa Demo B não vê nem mexe na Empresa Demo A ---------- */
select pg_temp.admin();
select pg_temp.ok((select count(*) from tabelas) >= 25, 'conferência cobre todas as tabelas da empresa (' || (select count(*) from tabelas) || ')');
select pg_temp.como(pg_temp.id('uB'));
select pg_temp.ok(not exists (select 1 from pg_temp.visiveis(pg_temp.id('orgA')) where n > 0),
  'Demo B não lê nenhuma linha da Demo A em nenhuma tabela: '
  || coalesce((select string_agg(t, ', ') from pg_temp.visiveis(pg_temp.id('orgA')) where n > 0), 'nenhuma'));
select pg_temp.ok((select count(*) from pg_temp.visiveis(pg_temp.id('orgB')) where n > 0) >= 20, 'Demo B lê os próprios registros');
select pg_temp.ok((select count(*) from public.organizations where id = pg_temp.id('orgA')) = 0, 'Demo B não vê a ficha da Demo A');
select pg_temp.ok((select count(*) from storage.objects where name like pg_temp.id('orgA') || '/%') = 0, 'Demo B não vê fotos da Demo A');
select pg_temp.falha($$insert into storage.objects (bucket_id, name) values ('evidencias', pg_temp.id('orgA') || '/eventos/x/invasao.jpg')$$,
  'Demo B não envia foto para a pasta da Demo A');
select pg_temp.falha($$insert into public.units (organization_id, name) values (pg_temp.id('orgA'), 'Invasão')$$, 'Demo B não cria registro na Demo A');
select pg_temp.falha($$insert into public.events (organization_id, kind, description, reported_by) values (pg_temp.id('orgA'), 'desvio_seguranca', 'Invasão', pg_temp.id('uB'))$$,
  'Demo B não relata evento na Demo A');
update public.units set name = 'Invadido' where organization_id = pg_temp.id('orgA');
update public.work_permits set description = 'Invadido' where organization_id = pg_temp.id('orgA');
delete from public.aprs where organization_id = pg_temp.id('orgA');
select pg_temp.falha($$update public.units set organization_id = pg_temp.id('orgA') where organization_id = pg_temp.id('orgB')$$,
  'Demo B não muda registro próprio para a Demo A', 'row-level security');
select pg_temp.admin();
select pg_temp.ok((select count(*) from public.units where name = 'Invadido') = 0
  and (select count(*) from public.work_permits where description = 'Invadido') = 0
  and (select count(*) from public.aprs where organization_id = pg_temp.id('orgA')) = 1
  and (select count(*) from public.units where organization_id = pg_temp.id('orgA')) = 1,
  'alterar ou apagar registros da Demo A pela Demo B não tem efeito');
select pg_temp.como(pg_temp.id('uB'));
select pg_temp.falha(format($c$select public.finalize_apr('%s')$c$, (select v from ids where k = 'apr_' || pg_temp.id('orgA'))),
  'Demo B não finaliza APR da Demo A');

/* ---------- Estado da empresa ---------- */
-- quem é da empresa não muda o próprio estado
select pg_temp.como(pg_temp.id('uA'));
do $$ begin
  update public.organizations set status = 'piloto', trial_ends_at = now() + interval '1 year' where id = pg_temp.id('orgA');
exception when others then null; end $$;
select pg_temp.admin();
select pg_temp.ok((select status from public.organizations where id = pg_temp.id('orgA')) = 'ativo', 'empresa não muda a própria situação');
select pg_temp.como(pg_temp.id('uA'));
select pg_temp.falha($$select public.admin_set_status(pg_temp.id('orgA'), 'ativo')$$, 'só a equipe EHS One usa admin_set_status', 'equipe EHS One');
select pg_temp.como(pg_temp.id('uPlat'));
select pg_temp.falha($$select public.admin_set_status(pg_temp.id('orgA'), 'suspenso')$$, 'suspender exige motivo', 'motivo');

-- suspenso: bloqueio total (decisão do Raul em 05/12), dados guardados
select public.admin_set_status(pg_temp.id('orgA'), 'suspenso', null, 'Teste de suspensão (dados fictícios)');
select pg_temp.como(pg_temp.id('uA'));
select pg_temp.ok(public.org_situacao(pg_temp.id('orgA')) = 'suspenso', 'situação suspensa');
select pg_temp.ok((select count(*) from public.aprs) = 0 and (select count(*) from public.ppe_items) = 0, 'suspensa: APR e EPI não aparecem');
select pg_temp.ok((select count(*) from storage.objects where name like pg_temp.id('orgA') || '/%') = 0, 'suspensa: fotos não aparecem');
select pg_temp.falha($$insert into public.units (organization_id, name) values (pg_temp.id('orgA'), 'Nova')$$, 'suspensa: não cria cadastro', 'suspensa');
select pg_temp.falha($$insert into public.aprs (organization_id, title, created_by) values (pg_temp.id('orgA'), 'Nova', pg_temp.id('uA'))$$, 'suspensa: não cria APR', 'suspensa');
select pg_temp.falha($$insert into storage.objects (bucket_id, name) values ('evidencias', pg_temp.id('orgA') || '/eventos/x/nova.jpg')$$, 'suspensa: não envia foto');
select pg_temp.ok((select status from public.organizations where id = pg_temp.id('orgA')) = 'suspenso', 'suspensa: o sistema ainda sabe a situação para mostrar a tela do plano');
select pg_temp.admin();
select pg_temp.ok((select count(*) from public.aprs where organization_id = pg_temp.id('orgA')) = 1, 'suspensa: os dados continuam guardados no banco');
select pg_temp.como(pg_temp.id('uB'));
insert into public.units (organization_id, name) values (pg_temp.id('orgB'), 'Unidade B2');
select pg_temp.ok((select count(*) from public.aprs) = 1, 'suspender a Demo A não afeta a Demo B');

-- cancelado: bloqueio total, dados guardados
select pg_temp.como(pg_temp.id('uPlat'));
select public.admin_set_status(pg_temp.id('orgA'), 'cancelado', null, 'Teste de cancelamento (dados fictícios)');
select pg_temp.como(pg_temp.id('uA'));
select pg_temp.ok(not exists (select 1 from pg_temp.visiveis(pg_temp.id('orgA')) v
                              where n > 0 and v.t not in ('memberships', 'invitations', 'plan_requests', 'privacy_consents', 'audit_log',
                                                          'member_capabilities', 'organization_modules', 'form_definitions', 'form_definition_versions')),
  'cancelada: nenhum registro de módulo aparece: '
  || coalesce((select string_agg(v.t, ', ') from pg_temp.visiveis(pg_temp.id('orgA')) v where n > 0
                and v.t not in ('memberships', 'invitations', 'plan_requests', 'privacy_consents', 'audit_log',
                                'member_capabilities', 'organization_modules', 'form_definitions', 'form_definition_versions')), 'nenhum'));
select pg_temp.ok((select count(*) from public.memberships where organization_id = pg_temp.id('orgA')) >= 1
  and (select status from public.organizations where id = pg_temp.id('orgA')) = 'cancelado',
  'cancelada: o sistema ainda sabe a situação para mostrar a tela do plano');
select pg_temp.ok((select count(*) from storage.objects where name like pg_temp.id('orgA') || '/%') = 0, 'cancelada: fotos não aparecem');
select pg_temp.falha($$insert into public.events (organization_id, kind, description, reported_by) values (pg_temp.id('orgA'), 'desvio_seguranca', 'x', pg_temp.id('uA'))$$,
  'cancelada: não grava', 'cancelada');
select pg_temp.admin();
select pg_temp.ok((select count(*) from public.aprs where organization_id = pg_temp.id('orgA')) = 1, 'cancelada: os dados continuam guardados no banco');

-- teste (trial) vencido: bloqueado; piloto no prazo: liberado
select pg_temp.como(pg_temp.id('uPlat'));
select public.admin_set_status(pg_temp.id('orgA'), 'trial', (current_date - 1));
select pg_temp.falha($$select public.admin_set_status(pg_temp.id('orgA'), 'piloto')$$, 'piloto com prazo vencido exige nova data', 'até quando');
select pg_temp.como(pg_temp.id('uA'));
select pg_temp.ok(public.org_situacao(pg_temp.id('orgA')) = 'vencido' and (select count(*) from public.aprs) = 0, 'teste vencido: bloqueado');
select pg_temp.falha($$insert into public.units (organization_id, name) values (pg_temp.id('orgA'), 'x')$$, 'teste vencido: não grava', 'prazo');
select pg_temp.como(pg_temp.id('uPlat'));
select public.admin_set_status(pg_temp.id('orgA'), 'piloto', (current_date + 60), 'Piloto de 60 dias');
select pg_temp.como(pg_temp.id('uA'));
insert into public.units (organization_id, name) values (pg_temp.id('orgA'), 'Unidade do piloto');
select pg_temp.ok((select count(*) from public.aprs) = 1 and (select count(*) from public.units where name = 'Unidade do piloto') = 1,
  'piloto no prazo: lê e grava');

/* ---------- Módulo conferido no banco ---------- */
select pg_temp.como(pg_temp.id('uPlat'));
select public.admin_set_module(pg_temp.id('orgA'), 'epi', false);
select pg_temp.como(pg_temp.id('uA'));
select pg_temp.ok((select count(*) from public.ppe_items) = 0 and (select count(*) from public.ppe_deliveries) = 0,
  'sem o módulo EPI, as tabelas de EPI não aparecem');
select pg_temp.falha($$insert into public.ppe_items (organization_id, name) values (pg_temp.id('orgA'), 'x')$$, 'sem o módulo EPI, não grava EPI', 'não está liberado');
select pg_temp.ok((select count(*) from public.aprs) = 1, 'sem o EPI, o resto continua');
select pg_temp.como(pg_temp.id('uB'));
select pg_temp.ok((select count(*) from public.ppe_items) = 1, 'tirar o EPI da Demo A não afeta a Demo B');
select pg_temp.como(pg_temp.id('uPlat'));
select public.admin_set_module(pg_temp.id('orgA'), 'epi', null);
select pg_temp.como(pg_temp.id('uA'));
select pg_temp.ok((select count(*) from public.ppe_items) = 1, 'módulo de volta: os dados reaparecem');

select pg_temp.admin();
select '0051: todos os testes passaram' as resultado;
rollback;
