-- EHS One · DEMO parte 2 de 2: 10 APR, 6 PT, 20 eventos e 25 ações da "Metalúrgica Demonstração (DEMO)". Dados 100% fictícios.
-- Rode logo depois da parte 1 (demo_1_empresa.sql). Para refazer, rode a parte 1 e depois esta de novo.
begin;
do $v$ begin
  if not exists (select 1 from public.organizations where id = 'de000000-0000-4000-a000-000000000001') then
    raise exception 'Rode primeiro a parte 1 (demo_1_empresa.sql).';
  end if;
  if exists (select 1 from public.aprs where organization_id = 'de000000-0000-4000-a000-000000000001') then
    raise exception 'A parte 2 já foi rodada. Para refazer, rode a parte 1 de novo e depois esta.';
  end if;
end $v$;

-- Ajudantes (somem no fim da sessão)
create function pg_temp.id(k text) returns uuid language sql immutable as $$ select md5('ehs-demo:' || k)::uuid $$;
create function pg_temp.org() returns uuid language sql immutable as $$ select 'de000000-0000-4000-a000-000000000001'::uuid $$;
create function pg_temp.u(n int) returns uuid language sql immutable as $$ select ('de000000-0000-4000-a000-0000000000a' || n)::uuid $$;
create function pg_temp.w(n int) returns uuid language sql immutable as $$ select pg_temp.id('w' || n) $$;
create function pg_temp.como(n int) returns text language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', pg_temp.u(n), 'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create function pg_temp.ass() returns text language sql immutable as $$ select 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAKAAAAAwCAQAAAAyRAG4AAABxklEQVR4nO3Zv0sbYRzH8XdMQ3WoVSmIgw7iUJGCiyJFxKXg5lQEFwcRcRUUHERx6CTo4ODgH+AglIqDg4tYcFCEVkUQHQRRqRbbiuJQ0g7JxfuR+/HY3D0X+n0tIcnznM9z+N3vTRKN1+bHxCQKpjJr/3e1JS2V1v8Pf8RdeaXzT3uf2ZWbGT3Rwpb4kQPeLDJHbkNSXpMclHcxTOh+rjTzaVM6wrjkPN6UHfhYkFoL7BW4x2sTBKj2fx8zxcosdYB0f0cvRmTAKoCAvuFcGowoDB/aHE/pd8jxAzgBhf8yG8u3kaTo+1kp38QsSSTrbI3y4AfY6KzF8QQJbFV8WM3mWpBYnPEzx87zvtvcGMBtsqPgOXRszbo/gMbvEbV4MiqY6E5aFZ0LgP25VfwKHcOFmHbX6ghV3Qcnf13t9e8PhlbClNe7z7I3vJSVF9H8m8wOzfR1WgYeSxjwhCoGUi59NK7BoHtc2t8ByYDDltR3wFMZdUD1zqD+TT8zkO0YgCRAK7lTyczY8CzIa04xEBDpdtVAuWLgwXcTd57SPzSuMbBXJFeOv4ri+H+6cDVR2O/EJn4l7UJrCZ0zpzJb52Ud4vhDTMoHeHw2ptX0NxpyX/kDnJ5H3lvc1R0AAAAAElFTkSuQmCC' $$;
create function pg_temp.assinar(k text, alvo uuid) returns uuid language sql as $$ select public.sign_record(k, alvo, pg_temp.ass(), null, 'Demonstração') $$;
create function pg_temp.setor(k text) returns uuid language sql immutable as $$ select pg_temp.id('setor-' || k) $$;
create function pg_temp.lider(setor text) returns uuid language sql stable as $$
  select case setor when '1' then pg_temp.w(2) when '2' then pg_temp.w(4) when '3' then pg_temp.w(5)
    when '4' then pg_temp.w(6) else pg_temp.w(7) end $$;
