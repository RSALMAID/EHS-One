-- EHS One · testes do 0037 (recusa de atividade por risco)
--
-- Roda tudo dentro de uma transação e desfaz no fim (ROLLBACK): não deixa dados no banco.
-- Feito para o banco de teste (00_stub_supabase.sql + migrações 0001…0037). Também pode rodar
-- no SQL Editor do Supabase, porque termina em ROLLBACK, mas o lugar certo é o banco de teste.
-- Resultado esperado: a última linha mostra "0037: todos os testes passaram".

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

-- Empresa A: proprietário, admin SSMA, gestor, médico, trabalhador, tratador por permissão, contratadas X e Y.
insert into ids values
  ('u_dono', gen_random_uuid()), ('u_adm', gen_random_uuid()), ('u_gestor', gen_random_uuid()),
  ('u_medico', gen_random_uuid()), ('u_trab', gen_random_uuid()), ('u_trat', gen_random_uuid()),
  ('u_contrX', gen_random_uuid()), ('u_contrX2', gen_random_uuid()), ('u_contrY', gen_random_uuid()),
  ('u_admB', gen_random_uuid()),
  ('orgA', gen_random_uuid()), ('orgB', gen_random_uuid()), ('cX', gen_random_uuid()), ('cY', gen_random_uuid()),
  ('r1', gen_random_uuid()), ('r2', gen_random_uuid()), ('r3', gen_random_uuid()), ('r4', gen_random_uuid());
insert into auth.users (id, email) select v, k || '@teste.local' from ids where k like 'u\_%';
insert into public.organizations (id, name) values (pg_temp.id('orgA'), 'Empresa A'), (pg_temp.id('orgB'), 'Empresa B');
insert into public.contractors (id, organization_id, name) values
  (pg_temp.id('cX'), pg_temp.id('orgA'), 'Contratada X'), (pg_temp.id('cY'), pg_temp.id('orgA'), 'Contratada Y');
insert into public.memberships (organization_id, user_id, role, contractor_id) values
  (pg_temp.id('orgA'), pg_temp.id('u_dono'), 'proprietario', null),
  (pg_temp.id('orgA'), pg_temp.id('u_adm'), 'admin_ehs', null),
  (pg_temp.id('orgA'), pg_temp.id('u_gestor'), 'gestor', null),
  (pg_temp.id('orgA'), pg_temp.id('u_medico'), 'medico', null),
  (pg_temp.id('orgA'), pg_temp.id('u_trab'), 'trabalhador', null),
  (pg_temp.id('orgA'), pg_temp.id('u_trat'), 'trabalhador', null),
  (pg_temp.id('orgA'), pg_temp.id('u_contrX'), 'contratada', pg_temp.id('cX')),
  (pg_temp.id('orgA'), pg_temp.id('u_contrX2'), 'contratada', pg_temp.id('cX')),
  (pg_temp.id('orgA'), pg_temp.id('u_contrY'), 'contratada', pg_temp.id('cY')),
  (pg_temp.id('orgB'), pg_temp.id('u_admB'), 'admin_ehs', null);
insert into public.workers (organization_id, full_name, user_id) values (pg_temp.id('orgA'), 'Maria Recusa', pg_temp.id('u_trab'));
insert into public.member_capabilities (organization_id, user_id, capability, granted_by)
values (pg_temp.id('orgA'), pg_temp.id('u_trat'), 'tratar_recusa', pg_temp.id('u_dono'));

create function pg_temp.envio(id uuid, org uuid, situacao text, ident text, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'organization_id', org, 'location', 'Doca 3',
    'activity_description', 'Troca de rolete na correia', 'condition_reason', 'Correia sem bloqueio de energia',
    'activity_situation', situacao, 'identity_visibility', ident) || extra $$;
grant execute on function pg_temp.envio(uuid, uuid, text, text, jsonb) to authenticated;

/* ---------- Registro ---------- */
select pg_temp.como(pg_temp.id('u_trab'));
select pg_temp.falha(format($c$select public.submit_refusal(pg_temp.envio('%s', '%s', 'paralisada_com_evidencia', 'restrita'))$c$,
  pg_temp.id('r1'), pg_temp.id('orgA')), '"paralisada com evidência" sem a evidência é recusada', 'check');
