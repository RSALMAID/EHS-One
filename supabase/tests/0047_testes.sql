-- EHS One · testes do 0047 (permissão "Aprovar e finalizar APR")
-- Roda dentro de uma transação e desfaz no fim (ROLLBACK). Banco de teste: stub + 0001…0047.
-- Resultado esperado: a última linha mostra "0047: todos os testes passaram".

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
  (pg_temp.id('wE'), pg_temp.id('orgA'), 'Emissor', pg_temp.id('u_emit')),
  (pg_temp.id('wR'), pg_temp.id('orgA'), 'Responsável', pg_temp.id('u_resp'));

-- Lista de pessoas: só administrador
select pg_temp.como(pg_temp.id('u_dono'));
select pg_temp.ok((select count(*) from public.org_people(pg_temp.id('orgA'))) = 7, 'proprietário vê as 7 pessoas com login');
select pg_temp.ok((select full_name from public.org_people(pg_temp.id('orgA')) where user_id = pg_temp.id('u_emit')) = 'Emissor',
  'nome vem da ficha do trabalhador');
select pg_temp.como(pg_temp.id('u_gestor'));
select pg_temp.ok((select count(*) from public.org_people(pg_temp.id('orgA'))) = 0, 'gestor não lista as pessoas');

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

-- Quem pode finalizar
select pg_temp.como(pg_temp.id('u_emit'));
select pg_temp.ok(public.can_finalize_apr(pg_temp.id('apr')), 'Emissor que assinou finaliza');
select pg_temp.como(pg_temp.id('u_resp'));
select pg_temp.ok(public.can_finalize_apr(pg_temp.id('apr')), 'Responsável que assinou finaliza');
select pg_temp.como(pg_temp.id('u_dono'));
select pg_temp.ok(public.can_finalize_apr(pg_temp.id('apr')), 'proprietário finaliza');
select pg_temp.como(pg_temp.id('u_autor'));
select pg_temp.ok(not public.can_finalize_apr(pg_temp.id('apr')), 'autor do rascunho sem a permissão não finaliza');
select pg_temp.como(pg_temp.id('u_outro'));
select pg_temp.ok(not public.can_finalize_apr(pg_temp.id('apr')), 'quem não participa não finaliza');
select pg_temp.como(pg_temp.id('u_gestor'));
select pg_temp.ok(not public.can_finalize_apr(pg_temp.id('apr')), 'gestor sem a permissão não finaliza');
select pg_temp.falha(format($c$select public.finalize_apr('%s')$c$, pg_temp.id('apr')), 'gestor sem a permissão é recusado', 'Aprovar e finalizar APR');

-- Conceder: só administrador
select pg_temp.falha(format($c$insert into public.member_capabilities (organization_id, user_id, capability) values ('%s', '%s', 'aprovar_apr')$c$,
  pg_temp.id('orgA'), pg_temp.id('u_gestor')), 'gestor não se dá permissão', 'row-level security');
select pg_temp.como(pg_temp.id('u_dono'));
insert into public.member_capabilities (organization_id, user_id, capability, unit_id)
values (pg_temp.id('orgA'), pg_temp.id('u_perm'), 'aprovar_apr', pg_temp.id('un1'));
select pg_temp.como(pg_temp.id('u_perm'));
select pg_temp.ok(public.can_finalize_apr(pg_temp.id('apr')), 'com a permissão na Unidade 1 finaliza APR da Unidade 1');
select pg_temp.ok(not public.can_finalize_apr(pg_temp.id('apr2')), 'com a permissão na Unidade 1 não finaliza APR da Unidade 2');
select pg_temp.ok(public.finalize_apr(pg_temp.id('apr')) = 1, 'quem tem a permissão finaliza de fato');
select pg_temp.ok((select status from public.aprs where id = pg_temp.id('apr')) = 'aprovada', 'APR finalizada');

-- Revogar: precisa de motivo e corta na hora
select pg_temp.como(pg_temp.id('u_dono'));
insert into public.member_capabilities (organization_id, user_id, capability)
values (pg_temp.id('orgA'), pg_temp.id('u_perm'), 'aprovar_apr');
select pg_temp.como(pg_temp.id('u_perm'));
select pg_temp.ok(public.can_finalize_apr(pg_temp.id('apr2')), 'permissão em todas as unidades vale na Unidade 2');
select pg_temp.como(pg_temp.id('u_dono'));
select pg_temp.falha(format($c$update public.member_capabilities set revoked_at = now() where user_id = '%s' and unit_id is null$c$, pg_temp.id('u_perm')),
  'revogar sem motivo é recusado', 'motivo');
update public.member_capabilities set revoked_at = now(), revoke_reason = 'Mudou de área'
where user_id = pg_temp.id('u_perm') and unit_id is null;
select pg_temp.como(pg_temp.id('u_perm'));
select pg_temp.ok(not public.can_finalize_apr(pg_temp.id('apr2')), 'depois de revogada não finaliza mais');

select '0047: todos os testes passaram' as resultado;
rollback;