create function pg_temp.equipe(setor text, n int) returns uuid language sql stable as $$
  select id from public.workers where organization_id = pg_temp.org() and sector_id = pg_temp.setor(setor)
    and id not in (pg_temp.w(1), pg_temp.w(2), pg_temp.w(4), pg_temp.w(5), pg_temp.w(6), pg_temp.w(7))
  order by full_name offset n limit 1 $$;

-- 6. APR: 10 em situações diferentes
create function pg_temp.perigos(presentes jsonb) returns jsonb language sql immutable as $$
  select jsonb_object_agg(k, coalesce(presentes -> k, '{"presente": false, "riscos": [], "controles": []}'::jsonb))
  from unnest(array['altura','eletrico','quente','confinado','movel','carga','quimico','mecanico','escavacao','ruido_calor',
                    'ergonomia','biologico','outros']) k $$;
create function pg_temp.apr(n int, titulo text, s text, local text, tag text, descr text, presentes jsonb, epis int[],
  bloqueio text, fim text, inicio interval) returns uuid language plpgsql as $$
declare a uuid := pg_temp.id('apr' || n); t record;
begin
  perform pg_temp.como(1);
  insert into public.aprs (id, organization_id, number, title, sector_id, location, planned_on, description, equipment_tag,
    window_start, status, created_by)
  values (a, pg_temp.org(), n, titulo, pg_temp.setor(s), local, (now() + inicio)::date, descr, tag, now() + inicio, 'rascunho', pg_temp.u(1));
  update public.aprs set blocos = jsonb_build_object(
    'geral', jsonb_build_object('posto_emergencia', 'Ambulatório da portaria · ramal 0000'),
    'limitacoes', jsonb_build_object('aptidao', true, 'treinamento', true, 'escopo', true, 'obs', ''),
    'ambiente', jsonb_build_object('condicao', 'bom', 'existe_risco', false, 'medidas', '', 'condicao_outra', ''),
    'perigos', pg_temp.perigos(presentes),
    'epis', jsonb_build_object('nenhum', false, 'outros', '', 'selecionados', '[]'::jsonb, 'cadastro',
      (select jsonb_agg(jsonb_build_object('id', i.id, 'nome', i.name, 'ca', i.ca_number, 'validade', i.ca_valid_until))
       from public.ppe_items i where i.id = any (select pg_temp.id('epi' || x) from unnest(epis) x))),
    'energias', case when bloqueio is null
      then jsonb_build_object('precisa', false, 'fonte', '', 'executado', null, 'residual', null, 'cadeado_etiqueta', '', 'residual_descricao', '', 'fotos', '[]'::jsonb)
      else jsonb_build_object('precisa', true, 'fonte', bloqueio, 'executado', true, 'residual', false, 'cadeado_etiqueta', 'Cadeado C-' || n, 'residual_descricao', '', 'fotos', '[]'::jsonb) end)
  where id = a;
  insert into public.task_signatures (organization_id, apr_id, worker_id, role) values
    (pg_temp.org(), a, pg_temp.w(1), 'emitente'), (pg_temp.org(), a, pg_temp.lider(s), 'responsavel'),
    (pg_temp.org(), a, pg_temp.equipe(s, 0), 'executante'), (pg_temp.org(), a, pg_temp.equipe(s, 1), 'executante');
  if fim = 'rascunho' then return a; end if;
  if fim = 'cancelada' then perform public.cancelar_apr(a, 'Serviço adiado pelo cliente interno (demonstração)'); return a; end if;
  if fim = 'aguardando_aprovacao' then
    perform public.enviar_apr(a);
    perform pg_temp.assinar('tarefa', (select id from public.task_signatures where apr_id = a and role = 'emitente'));
    return a;
  end if;
  for t in select id from public.task_signatures where apr_id = a loop perform pg_temp.assinar('tarefa', t.id); end loop;
  perform public.finalize_apr(a);
  if fim in ('em_execucao', 'encerrada') then perform public.iniciar_apr(a); end if;
  if fim = 'encerrada' then perform public.deliver_apr(a, true, true, 'Supervisor(a) do setor'); end if;
  if fim = 'expirada' then
    perform set_config('ehs.apr_rpc', '1', true);
    update public.aprs set status = 'expirada', expires_at = now() - interval '2 hours' where id = a;
    perform set_config('ehs.apr_rpc', '', true);
  end if;
  return a;
