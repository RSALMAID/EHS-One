-- EHS One · testes do 0045 (assinaturas refeitas a cada nova versão)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Banco de teste: stub + 0001…0045.
-- Resultado esperado: a última linha mostra "0045: todos os testes passaram".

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

insert into ids values
  ('u_autor', gen_random_uuid()), ('u_emit', gen_random_uuid()), ('u_resp', gen_random_uuid()), ('u_outro', gen_random_uuid()),
  ('orgA', gen_random_uuid()), ('apr', gen_random_uuid()), ('apr2', gen_random_uuid()),
  ('wA', gen_random_uuid()), ('wE', gen_random_uuid()), ('wR', gen_random_uuid()),
  ('sE', gen_random_uuid()), ('sR', gen_random_uuid()), ('sE2', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@teste.local' from ids where k like 'u\_%';
insert into public.organizations (id, name) values (pg_temp.id('orgA'), 'Empresa A');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('u_autor'), 'trabalhador'), (pg_temp.id('orgA'), pg_temp.id('u_emit'), 'trabalhador'),
  (pg_temp.id('orgA'), pg_temp.id('u_resp'), 'trabalhador'), (pg_temp.id('orgA'), pg_temp.id('u_outro'), 'trabalhador');
insert into public.workers (id, organization_id, full_name, user_id) values
  (pg_temp.id('wA'), pg_temp.id('orgA'), 'Autor', pg_temp.id('u_autor')),
  (pg_temp.id('wE'), pg_temp.id('orgA'), 'Emissor', pg_temp.id('u_emit')),
  (pg_temp.id('wR'), pg_temp.id('orgA'), 'Responsável', pg_temp.id('u_resp'));


select pg_temp.como(pg_temp.id('u_autor'));
insert into public.aprs (id, organization_id, title, description, location, created_by, blocos)
values (pg_temp.id('apr'), pg_temp.id('orgA'), 'Troca de telhas', 'Trocar telhas do galpão', 'Galpão 2', pg_temp.id('u_autor'),
$j${"geral":{"posto_emergencia":"Portaria 1"},
 "limitacoes":{"aptidao":true,"treinamento":true,"escopo":true},
 "ambiente":{"condicao":"bom","existe_risco":false},
 "perigos":{"altura":{"presente":true,"riscos":["queda_pessoa"],"controles":["ancoragem"]},
  "eletrico":{"presente":false,"riscos":[],"controles":[]},"quente":{"presente":false,"riscos":[],"controles":[]},
  "confinado":{"presente":false,"riscos":[],"controles":[]},"movel":{"presente":false,"riscos":[],"controles":[]},
  "carga":{"presente":false,"riscos":[],"controles":[]},"quimico":{"presente":false,"riscos":[],"controles":[]},
  "mecanico":{"presente":false,"riscos":[],"controles":[]},"escavacao":{"presente":false,"riscos":[],"controles":[]},
  "ruido_calor":{"presente":false,"riscos":[],"controles":[]},"ergonomia":{"presente":false,"riscos":[],"controles":[]},
  "biologico":{"presente":false,"riscos":[],"controles":[]},"outros":{"presente":false,"riscos":[],"controles":[]}},
 "epis":{"nenhum":true},
 "energias":{"precisa":false}}$j$::jsonb);
select pg_temp.ok(public.apr_blocos_falta(pg_temp.id('apr')) = '', 'blocos completos: nada falta');

select pg_temp.falha(format($c$select public.finalize_apr('%s')$c$, pg_temp.id('apr')), 'sem assinaturas não finaliza', 'Emissor');

insert into public.task_signatures (id, organization_id, apr_id, worker_id, role) values
  (pg_temp.id('sE'), pg_temp.id('orgA'), pg_temp.id('apr'), pg_temp.id('wE'), 'emitente'),
  (pg_temp.id('sR'), pg_temp.id('orgA'), pg_temp.id('apr'), pg_temp.id('wR'), 'responsavel');