select pg_temp.falha(format($c$select public.submit_refusal(pg_temp.envio('%s', '%s', null, 'restrita'))$c$,
  pg_temp.id('r1'), pg_temp.id('orgA')), 'situação da atividade não tem valor padrão', 'null');
select pg_temp.falha(format($c$select public.submit_refusal(pg_temp.envio('%s', '%s', 'nao_iniciada', null))$c$,
  pg_temp.id('r1'), pg_temp.id('orgA')), 'escolha de quem vê o nome é obrigatória', 'null');
select pg_temp.falha(format($c$select public.submit_refusal(pg_temp.envio('%s', '%s', 'nao_iniciada', 'restrita', '{"condition_reason":" "}'))$c$,
  pg_temp.id('r1'), pg_temp.id('orgA')), 'condição que motivou é obrigatória', 'check');

create temp table res (k text, r jsonb); grant select, insert on res to authenticated;
insert into res select 'r1', public.submit_refusal(pg_temp.envio(pg_temp.id('r1'), pg_temp.id('orgA'), 'paralisada_com_evidencia', 'restrita',
  '{"situation_evidence":"foto do painel desligado"}'));
insert into res select 'r1b', public.submit_refusal(pg_temp.envio(pg_temp.id('r1'), pg_temp.id('orgA'), 'paralisada_com_evidencia', 'restrita',
  '{"situation_evidence":"foto do painel desligado"}'));
select pg_temp.ok((select (r->>'repetido')::boolean from res where k = 'r1b'), 'reenvio devolve a mesma recusa');
select pg_temp.ok((select count(*) from public.risk_refusals where id = pg_temp.id('r1')) = 1 and (select count(*) from public.risk_refusals) = 1, 'reenvio não duplica');
select pg_temp.ok((select status = 'registrada' from public.risk_refusals where id = pg_temp.id('r1')), 'nasce registrada');
select pg_temp.falha('select reported_by from public.risk_refusals', 'a coluna de quem registrou não é lida pela API', 'permission denied');
select pg_temp.falha(format($c$update public.risk_refusals set status = 'encerrada' where id = '%s'$c$, pg_temp.id('r1')),
  'quem registrou não muda a situação direto', 'permission denied');
select pg_temp.falha(format($c$delete from public.risk_refusals where id = '%s'$c$, pg_temp.id('r1')), 'ninguém exclui recusa', 'permission denied');
insert into public.risk_refusals (id, organization_id, location, activity_description, condition_reason,
  activity_situation, identity_visibility, status, assessment)
values (pg_temp.id('r4'), pg_temp.id('orgA'), 'x', 'x', 'x', 'nao_iniciada', 'restrita', 'encerrada', 'forjado');
select pg_temp.ok((select status = 'registrada' and assessment is null from public.risk_refusals where id = pg_temp.id('r4')),
  'gravar direto não pula etapas: nasce registrada, sem tratamento');
select pg_temp.ok((select count(*) from public.my_refusals(pg_temp.id('orgA'))) = 2, 'quem registrou vê as próprias recusas');
select pg_temp.ok((public.refusal_reporter(pg_temp.id('r1'))->>'proprio')::boolean, 'quem registrou é reconhecido como dono');
select pg_temp.falha(format($c$select public.refusal_action('%s', 'receber')$c$, pg_temp.id('r1')), 'trabalhador não trata a recusa', 'Sem permissão');

-- Fotos: só dentro da pasta da recusa; leitura igual à do registro.
insert into public.risk_refusal_files (organization_id, refusal_id, file_path, file_name)
values (pg_temp.id('orgA'), pg_temp.id('r1'), pg_temp.id('orgA') || '/recusas/' || pg_temp.id('r1') || '/painel.jpg', 'painel.jpg');
select pg_temp.falha(format($c$insert into public.risk_refusal_files (organization_id, refusal_id, file_path) values ('%s', '%s', '%s/eventos/x/f.jpg')$c$,
  pg_temp.id('orgA'), pg_temp.id('r1'), pg_temp.id('orgA')), 'foto fora da pasta da recusa é recusada', 'Caminho');