end $$;
create function pg_temp.p(riscos text, controles text) returns jsonb language sql immutable as $$
  select jsonb_build_object('presente', true, 'riscos', to_jsonb(string_to_array(riscos, ',')), 'controles', to_jsonb(string_to_array(controles, ','))) $$;
select pg_temp.apr(1, 'Troca de rolamento do torno CNC T-03', '1', 'Usinagem, célula 2', 'TCNC-03', 'Desmontar o cabeçote e trocar o rolamento do eixo-árvore',
  jsonb_build_object('mecanico', pg_temp.p('corte,arrastamento', 'parada_total,ferramenta_adequada'), 'eletrico', pg_temp.p('energizacao', 'desenergizar,teste_tensao')),
  array[1, 10, 20], 'Painel elétrico do torno e ar comprimido', 'em_execucao', interval '-2 hours');
select pg_temp.apr(2, 'Solda de reparo na tubulação de ar comprimido', '2', 'Caldeiraria, linha de ar L-4', 'TUB-L4', 'Cortar trecho trincado e soldar luva nova',
  jsonb_build_object('quente', pg_temp.p('queimadura,incendio,fagulhas', 'retirar_inflamaveis,extintor,observador,ronda')),
  array[4, 14, 15, 20], 'Válvula de bloqueio do ar comprimido', 'em_execucao', interval '-3 hours');
select pg_temp.apr(3, 'Inspeção do telhado do galpão de pintura', '4', 'Telhado do galpão 3', null, 'Inspecionar calhas e telhas translúcidas',
  jsonb_build_object('altura', pg_temp.p('queda_pessoa,superficie_fragil', 'ancoragem,cinto,isolamento_baixo,resgate'), 'ruido_calor', pg_temp.p('estresse_termico', 'pausas')),
  array[18, 20, 23, 24], null, 'aprovada', interval '1 hour');
select pg_temp.apr(4, 'Limpeza interna do tanque de diluente TQ-02', '3', 'Pintura, casa de tintas', 'TQ-02', 'Retirar borra e lavar o tanque por dentro',
  jsonb_build_object('confinado', pg_temp.p('falta_oxigenio,gases', 'medicao,ventilacao,vigia,resgate_pronto'), 'quimico', pg_temp.p('inalacao,contato_pele', 'fispq,contencao,lava_olhos')),
  array[11, 22, 30], 'Bomba de transferência e válvulas do tanque', 'aprovada', interval '-1 hour');
select pg_temp.apr(5, 'Manutenção preventiva do painel QGBT-2', '4', 'Subestação 2', 'QGBT-02', 'Reaperto de barramentos e termografia',
  jsonb_build_object('eletrico', pg_temp.p('choque,arco', 'desenergizar,teste_tensao,aterramento,ferramenta_isolada')),
  array[13, 16, 21], 'Disjuntor geral do QGBT-2', 'aguardando_aprovacao', interval '20 hours');
select pg_temp.apr(6, 'Içamento de bobinas com ponte rolante', '5', 'Expedição, doca 3', 'PR-05', 'Carregar 6 bobinas de aço no caminhão',
  jsonb_build_object('carga', pg_temp.p('queda_carga,balanco', 'plano_icamento,acessorios,area_giro,operador_habilitado')),
  array[18, 20, 28], null, 'encerrada', interval '-5 hours');
select pg_temp.apr(7, 'Pintura de estrutura metálica com pistola', '3', 'Cabine de pintura 1', null, 'Pintar estrutura do mezanino novo',
  jsonb_build_object('quimico', pg_temp.p('inalacao', 'ventilacao_local,fispq')), array[8, 9, 27], null, 'rascunho', interval '1 day');
