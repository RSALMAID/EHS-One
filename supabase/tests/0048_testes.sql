-- EHS One · testes do 0048 (consulta pública da APR pelo QR)
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Banco de teste: stub + 0001…0048.
-- Resultado esperado: a última linha mostra "0048: todos os testes passaram".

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
  ('u_dono', gen_random_uuid()), ('u_gestor', gen_random_uuid()), ('u_perm', gen_random_uuid()), ('u_autor', gen_random_uuid()),
  ('u_emit', gen_random_uuid()), ('u_resp', gen_random_uuid()), ('u_outro', gen_random_uuid()),
  ('orgA', gen_random_uuid()), ('un1', gen_random_uuid()), ('un2', gen_random_uuid()), ('se1', gen_random_uuid()), ('se2', gen_random_uuid()),
  ('apr', gen_random_uuid()), ('apr2', gen_random_uuid()), ('wE', gen_random_uuid()), ('wR', gen_random_uuid()),
  ('sE', gen_random_uuid()), ('sR', gen_random_uuid()), ('sE2', gen_random_uuid()), ('sR2', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@teste.local' from ids where k like 'u\_%';
insert into public.organizations (id, name) values (pg_temp.id('orgA'), 'Empresa A');
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.id('orgA'), pg_temp.id('u_dono'), 'proprietario'), (pg_temp.id('orgA'), pg_temp.id('u_gestor'), 'gestor'),
  (pg_temp.id('orgA'), pg_temp.id('u_perm'), 'gestor'), (pg_temp.id('orgA'), pg_temp.id('u_autor'), 'trabalhador'),
  (pg_temp.id('orgA'), pg_temp.id('u_emit'), 'trabalhador'), (pg_temp.id('orgA'), pg_temp.id('u_resp'), 'trabalhador'),
  (pg_temp.id('orgA'), pg_temp.id('u_outro'), 'trabalhador');
insert into public.units (id, organization_id, name) values
  (pg_temp.id('un1'), pg_temp.id('orgA'), 'Unidade 1'), (pg_temp.id('un2'), pg_temp.id('orgA'), 'Unidade 2');
insert into public.sectors (id, organization_id, unit_id, name) values
  (pg_temp.id('se1'), pg_temp.id('orgA'), pg_temp.id('un1'), 'Manutenção'), (pg_temp.id('se2'), pg_temp.id('orgA'), pg_temp.id('un2'), 'Utilidades');
insert into public.workers (id, organization_id, full_name, user_id) values
  (pg_temp.id('wE'), pg_temp.id('orgA'), 'Carlos Alberto Pereira', pg_temp.id('u_emit')),
  (pg_temp.id('wR'), pg_temp.id('orgA'), 'Maria da Silva Souza', pg_temp.id('u_resp'));

-- Duas APRs completas, uma em cada unidade, assinadas pelo Emissor e pelo Responsável
select pg_temp.como(pg_temp.id('u_autor'));
insert into public.aprs (id, organization_id, sector_id, title, description, location, created_by, blocos)
select v, pg_temp.id('orgA'), case k when 'apr' then pg_temp.id('se1') else pg_temp.id('se2') end,
  'Troca de telhas', 'Trocar telhas do galpão', 'Galpão 2', pg_temp.id('u_autor'),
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
 "energias":{"precisa":false}}$j$::jsonb
from ids where k in ('apr', 'apr2');
insert into public.task_signatures (id, organization_id, apr_id, worker_id, role) values
  (pg_temp.id('sE'), pg_temp.id('orgA'), pg_temp.id('apr'), pg_temp.id('wE'), 'emitente'),
  (pg_temp.id('sR'), pg_temp.id('orgA'), pg_temp.id('apr'), pg_temp.id('wR'), 'responsavel'),
  (pg_temp.id('sE2'), pg_temp.id('orgA'), pg_temp.id('apr2'), pg_temp.id('wE'), 'emitente'),
  (pg_temp.id('sR2'), pg_temp.id('orgA'), pg_temp.id('apr2'), pg_temp.id('wR'), 'responsavel');