select pg_temp.como(pg_temp.id('u_emit'));
select public.sign_task(pg_temp.id('sE'), 'teste');
select pg_temp.falha(format($c$select public.finalize_apr('%s')$c$, pg_temp.id('apr')), 'só o Emissor assinou: falta o Responsável', 'Responsável');
select pg_temp.como(pg_temp.id('u_outro'));
select pg_temp.falha(format($c$select public.finalize_apr('%s')$c$, pg_temp.id('apr')), 'quem não participa não finaliza', 'Sem permissão');
select pg_temp.como(pg_temp.id('u_resp'));
select public.sign_task(pg_temp.id('sR'), 'teste');

-- bloco incompleto trava
select pg_temp.como(pg_temp.id('u_autor'));
update public.aprs set blocos = jsonb_set(blocos, '{limitacoes,escopo}', 'false') where id = pg_temp.id('apr');
select pg_temp.como(pg_temp.id('u_emit')); -- desde a 0047 só quem assinou finaliza
select pg_temp.falha(format($c$select public.finalize_apr('%s')$c$, pg_temp.id('apr')), 'condição pessoal "Não" trava a finalização', 'condições pessoais');
select pg_temp.como(pg_temp.id('u_autor'));
update public.aprs set blocos = jsonb_set(blocos, '{limitacoes,escopo}', 'true') where id = pg_temp.id('apr');
update public.aprs set blocos = blocos #- '{perigos,quimico}' where id = pg_temp.id('apr');
select pg_temp.como(pg_temp.id('u_emit')); -- desde a 0047 só quem assinou finaliza
select pg_temp.falha(format($c$select public.finalize_apr('%s')$c$, pg_temp.id('apr')), 'perigo sem resposta trava a finalização', 'quimico');
select pg_temp.como(pg_temp.id('u_autor'));
update public.aprs set blocos = jsonb_set(blocos, '{perigos,quimico}', '{"presente":true,"riscos":[],"controles":[]}') where id = pg_temp.id('apr');
select pg_temp.como(pg_temp.id('u_emit')); -- desde a 0047 só quem assinou finaliza
select pg_temp.falha(format($c$select public.finalize_apr('%s')$c$, pg_temp.id('apr')), 'perigo presente sem risco trava', 'sem risco');
select pg_temp.como(pg_temp.id('u_autor'));
update public.aprs set blocos = jsonb_set(blocos, '{perigos,quimico}', '{"presente":false,"riscos":[],"controles":[]}') where id = pg_temp.id('apr');

-- finaliza
select pg_temp.como(pg_temp.id('u_emit')); -- desde a 0047 só quem assinou finaliza
select pg_temp.ok(public.finalize_apr(pg_temp.id('apr')) = 1, 'finaliza com as abas completas e as duas assinaturas');
select pg_temp.como(pg_temp.id('u_autor'));
select pg_temp.admin();
select pg_temp.ok((select status::text from public.aprs where id = pg_temp.id('apr')) = 'aprovada'
  and (select revision from public.aprs where id = pg_temp.id('apr')) = 1, 'APR fica finalizada na revisão 1');