select pg_temp.apr(8, 'Troca de lâmpadas do mezanino', '4', 'Mezanino da usinagem', null, 'Trocar 12 luminárias por LED',
  jsonb_build_object('altura', pg_temp.p('queda_pessoa', 'plataforma,cinto')), array[18, 23], 'Circuito de iluminação 4', 'rascunho', interval '2 days');
select pg_temp.apr(9, 'Movimentação de paletes no corredor B', '5', 'Armazém, corredor B', 'EMP-07', 'Reorganizar paletes do corredor B',
  jsonb_build_object('movel', pg_temp.p('atropelamento,tombamento', 'rota_isolada,sinaleiro')), array[20, 28], null, 'cancelada', interval '-1 day');
select pg_temp.apr(10, 'Lixamento manual de peças soldadas', '2', 'Caldeiraria, bancada 5', null, 'Lixar cordões de solda antes da pintura',
  jsonb_build_object('mecanico', pg_temp.p('projecao', 'ferramenta_adequada'), 'ruido_calor', pg_temp.p('ruido,vibracao', 'protecao_auditiva,revezamento')),
  array[3, 6, 10], null, 'expirada', interval '-20 hours');

-- 7. PT: 6, uma em cada situação
create function pg_temp.pt(n int, tipo text, apr int, s text, local text, descr text, fim text) returns uuid language plpgsql as $$
declare p uuid := pg_temp.id('pt' || n); t record;
begin
  perform pg_temp.como(1);
  insert into public.work_permits (id, organization_id, kind, apr_id, sector_id, location, description, valid_from, valid_until, requested_by)
  values (p, pg_temp.org(), tipo::public.permit_kind, pg_temp.id('apr' || apr), pg_temp.setor(s), local, descr,
          greatest(now(), (select window_start from public.aprs where id = pg_temp.id('apr' || apr))),
          least(now() + interval '6 hours', (select expires_at - interval '1 minute' from public.aprs where id = pg_temp.id('apr' || apr))), pg_temp.u(1));
  insert into public.permit_checks (organization_id, permit_id, position, question)
  select pg_temp.org(), p, x.n, x.q from jsonb_array_elements_text(coalesce(
    (select content -> 'checklist' from public.model_library where kind = 'pt' and code = 'PT-' || upper(tipo) limit 1),
    '["Área isolada e sinalizada?", "Equipe orientada sobre os riscos da APR?", "EPIs conferidos?"]'::jsonb)) with ordinality x(q, n);
  insert into public.task_signatures (organization_id, permit_id, worker_id, role) values
    (pg_temp.org(), p, pg_temp.lider(s), 'responsavel'), (pg_temp.org(), p, pg_temp.equipe(s, 0), 'executante'),
    (pg_temp.org(), p, pg_temp.equipe(s, 1), case when tipo = 'espaco_confinado' then 'vigia' else 'executante' end);
  if fim = 'solicitada' then return p; end if;
  if fim = 'cancelada' then perform public.close_permit(p, true, 'Chuva forte: serviço remarcado (demonstração)'); return p; end if;
  update public.permit_checks set answer = 'sim' where permit_id = p;
  for t in select id from public.task_signatures where permit_id = p loop perform pg_temp.assinar('tarefa', t.id); end loop;
  if tipo in ('espaco_confinado', 'quente') then
    insert into public.permit_gas_readings (organization_id, permit_id, instrument, o2, lel, h2s, co)
    values (pg_temp.org(), p, 'Detector 4 gases DEMO-01', 20.9, 0, 0, 2);
  end if;
  perform public.issue_permit(p);
  if fim = 'suspensa' then perform public.suspender_pt(p, 'Alarme do detector de gases na área vizinha'); end if;
  if fim = 'encerrada' then
    perform public.encerrar_pt(p, '{"area_liberada": true, "ferramentas_retiradas": true, "bloqueios_removidos": true, "equipe_avisada": true}',
      'Supervisor(a) do setor', 'Serviço concluído sem ocorrências');
  end if;
  if fim = 'expirada' then
    perform set_config('ehs.pt_rpc', '1', true);
    update public.work_permits set status = 'expirada', valid_from = now() - interval '9 hours', valid_until = now() - interval '30 minutes',
      closed_at = now() - interval '30 minutes', closing_notes = 'O fim da PT passou sem encerramento' where id = p;
    perform set_config('ehs.pt_rpc', '', true);
  end if;
  return p;