select pg_temp.como(pg_temp.id('u_emit'));
select public.sign_task(pg_temp.id('sE'), 'teste'); select public.sign_task(pg_temp.id('sE2'), 'teste');
select pg_temp.como(pg_temp.id('u_resp'));
select public.sign_task(pg_temp.id('sR'), 'teste'); select public.sign_task(pg_temp.id('sR2'), 'teste');


select pg_temp.admin();
create function pg_temp.anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claim.sub', '', true);
end $$;
grant execute on function pg_temp.anon() to authenticated;
grant select on ids to anon;
grant execute on all functions in schema pg_temp to anon;

select pg_temp.ok(public.nome_curto('Maria da Silva Souza') = 'Maria S.' and public.nome_curto('Ana') = 'Ana', 'nome abreviado');

-- Finaliza a APR 1; a APR 2 fica em rascunho
select pg_temp.como(pg_temp.id('u_emit'));
select public.finalize_apr(pg_temp.id('apr'));

-- Código de consulta: criado por quem é da empresa
select pg_temp.como(pg_temp.id('u_autor'));
insert into ids select 'tok', token from public.apr_public_link(pg_temp.id('apr'));
insert into ids select 'tok2', token from public.apr_public_link(pg_temp.id('apr2'));
select pg_temp.ok((select token from public.apr_public_link(pg_temp.id('apr'))) = pg_temp.id('tok'), 'o código não muda a cada abertura');
select pg_temp.ok((select enabled from public.apr_public_link(pg_temp.id('apr'))), 'consulta nasce ligada');

-- Sem login
select pg_temp.anon();
select pg_temp.ok(public.apr_public_view(pg_temp.id('tok')) ->> 'tarefa' = 'Troca de telhas', 'sem login vê a tarefa');
select pg_temp.ok(public.apr_public_view(pg_temp.id('tok')) ->> 'situacao' = 'vigente', 'versão vigente');
select pg_temp.ok(public.apr_public_view(pg_temp.id('tok')) -> 'perigos' ? 'altura'
  and not (public.apr_public_view(pg_temp.id('tok')) -> 'perigos' ? 'eletrico'), 'só os perigos presentes');
select pg_temp.ok(public.apr_public_view(pg_temp.id('tok'))::text not like '%Souza%'
  and public.apr_public_view(pg_temp.id('tok'))::text not like '%Alberto%'
  and public.apr_public_view(pg_temp.id('tok'))::text like '%Maria S.%', 'nomes só abreviados');
select pg_temp.ok(public.apr_public_view(pg_temp.id('tok'))::text not like '%teste.local%', 'sem e-mail');
select pg_temp.ok(public.apr_public_view(pg_temp.id('tok2')) is null, 'APR sem versão finalizada não aparece');
select pg_temp.ok(public.apr_public_view(gen_random_uuid()) is null, 'código inventado não acha nada');
select pg_temp.falha('select * from public.apr_public_links', 'sem login não lê a tabela de códigos', 'permission denied');
select pg_temp.falha(format($c$select public.apr_public_link('%s')$c$, pg_temp.id('apr')), 'sem login não cria código', 'permission denied');

-- Desligar
select pg_temp.como(pg_temp.id('u_outro'));
select pg_temp.falha('select * from public.apr_public_links', 'logado também não lê a tabela direto', 'permission denied');
select pg_temp.falha(format($c$select public.set_apr_public('%s', false)$c$, pg_temp.id('apr')), 'quem não participa não desliga', 'Sem permissão');
select pg_temp.como(pg_temp.id('u_resp'));
select public.set_apr_public(pg_temp.id('apr'), false);
select pg_temp.anon();
select pg_temp.ok(public.apr_public_view(pg_temp.id('tok')) is null, 'desligada: a consulta não mostra nada');
select pg_temp.como(pg_temp.id('u_dono'));
select public.set_apr_public(pg_temp.id('apr'), true);
select pg_temp.anon();
select pg_temp.ok(public.apr_public_view(pg_temp.id('tok')) is not null, 'religada: volta a mostrar com o mesmo código');

select '0048: todos os testes passaram' as resultado;
rollback;
