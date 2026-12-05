-- EHS One · testes do 0038 (APR por etapas com revisões)
--
-- Roda tudo dentro de uma transação e desfaz no fim (ROLLBACK): não deixa dados no banco.
-- Feito para o banco de teste (00_stub_supabase.sql + migrações 0001…0038). Também pode rodar
-- no SQL Editor do Supabase, porque termina em ROLLBACK, mas o lugar certo é o banco de teste.
-- Resultado esperado: a última linha mostra "0038: todos os testes passaram".

begin;

-- Ferramentas de teste (temporárias)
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
  ('u_adm', gen_random_uuid()), ('u_gestor', gen_random_uuid()), ('u_aprovador', gen_random_uuid()),
  ('u_trab', gen_random_uuid()), ('u_admB', gen_random_uuid()),
  ('orgA', gen_random_uuid()), ('orgB', gen_random_uuid()), ('wTrab', gen_random_uuid()), ('wSup', gen_random_uuid()),
  ('apr', gen_random_uuid()), ('aprVelha', gen_random_uuid()), ('e1', gen_random_uuid()), ('e2', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@teste.local' from ids where k like 'u\_%';
insert into public.organizations (id, name) values (pg_temp.id('orgA'), 'Empresa A'), (pg_temp.id('orgB'), 'Empresa B');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('u_adm'), 'admin_ehs'),
  (pg_temp.id('orgA'), pg_temp.id('u_gestor'), 'gestor'),
  (pg_temp.id('orgA'), pg_temp.id('u_aprovador'), 'gestor'),
  (pg_temp.id('orgA'), pg_temp.id('u_trab'), 'trabalhador'),
  (pg_temp.id('orgB'), pg_temp.id('u_admB'), 'admin_ehs');
insert into public.workers (id, organization_id, full_name, user_id) values
  (pg_temp.id('wTrab'), pg_temp.id('orgA'), 'João Executante', pg_temp.id('u_trab')),
  (pg_temp.id('wSup'), pg_temp.id('orgA'), 'Ana Supervisora', null);
insert into public.member_capabilities (organization_id, user_id, capability, granted_by)
values (pg_temp.id('orgA'), pg_temp.id('u_aprovador'), 'aprovar_apr', pg_temp.id('u_adm'));

/* ---------- Elaboração ---------- */
select pg_temp.como(pg_temp.id('u_trab'));
insert into public.aprs (id, organization_id, title, location, created_by)
values (pg_temp.id('apr'), pg_temp.id('orgA'), 'Troca de telhas', 'Galpão 2', pg_temp.id('u_trab'));
insert into public.apr_steps (id, organization_id, apr_id, position, step, hazard, harm, severity, probability, controls, additional_controls)
values (pg_temp.id('e1'), pg_temp.id('orgA'), pg_temp.id('apr'), 1, 'Subir no telhado', 'Queda de altura', 'Fratura', 5, 3, 'Linha de vida', 'Rede de proteção'),
       (pg_temp.id('e2'), pg_temp.id('orgA'), pg_temp.id('apr'), 2, 'Retirar telha', 'Corte', 'Lesão na mão', 2, 3, 'Luva', null);
select pg_temp.ok((select bool_and(validation_status = 'pendente') from public.apr_steps where apr_id = pg_temp.id('apr')), 'etapas nascem pendentes');
select pg_temp.falha(format($c$update public.apr_steps set validation_status = 'validada' where id = '%s'$c$, pg_temp.id('e1')),
  'autor não valida a própria etapa', 'pela aprovação');
update public.aprs set status = 'aguardando_aprovacao' where id = pg_temp.id('apr');
select pg_temp.como(pg_temp.id('u_adm'));
select pg_temp.falha(format($c$update public.aprs set status = 'aprovada' where id = '%s'$c$, pg_temp.id('apr')),
  'nem o admin aprova por atualização direta', 'botões do fluxo');

/* ---------- Quem aprova ---------- */
select pg_temp.como(pg_temp.id('u_gestor'));
select pg_temp.falha(format($c$select public.approve_apr('%s')$c$, pg_temp.id('apr')), 'gestor sem a permissão não aprova', 'Sem permissão');
select pg_temp.falha(format($c$update public.aprs set status = 'aprovada' where id = '%s'$c$, pg_temp.id('apr')),
  'gestor também não aprova direto', 'botões do fluxo');
select pg_temp.como(pg_temp.id('u_admB'));
select pg_temp.falha(format($c$select public.approve_apr('%s')$c$, pg_temp.id('apr')), 'outra empresa não aprova', 'Sem permissão');