end $$;
select pg_temp.pt(1, 'eletrica', 1, '1', 'Painel do torno T-03', 'Desenergizar e bloquear o painel do torno', 'solicitada');
select pg_temp.pt(2, 'quente', 2, '2', 'Linha de ar L-4', 'Solda da luva na tubulação de ar', 'encerrada');
select pg_temp.pt(3, 'espaco_confinado', 4, '3', 'Tanque TQ-02', 'Entrada no tanque para limpeza', 'suspensa');
select pg_temp.pt(4, 'altura', 1, '1', 'Ponte rolante da usinagem', 'Inspeção do trilho da ponte rolante', 'liberada');
select pg_temp.pt(5, 'icamento', 1, '1', 'Usinagem, célula 2', 'Içamento do cabeçote com talha', 'cancelada');
select pg_temp.pt(6, 'geral', 2, '2', 'Caldeiraria', 'Montagem de andaime para a solda', 'expirada');

-- 8. Eventos (20) e ações (25)
create function pg_temp.evento(k int, tipo text, dias int, s text, local text, descr text, imediata text, fim text,
  sev int, prob int, perdidos int, debitados int) returns uuid language plpgsql as $$
declare e uuid := pg_temp.id('ev' || k);
begin
  perform pg_temp.como(case when k % 3 = 0 then 1 else 3 end);
  insert into public.events (id, organization_id, kind, occurred_at, sector_id, location, description, immediate_action, reported_by)
  values (e, pg_temp.org(), tipo::public.event_kind, now() - make_interval(days => dias), pg_temp.setor(s), local, descr, imediata,
          case when k % 3 = 0 then pg_temp.u(1) else pg_temp.u(3) end);
  perform pg_temp.como(1);
  if fim = 'relatado' then return e; end if;
  if fim = 'cancelado' then perform public.cancelar_evento(e, 'Registro em duplicidade com outro relato'); return e; end if;
  update public.events set severity = sev, probability = prob, lost_days = perdidos, debited_days = debitados,
    injured_worker_id = case when tipo like 'acidente%' or tipo = 'primeiros_socorros' then pg_temp.equipe(s, 2) end
  where id = e;
  if public.evento_investiga(tipo) or fim = 'em_investigacao' then
    perform public.investigar_evento(e);
    update public.event_investigations set method = 'cinco_porques', team = 'Técnico(a) de segurança, supervisor(a) e cipeiro(a)',
      summary = 'Causa raiz: procedimento não previa a condição encontrada.', concluded_at = case when fim = 'concluido' then now() end
    where event_id = e;
    insert into public.event_causes (organization_id, event_id, description, is_root, position)
    values (pg_temp.org(), e, 'Procedimento não previa a condição encontrada', true, 1);
  else
    perform public.analisar_evento(e);
  end if;
  return e;