select pg_temp.ok((select snapshot #>> '{blocos,geral,posto_emergencia}' from public.apr_revisions where apr_id = pg_temp.id('apr')) = 'Portaria 1'
  and (select length(hash) from public.apr_revisions where apr_id = pg_temp.id('apr')) = 64, 'revisão congelada com blocos e código de verificação');
-- retrato com assinaturas
select pg_temp.ok((select jsonb_array_length(snapshot -> 'assinaturas') from public.apr_revisions where apr_id = pg_temp.id('apr') and revision = 1) = 2,
  'retrato da versão 1 guarda quem assinou');

-- nova versão: equipe continua, assinaturas saem
select pg_temp.como(pg_temp.id('u_autor'));
select public.start_apr_revision(pg_temp.id('apr'), 'Turno 2',
  '{"escopo_local":{"resposta":false},"equipamento_equipe":{"resposta":false},"atividade_simultanea":{"resposta":false},"controle_nao_confirmado":{"resposta":false}}'::jsonb);
select pg_temp.admin();
select pg_temp.ok((select count(*) from public.task_signatures where apr_id = pg_temp.id('apr')) = 2
  and (select count(*) from public.task_signatures where apr_id = pg_temp.id('apr') and signed_at is null) = 2,
  'nova versão: a equipe continua, todos sem assinatura');
select pg_temp.ok((select count(*) from public.task_signatures where superseded_apr_id = pg_temp.id('apr') and superseded_revision = 1 and signed_at is not null) = 2,
  'assinaturas da versão 1 guardadas no histórico');
select pg_temp.falha(format($c$update public.task_signatures set signed_at = null where superseded_apr_id = '%s'$c$, pg_temp.id('apr')),
  'assinatura do histórico não muda', 'histórico');
select pg_temp.como(pg_temp.id('u_autor'));
select pg_temp.falha(format($c$select public.finalize_apr('%s')$c$, pg_temp.id('apr')), 'nova versão sem assinaturas não finaliza', 'Emissor');
select pg_temp.ok((select count(*) from public.task_signatures where superseded_apr_id = pg_temp.id('apr')) = 0,
  'quem edita a APR não vê as linhas do histórico pela tela');
select pg_temp.como(pg_temp.id('u_emit'));
select public.sign_task((select id from public.task_signatures where apr_id = pg_temp.id('apr') and worker_id = pg_temp.id('wE')), 'teste');
select pg_temp.como(pg_temp.id('u_autor'));
select pg_temp.falha(format($c$select public.finalize_apr('%s')$c$, pg_temp.id('apr')), 'só o Emissor assinou de novo: falta o Responsável', 'Responsável');
select pg_temp.como(pg_temp.id('u_resp'));
select public.sign_task((select id from public.task_signatures where apr_id = pg_temp.id('apr') and worker_id = pg_temp.id('wR')), 'teste');
select pg_temp.ok(public.finalize_apr(pg_temp.id('apr')) = 2, 'com as duas assinaturas novas, finaliza como revisão 2');
select pg_temp.admin();
select pg_temp.ok((select jsonb_array_length(snapshot -> 'assinaturas') from public.apr_revisions where apr_id = pg_temp.id('apr') and revision = 2) = 2
  and (select jsonb_array_length(snapshot -> 'assinaturas') from public.apr_revisions where apr_id = pg_temp.id('apr') and revision = 1) = 2,
  'retrato de cada versão guarda as suas assinaturas');

-- terceira versão: de novo sem assinaturas; histórico com as duas versões
select pg_temp.como(pg_temp.id('u_autor'));
select public.start_apr_revision(pg_temp.id('apr'), 'Turno 3',
  '{"escopo_local":{"resposta":false},"equipamento_equipe":{"resposta":false},"atividade_simultanea":{"resposta":false},"controle_nao_confirmado":{"resposta":false}}'::jsonb);
select pg_temp.admin();
select pg_temp.ok((select count(*) from public.task_signatures where apr_id = pg_temp.id('apr') and signed_at is not null) = 0
  and (select count(distinct superseded_revision) from public.task_signatures where superseded_apr_id = pg_temp.id('apr')) = 2,
  'versão 3 começa sem assinaturas; histórico tem as versões 1 e 2');

-- migração em APR que já estava em nova versão com assinaturas antigas
insert into public.task_signatures (organization_id, apr_id, worker_id, role, signed_at)
  select pg_temp.id('orgA'), pg_temp.id('apr'), pg_temp.id('wA'), 'executante', now() - interval '10 days';
\ir ../migrations/0045_apr_assinaturas_por_versao.sql
select pg_temp.ok((select signed_at from public.task_signatures where apr_id = pg_temp.id('apr') and worker_id = pg_temp.id('wA')) is null,
  'rodar o 0045 de novo leva assinaturas antigas da versão em rascunho para o histórico');

select '0045: todos os testes passaram' as resultado;
rollback;