select pg_temp.como(pg_temp.id('u_aprovador'));
select pg_temp.falha(format($c$select public.return_apr('%s', ' ')$c$, pg_temp.id('apr')), 'devolver exige explicação', 'Explique');
select pg_temp.falha(format($c$select public.approve_apr('%s')$c$, pg_temp.id('apr')), 'aprovar exige janela', 'janela');
-- 0057: APR em revisão fica travada; o fluxo legado de aprovação por gestor edita só por dentro do servidor.
select set_config('ehs.apr_rpc', '1', true); update public.aprs set window_start = '2026-12-10 08:00-03', window_end = '2026-12-10 17:00-03' where id = pg_temp.id('apr'); select set_config('ehs.apr_rpc', '', true);
select pg_temp.falha(format($c$select public.approve_apr('%s')$c$, pg_temp.id('apr')), 'aprovar exige expostos e risco residual', 'pessoas expostas');
select set_config('ehs.apr_rpc', '1', true); update public.apr_steps set exposed = 'Telhadista e ajudante', residual_severity = 5, residual_probability = 1 where apr_id = pg_temp.id('apr'); select set_config('ehs.apr_rpc', '', true);
select pg_temp.falha(format($c$select public.approve_apr('%s')$c$, pg_temp.id('apr')), 'controle adicional exige quem implementa e verifica', 'quem implementa');
select set_config('ehs.apr_rpc', '1', true); update public.apr_steps set implement_owner_id = pg_temp.id('wTrab'), verify_owner_id = pg_temp.id('wSup') where id = pg_temp.id('e1'); select set_config('ehs.apr_rpc', '', true);
select pg_temp.ok(public.approve_apr(pg_temp.id('apr'), 'ok') = 1, 'permissão "aprovar APR" aprova: revisão 1');
select pg_temp.ok((select status = 'aprovada' and revision = 1 from public.aprs where id = pg_temp.id('apr')), 'APR aprovada na revisão 1');
select pg_temp.ok((select bool_and(validation_status = 'validada') from public.apr_steps where apr_id = pg_temp.id('apr')), 'etapas validadas na aprovação');
select pg_temp.ok((select length(hash) = 64 and snapshot->'cabecalho'->>'title' = 'Troca de telhas'
                   and jsonb_array_length(snapshot->'etapas') = 2 and snapshot->'etapas'->0->>'verify_owner' = 'Ana Supervisora'
                   from public.apr_revisions where apr_id = pg_temp.id('apr') and revision = 1), 'retrato completo com hash');

/* ---------- Aprovada não muda ---------- */
select pg_temp.como(pg_temp.id('u_adm'));
select pg_temp.falha(format($c$update public.aprs set title = 'Outra' where id = '%s'$c$, pg_temp.id('apr')), 'cabeçalho aprovado não muda', 'nova revisão');
select pg_temp.falha(format($c$update public.apr_steps set controls = 'nada' where id = '%s'$c$, pg_temp.id('e2')), 'etapa aprovada não muda', 'nova revisão');
select pg_temp.falha(format($c$insert into public.apr_steps (organization_id, apr_id, position, step, hazard, severity, probability, controls)
  values ('%s', '%s', 3, 'x', 'x', 1, 1, 'x')$c$, pg_temp.id('orgA'), pg_temp.id('apr')), 'não entra etapa em APR aprovada', 'nova revisão');
select pg_temp.falha(format($c$delete from public.apr_steps where id = '%s'$c$, pg_temp.id('e2')), 'não sai etapa de APR aprovada', 'nova revisão');
select pg_temp.falha(format($c$update public.aprs set status = 'rascunho' where id = '%s'$c$, pg_temp.id('apr')), 'aprovada não volta a rascunho direto', 'nova revisão');
select pg_temp.falha(format($c$update public.apr_revisions set reason = 'x' where apr_id = '%s'$c$, pg_temp.id('apr')), 'revisão gravada não muda', 'permission denied');
select pg_temp.falha(format($c$delete from public.apr_revisions where apr_id = '%s'$c$, pg_temp.id('apr')), 'revisão gravada não é excluída', 'permission denied');

/* ---------- Nova revisão ---------- */
create function pg_temp.resp(s boolean, j text default null) returns jsonb language sql as $$
  select jsonb_build_object('resposta', s, 'justificativa', j) $$;
grant execute on function pg_temp.resp(boolean, text) to authenticated;
select pg_temp.falha(format($c$select public.start_apr_revision('%s', 'mudou', '{"escopo_local":{"resposta":false}}')$c$, pg_temp.id('apr')),
  'revisão exige as quatro perguntas', 'todas as perguntas');
select pg_temp.falha(format($c$select public.start_apr_revision('%s', 'mudou', jsonb_build_object('escopo_local', pg_temp.resp(true),
  'equipamento_equipe', pg_temp.resp(false), 'atividade_simultanea', pg_temp.resp(false), 'controle_nao_confirmado', pg_temp.resp(false)))$c$,
  pg_temp.id('apr')), '"sim" sem justificativa é recusado', 'justificativa');