end $$;
select pg_temp.evento(k, t, d, s, l, x, i, f, sv, pb, lp, db) from (values
  (1,'acidente_com_afastamento',290,'1','Torno T-01','Corte profundo na mão ao retirar cavaco com a máquina girando','Atendimento no ambulatório e afastamento','concluido',4,3,12,0),
  (2,'acidente_com_afastamento',35,'5','Doca 2','Pé prensado pela roda da paleteira','Gelo, atendimento e afastamento','em_investigacao',3,3,5,0),
  (3,'acidente_sem_afastamento',210,'2','Bancada de solda 2','Queimadura leve no antebraço por respingo de solda','Primeiros socorros e retorno à atividade','concluido',2,3,0,0),
  (4,'acidente_sem_afastamento',60,'3','Casa de tintas','Respingo de diluente no olho','Lava-olhos por 15 minutos','concluido',2,3,0,0),
  (5,'primeiros_socorros',150,'5','Armazém','Corte superficial no dedo com fita de arquear','Curativo','concluido',1,3,0,0),
  (6,'primeiros_socorros',20,'1','Usinagem','Cisco no olho durante a rebarbação','Lavagem e curativo','em_analise',1,3,0,0),
  (7,'incidente',120,'5','Corredor B','Empilhadeira bateu na estante e derrubou caixas','Área isolada e estante inspecionada','concluido',3,2,0,0),
  (8,'incidente',12,'4','Subestação 2','Disjuntor desarmou durante manobra','Equipe afastada do painel','em_investigacao',4,2,0,0),
  (9,'quase_acidente',260,'5','Faixa de pedestres','Empilhadeira passou rente a pedestre na faixa','Conversa com o operador','concluido',4,3,0,0),
  (10,'quase_acidente',95,'4','Escada do mezanino','Degrau solto quase causou queda','Escada interditada','concluido',3,3,0,0),
  (11,'quase_acidente',40,'2','Área de corte','Cilindro de acetileno sem corrente de fixação','Cilindro preso na hora','concluido',4,2,0,0),
  (12,'quase_acidente',6,'3','Cabine de pintura','Exaustor da cabine parou durante a pintura','Pintura interrompida','em_analise',3,3,0,0),
  (13,'quase_acidente',2,'1','Corredor da usinagem','Óleo no piso perto do torno T-02','','relatado',2,3,0,0),
  (14,'ambiental',75,'3','Casa de tintas','Vazamento de 5 L de diluente na canaleta','Contenção com material absorvente','concluido',3,2,0,0),
  (15,'desvio_seguranca',180,'2','Caldeiraria','Soldador sem máscara durante o ponteamento','Orientação no local','concluido',3,3,0,0),
  (16,'desvio_seguranca',30,'4','Mezanino','Ferramentas soltas na borda do mezanino','Ferramentas recolhidas','em_investigacao',3,3,0,0),
  (17,'desvio_seguranca',4,'1','Torno T-03','Proteção da placa aberta com a máquina ligada','','relatado',4,3,0,0),
  (18,'desvio_seguranca',1,'5','Doca 1','Caminhão sem calço na roda durante a descarga','','relatado',4,3,0,0),
  (19,'desvio_ambiental',3,'6','Refeitório','Lixo reciclável misturado ao comum','','relatado',1,3,0,0),
  (20,'desvio_seguranca',50,'5','Armazém','Relato duplicado do evento do corredor B','','cancelado',1,1,0,0)
) v(k, t, d, s, l, x, i, f, sv, pb, lp, db);

-- Planos e ações
create function pg_temp.plano(k text, origem text, ref uuid, titulo text) returns uuid language sql as $$
  insert into public.action_plans (id, organization_id, origin, origin_ref, title, owner_id)
  values (pg_temp.id('plano' || k), pg_temp.org(), origem::public.action_origin, ref, titulo, pg_temp.w(1)) returning id $$;