select pg_temp.ok(public.can_read_evidence(pg_temp.id('orgA') || '/recusas/' || pg_temp.id('r1') || '/painel.jpg'), 'quem registrou lê a própria foto');

-- Contratada X registra com nome aberto.
select pg_temp.como(pg_temp.id('u_contrX'));
select public.submit_refusal(pg_temp.envio(pg_temp.id('r2'), pg_temp.id('orgA'), 'nao_iniciada', 'equipe_ehs'));

/* ---------- Quem vê ---------- */
select pg_temp.como(pg_temp.id('u_contrX2'));
select pg_temp.ok((select count(*) from public.risk_refusals) = 0, 'colega da mesma contratada não vê a recusa do outro');
select pg_temp.como(pg_temp.id('u_contrY'));
select pg_temp.ok((select count(*) from public.risk_refusals) = 0, 'contratada Y não vê recusas da X nem de outros');
select pg_temp.ok(not public.can_read_evidence(pg_temp.id('orgA') || '/recusas/' || pg_temp.id('r1') || '/painel.jpg'), 'contratada Y não lê a foto');
select pg_temp.ok(public.refusal_reporter(pg_temp.id('r2')) is null, 'contratada Y não descobre quem registrou');
select pg_temp.como(pg_temp.id('u_gestor'));
select pg_temp.ok((select count(*) from public.risk_refusals) = 0, 'gestor sem permissão não vê recusas');
select pg_temp.ok(not public.can_read_evidence(pg_temp.id('orgA') || '/recusas/' || pg_temp.id('r1') || '/painel.jpg'),
  'gestor não lê a foto da recusa (a regra "equipe lê tudo" não vale aqui)');
select pg_temp.como(pg_temp.id('u_medico'));
select pg_temp.ok((select count(*) from public.risk_refusals) = 0, 'médico não vê recusas');
select pg_temp.como(pg_temp.id('u_admB'));
select pg_temp.ok((select count(*) from public.risk_refusals) = 0, 'outra empresa não vê');
select pg_temp.falha(format($c$select public.refusal_action('%s', 'receber')$c$, pg_temp.id('r1')), 'outra empresa não trata', 'Sem permissão');

select pg_temp.como(pg_temp.id('u_trat'));
select pg_temp.ok((select count(*) from public.risk_refusals) = 3, 'quem tem a permissão "tratar_recusa" vê as da empresa');
select pg_temp.ok((public.refusal_reporter(pg_temp.id('r1'))->>'restrita')::boolean
                  and public.refusal_reporter(pg_temp.id('r1'))->>'nome' is null, 'nome restrito não aparece para quem trata');
select pg_temp.ok(public.refusal_reporter(pg_temp.id('r2'))->>'contratada' = 'Contratada X'
                  and public.refusal_reporter(pg_temp.id('r2'))->>'nome' is not null, 'nome aberto aparece para quem trata');
select pg_temp.ok((select count(*) from public.risk_refusal_history where refusal_id = pg_temp.id('r1') and actor is null) = 1,
  'histórico do registro não guarda quem registrou');
select pg_temp.ok(public.can_read_evidence(pg_temp.id('orgA') || '/recusas/' || pg_temp.id('r1') || '/painel.jpg'), 'quem trata lê a foto');

/* ---------- Estados ---------- */
select pg_temp.falha(format($c$select public.refusal_action('%s', 'devolutiva', '{"feedback":"x","feedback_channel":"x"}')$c$, pg_temp.id('r1')),
  'não pula etapas', 'durante o tratamento');
select pg_temp.ok(public.refusal_action(pg_temp.id('r1'), 'receber') = 'recebida', 'recebe');
select pg_temp.falha(format($c$select public.refusal_action('%s', 'receber', '{"de":"registrada"}')$c$, pg_temp.id('r1')),
  'mudança concorrente é detectada', 'mudou');
select pg_temp.falha(format($c$select public.refusal_action('%s', 'tratar', '{}')$c$, pg_temp.id('r1')),
  'tratamento exige responsável', 'responsável');