select pg_temp.ok(public.start_apr_revision(pg_temp.id('apr'), 'Entrou guindaste',
  jsonb_build_object('escopo_local', pg_temp.resp(false), 'equipamento_equipe', pg_temp.resp(true, 'Guindaste no lugar de andaime'),
    'atividade_simultanea', pg_temp.resp(false), 'controle_nao_confirmado', pg_temp.resp(false)), array[pg_temp.id('e1')]) = 2,
  'abre a revisão 2');
select pg_temp.ok((select status = 'rascunho' from public.aprs where id = pg_temp.id('apr'))
  and (select validation_status from public.apr_steps where id = pg_temp.id('e1')) = 'afetada'
  and (select validation_status from public.apr_steps where id = pg_temp.id('e2')) = 'pendente',
  'APR volta a rascunho; etapa afetada marcada e as outras pendentes');
select pg_temp.falha(format($c$update public.aprs set status = 'aguardando_aprovacao' where id = '%s'$c$, pg_temp.id('apr')),
  'não envia com etapa afetada sem revisar', 'afetadas');
update public.apr_steps set controls = 'Linha de vida e cesto do guindaste' where id = pg_temp.id('e1');
select pg_temp.ok((select validation_status from public.apr_steps where id = pg_temp.id('e1')) = 'pendente', 'etapa editada volta a pendente');
update public.aprs set status = 'aguardando_aprovacao' where id = pg_temp.id('apr');
select pg_temp.ok(public.approve_apr(pg_temp.id('apr')) = 2, 'revisão 2 aprovada');
select pg_temp.ok((select snapshot->'etapas'->0->>'controls' from public.apr_revisions where apr_id = pg_temp.id('apr') and revision = 1) = 'Linha de vida'
  and (select snapshot->'etapas'->0->>'controls' from public.apr_revisions where apr_id = pg_temp.id('apr') and revision = 2) = 'Linha de vida e cesto do guindaste',
  'a revisão anterior continua legível com o conteúdo antigo');
select pg_temp.ok((select reason = 'Entrou guindaste' and questions->'equipamento_equipe'->>'justificativa' = 'Guindaste no lugar de andaime'
  from public.apr_revisions where apr_id = pg_temp.id('apr') and revision = 2), 'motivo e respostas gravados na revisão');
select pg_temp.ok((select revision_reason is null from public.aprs where id = pg_temp.id('apr')), 'revisão em andamento limpa após aprovar');

/* ---------- APR aprovada antes do 0038 ---------- */
select pg_temp.admin();
select set_config('ehs.apr_rpc', '1', true);
insert into public.aprs (id, organization_id, title, created_by, status, reviewed_by, reviewed_at)
values (pg_temp.id('aprVelha'), pg_temp.id('orgA'), 'APR antiga', pg_temp.id('u_trab'), 'aprovada', pg_temp.id('u_adm'), now() - interval '30 days');
insert into public.apr_steps (organization_id, apr_id, position, step, hazard, severity, probability, controls, validation_status)
values (pg_temp.id('orgA'), pg_temp.id('aprVelha'), 1, 'Passo', 'Perigo', 2, 2, 'Controle', 'validada');
select set_config('ehs.apr_rpc', '', true);
select pg_temp.como(pg_temp.id('u_trab'));
select public.start_apr_revision(pg_temp.id('aprVelha'), 'Atualizar',
  jsonb_build_object('escopo_local', pg_temp.resp(false), 'equipamento_equipe', pg_temp.resp(false),
    'atividade_simultanea', pg_temp.resp(false), 'controle_nao_confirmado', pg_temp.resp(false)));
select pg_temp.ok((select count(*) from public.apr_revisions where apr_id = pg_temp.id('aprVelha') and revision = 1
                   and reason like 'Versão aprovada antes%' and approved_by = pg_temp.id('u_adm')) = 1,
  'APR aprovada antes do 0038 guarda a versão vigente como revisão 1 ao abrir a nova');

/* ---------- Leitura ---------- */
select pg_temp.como(pg_temp.id('u_admB'));
select pg_temp.ok((select count(*) from public.apr_revisions) = 0, 'outra empresa não lê as revisões');

/* ---------- Encerrar: desde o 0057 só pelo botão (entrega da tarefa) ---------- */
select pg_temp.como(pg_temp.id('u_adm'));
select pg_temp.falha(format($c$update public.aprs set status = 'encerrada' where id = '%s'$c$, pg_temp.id('apr')),
  'encerrar não é atualização direta', 'botões do fluxo');

select pg_temp.admin();
select '0038: todos os testes passaram' as resultado;
rollback;