create function pg_temp.acao(k int, plano text, origem text, ref uuid, problema text, acao text, resp uuid, prazo int, fim text)
returns uuid language plpgsql as $$
declare a uuid := pg_temp.id('acao' || k);
begin
  perform pg_temp.como(1);
  insert into public.actions (id, organization_id, plan_id, origin, origin_ref, problem, action, responsible_id, due_date)
  values (a, pg_temp.org(), pg_temp.id('plano' || plano), origem::public.action_origin, ref, problema, acao, resp, current_date + prazo);
  if fim = 'aberta' then return a; end if;
  if fim = 'reprogramada' then perform public.reprogramar_acao(a, current_date + prazo + 30, 'Peça importada com entrega atrasada'); return a; end if;
  if fim = 'cancelada' then perform public.cancelar_acao(a, 'Equipamento será desativado'); return a; end if;
  perform public.iniciar_acao(a);
  if fim = 'em_andamento' then return a; end if;
  perform public.submit_action(a, 'Feito conforme combinado; fotos no arquivo do setor (demonstração).');
  if fim = 'aguardando_validacao' then return a; end if;
  if fim = 'devolvida' then perform public.devolver_acao(a, 'Falta mostrar a sinalização instalada no local'); return a; end if;
  perform public.validar_acao(a);
  if fim = 'eficaz' then perform public.avaliar_eficacia(a, 'eficaz', 'Ronda de 30 dias sem repetição'); end if;
  if fim = 'nao_eficaz' then
    perform public.avaliar_eficacia(a, 'nao_eficaz', 'O problema voltou na ronda seguinte', 'Trocar a solução por proteção fixa', current_date + 25);
  end if;
  return a;
end $$;
select pg_temp.plano('pgr', 'pgr', null, 'Plano do PGR ' || extract(year from now()));
select pg_temp.plano('insp', 'inspecao', null, 'Achados das inspeções de rotina');
select pg_temp.plano('ev' || k, 'ocorrencia', pg_temp.id('ev' || k), t)
from (values (1, 'E · Corte na mão no torno T-01'), (2, 'E · Pé prensado pela paleteira'), (3, 'E · Queimadura por respingo de solda'),
  (4, 'E · Diluente no olho'), (5, 'E · Corte com fita de arquear'), (7, 'E · Empilhadeira bateu na estante'), (8, 'E · Disjuntor desarmou na manobra'),
  (9, 'E · Empilhadeira rente a pedestre'), (14, 'E · Vazamento de diluente'), (16, 'E · Ferramentas soltas no mezanino')) v(k, t);