select pg_temp.falha(format($c$select public.refusal_action('%s', 'tratar', '{"handler_name":"Ana","event_number":"999"}')$c$, pg_temp.id('r1')),
  'vínculo com número inexistente é recusado', 'não encontrado');
select pg_temp.ok(public.refusal_action(pg_temp.id('r1'), 'tratar', '{"handler_name":"Ana (SSMA)","forwarding":"Manutenção"}') = 'em_tratamento', 'entra em tratamento');
select pg_temp.falha(format($c$select public.refusal_action('%s', 'devolutiva', '{"feedback":"Bloqueio instalado"}')$c$, pg_temp.id('r1')),
  'devolutiva exige canal', 'canal');
select pg_temp.ok(public.refusal_action(pg_temp.id('r1'), 'devolutiva', '{"feedback":"Bloqueio instalado","feedback_channel":"conversa no DDS"}')
  = 'devolutiva_registrada', 'devolutiva registrada');
select pg_temp.falha(format($c$select public.refusal_action('%s', 'encerrar')$c$, pg_temp.id('r1')), 'encerrar exige avaliação', 'avaliação');
select pg_temp.falha(format($c$select public.refusal_action('%s', 'tratar', '{"assessment":"x"}')$c$, pg_temp.id('r1')),
  'tratamento não muda depois da devolutiva', 'antes da devolutiva');
select pg_temp.falha(format($c$update public.risk_refusals set assessment = 'x' where id = '%s'$c$, pg_temp.id('r1')),
  'quem trata também não altera direto', 'permission denied');

-- Reabrir para completar a avaliação: só depois de encerrada; então o caminho é recomeçar o r2 completo.
select public.refusal_action(pg_temp.id('r2'), 'receber');
select public.refusal_action(pg_temp.id('r2'), 'tratar', '{"handler_name":"Ana","assessment":"Condição confirmada"}');
select public.refusal_action(pg_temp.id('r2'), 'devolutiva', '{"feedback":"Tratado","feedback_channel":"telefone"}');
select pg_temp.ok(public.refusal_action(pg_temp.id('r2'), 'encerrar') = 'encerrada', 'encerra com avaliação e devolutiva');
select pg_temp.falha(format($c$select public.refusal_action('%s', 'reabrir', '{}')$c$, pg_temp.id('r2')), 'reabrir exige motivo', 'motivo');
select pg_temp.ok(public.refusal_action(pg_temp.id('r2'), 'reabrir', '{"reason":"Condição voltou"}') = 'em_tratamento', 'reabre com motivo');
select pg_temp.ok((select count(*) from public.risk_refusal_history where refusal_id = pg_temp.id('r2')) = 6, 'histórico com cada passo');

/* ---------- O relato não muda, e a recusa não mexe em mais nada ---------- */
select pg_temp.admin();
select pg_temp.falha(format($c$update public.risk_refusals set condition_reason = 'reescrito' where id = '%s'$c$, pg_temp.id('r1')),
  'o relato original não muda nem pelo banco', 'não muda');
select pg_temp.ok((select count(*) from public.events) = 0, 'recusa não vira desvio sozinha');

select pg_temp.como(pg_temp.id('u_trab'));
select pg_temp.ok((select feedback_channel from public.my_refusals(pg_temp.id('orgA')) where id = pg_temp.id('r1')) = 'conversa no DDS', 'quem registrou vê a devolutiva');

/* ---------- Texto de emergência ---------- */
select pg_temp.falha(format($c$select public.set_emergency_contact('%s', 'x', '1')$c$, pg_temp.id('orgA')),
  'trabalhador não muda o texto de emergência', 'Só o proprietário');
select pg_temp.como(pg_temp.id('u_adm'));
select public.set_emergency_contact(pg_temp.id('orgA'), 'Em emergência, ligue para a brigada', '(11) 0000-0000');
select pg_temp.ok((select emergency_phone from public.organizations where id = pg_temp.id('orgA')) = '(11) 0000-0000', 'admin de SSMA ajusta o texto');

select pg_temp.admin();
select '0037: todos os testes passaram' as resultado;
rollback;