select pg_temp.acao(k, p, o, case when o = 'ocorrencia' then pg_temp.id('ev' || substr(p, 3)) end, pr, ac, pg_temp.w(r), pz, f) from (values
  (1,'ev1','ocorrencia','Retirada de cavaco com a máquina girando','Instalar intertravamento na porta do torno T-01',6,-200,'eficaz'),
  (2,'ev1','ocorrencia','Retirada de cavaco com a máquina girando','Treinar operadores no uso do gancho de cavaco',2,-220,'eficaz'),
  (3,'ev2','ocorrencia','Paleteira sem freio de estacionamento','Trocar a paleteira da doca 2',7,10,'em_andamento'),
  (4,'ev2','ocorrencia','Pedestre na área de manobra da paleteira','Pintar faixa de segregação na doca 2',3,-3,'aberta'),
  (5,'ev3','ocorrencia','Avental curto para solda em posição','Comprar mangotes de raspa',4,-150,'eficaz'),
  (6,'ev4','ocorrencia','Transferência de diluente sem funil','Instalar bomba manual de transferência',5,-30,'nao_eficaz'),
  (7,'ev7','ocorrencia','Estante sem protetor de coluna','Instalar protetores nas colunas do corredor B',7,-80,'eficaz'),
  (8,'ev8','ocorrencia','Manobra sem procedimento escrito','Escrever o procedimento de manobra do QGBT-2',6,15,'aguardando_validacao'),
  (9,'ev9','ocorrencia','Faixa de pedestres apagada','Repintar a faixa e instalar espelho convexo',7,-200,'eficaz'),
  (10,'ev14','ocorrencia','Canaleta sem bacia de contenção','Instalar bacia de contenção sob os tambores',5,-40,'concluida'),
  (11,'ev16','ocorrencia','Borda do mezanino sem rodapé','Instalar rodapé de 20 cm no mezanino',6,20,'devolvida'),
  (12,'ev16','ocorrencia','Ferramentas sem porta-ferramentas','Comprar porta-ferramentas para a manutenção',3,12,'aguardando_validacao'),
  (13,'pgr','pgr','Ruído acima de 85 dB(A) na usinagem','Enclausurar a bomba de refrigeração do torno',2,45,'em_andamento'),
  (14,'pgr','pgr','Fumos metálicos na solda','Contratar avaliação quantitativa de fumos',4,30,'aberta'),
  (15,'pgr','pgr','Atropelamento por empilhadeira','Separar rotas com barreiras físicas',7,-10,'aberta'),
  (16,'pgr','pgr','Levantamento manual na expedição','Instalar plataforma niveladora na doca 1',7,60,'reprogramada'),
  (17,'pgr','pgr','Bancada fixa na rebarbação','Comprar bancada com altura regulável',2,-60,'concluida'),
  (18,'pgr','pgr','Choque elétrico em painéis','Fazer termografia semestral dos painéis',6,25,'em_andamento'),
  (19,'pgr','pgr','Fios no piso do administrativo','Instalar canaletas para cabos',3,-90,'eficaz'),
  (20,'pgr','pgr','Torno antigo sem proteção','Adequar o torno T-05 à NR-12',2,40,'cancelada'),
  (21,'insp','inspecao','Extintor vencido no corredor B','Recarregar e trocar o extintor',7,-5,'aguardando_validacao'),
  (22,'insp','inspecao','Lava-olhos sem teste semanal','Incluir o lava-olhos na rota semanal',5,-20,'concluida'),
  (23,'insp','inspecao','Escada portátil com degrau trincado','Descartar e comprar escada nova',6,7,'aberta'),
  (24,'ev5','ocorrencia','Fita de arquear cortada com estilete','Comprar tesoura própria para fita de arquear',7,-140,'concluida')
) v(k, p, o, pr, ac, r, pz, f);
-- Eventos que fecham depois das ações
select public.concluir_evento(pg_temp.id('ev' || k), 'Ações concluídas e verificadas (demonstração)') from unnest(array[1, 3, 5, 7, 9, 10, 11, 14, 15]) k;
-- O evento 4 fica em investigação: a ação 6 não foi eficaz e abriu uma ação nova (só conclui quando ela fechar).

-- Datas coerentes: o que já fechou fechou no passado (a maioria no prazo), não hoje
select set_config('ehs.acao_rpc', '1', true), set_config('ehs.evento_rpc', '1', true);
update public.actions set
  closed_at = c, validated_at = c, submitted_at = c - interval '1 day', created_at = least(created_at, c - interval '25 days'),
  efficacy_checked_at = case when efficacy_result is not null then least(now(), c + interval '30 days') end
from (select id i, (least(current_date - 1, due_date + case when number % 5 = 0 then 3 else -2 end) + time '15:00')::timestamptz c
      from public.actions where organization_id = pg_temp.org() and status::text = 'concluida' and followup_of is null) x
where id = x.i;
update public.events set closed_at = least(now() - interval '1 day', occurred_at + interval '20 days')
where organization_id = pg_temp.org() and status::text = 'concluido';
select set_config('ehs.acao_rpc', '', true), set_config('ehs.evento_rpc', '', true);

select set_config('request.jwt.claims', '', true);
commit;

-- Conferência
select (select count(*) from public.workers where organization_id = 'de000000-0000-4000-a000-000000000001') as trabalhadores,
  (select count(*) from public.risks where organization_id = 'de000000-0000-4000-a000-000000000001') as riscos,
  (select count(*) from public.ppe_items where organization_id = 'de000000-0000-4000-a000-000000000001') as epis,
  (select count(*) from public.aprs where organization_id = 'de000000-0000-4000-a000-000000000001') as aprs,
  (select count(*) from public.work_permits where organization_id = 'de000000-0000-4000-a000-000000000001') as pts,
  (select count(*) from public.events where organization_id = 'de000000-0000-4000-a000-000000000001') as eventos,
  (select count(*) from public.actions where organization_id = 'de000000-0000-4000-a000-000000000001') as acoes;
