-- EHS One · DEMO parte 1 de 2: empresa "Metalúrgica Demonstração (DEMO)", 5 logins, 50 trabalhadores, PGR, EPI e horas. Dados 100% fictícios.
-- Antes de rodar: troque TROQUE-ESTA-SENHA (linha abaixo) pela senha dos 5 logins da demo (8 ou mais caracteres).
-- Pode rodar de novo: apaga a demo anterior e cria tudo outra vez, com as datas de hoje. Depois rode a parte 2.
select set_config('demo.senha', 'TROQUE-ESTA-SENHA', false);

begin;
set local search_path = public, extensions;
do $v$ begin
  if current_setting('demo.senha') = 'TROQUE-' || 'ESTA-SENHA' or length(current_setting('demo.senha')) < 8 then
    raise exception 'Na 4ª linha, troque o texto de exemplo pela senha da demo (8 ou mais caracteres).';
  end if;
end $v$;

-- 1. Apaga a demo anterior (só ela)
do $apagar$
declare org constant uuid := 'de000000-0000-4000-a000-000000000001'; t record; falta int; passo int := 0;
begin
  if exists (select 1 from public.organizations where id = org and name <> 'Metalúrgica Demonstração (DEMO)') then
    raise exception 'O código % não é da empresa de demonstração: nada foi apagado.', org;
  end if;
  -- Desliga as travas (assinatura e revisão não se apagam no uso normal) só durante este SQL; religa no fim.
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and exists (select 1 from pg_trigger g where g.tgrelid = c.oid and not g.tgisinternal)
  loop execute format('alter table public.%I disable trigger user', t.relname); end loop;
  -- Apaga as linhas da demo; o que depende de outra tabela sai numa próxima volta.
  loop
    falta := 0; passo := passo + 1;
    for t in select c.table_name from information_schema.columns c
      join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
      where c.table_schema = 'public' and c.column_name = 'organization_id' and tb.table_type = 'BASE TABLE' and c.table_name <> 'organizations'
    loop
      begin
        execute format('delete from public.%I where organization_id = $1', t.table_name) using org;
      exception when foreign_key_violation then falta := falta + 1;
      end;
    end loop;
    exit when falta = 0;
    if passo > 20 then raise exception 'Não consegui apagar a demo: dependência entre tabelas.'; end if;
  end loop;
  delete from public.organizations where id = org;
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and exists (select 1 from pg_trigger g where g.tgrelid = c.oid and not g.tgisinternal)
  loop execute format('alter table public.%I enable trigger user', t.relname); end loop;
  delete from auth.users where id::text like 'de000000-0000-4000-a000-0000000000a_';
end $apagar$;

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

-- 2. Empresa, unidades, setores, cargos
insert into public.organizations (id, name, segment, employee_count, plan, status, risk_grade, emergency_phone)
values (pg_temp.org(), 'Metalúrgica Demonstração (DEMO)', 'Metalurgia (dados fictícios)', 50, 'profissional', 'ativo', 3, '(00) 0000-0000');
insert into public.units (id, organization_id, name, address) values
  (pg_temp.id('un1'), pg_temp.org(), 'Unidade Fabril', 'Rua Fictícia, 100 · Distrito Industrial'),
  (pg_temp.id('un2'), pg_temp.org(), 'Centro de Distribuição', 'Avenida Exemplo, 2000');
insert into public.sectors (id, organization_id, unit_id, name)
select pg_temp.setor(k), pg_temp.org(), pg_temp.id(u), n from (values
  ('1', 'un1', 'Usinagem'), ('2', 'un1', 'Caldeiraria e Solda'), ('3', 'un1', 'Pintura'),
  ('4', 'un1', 'Manutenção'), ('5', 'un2', 'Expedição e Logística'), ('6', 'un2', 'Administrativo')) v(k, u, n);
insert into public.job_roles (id, organization_id, name)
select pg_temp.id('cargo-' || k), pg_temp.org(), n from (values
  ('tst', 'Técnico(a) de Segurança do Trabalho'), ('sup', 'Supervisor(a) de Produção'), ('1', 'Operador(a) de Torno CNC'),
  ('2', 'Soldador(a)'), ('3', 'Pintor(a) Industrial'), ('4', 'Mecânico(a) de Manutenção'),
  ('5', 'Operador(a) de Empilhadeira'), ('6', 'Assistente Administrativo(a)')) v(k, n);

-- 3. Logins da demo (senha escolhida acima) e 50 trabalhadores
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data,
  raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', pg_temp.u(n), 'authenticated', 'authenticated', e,
  crypt(current_setting('demo.senha'), gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}',
  jsonb_build_object('full_name', nome), now(), now(), '', '', '', '', '', '', '', ''
from (values (1, 'ehs.demo@example.com', 'EHS Demo'), (2, 'gestor.demo@example.com', 'Gestor Demo'),
  (3, 'trabalhador.demo@example.com', 'Trabalhador Demo'), (4, 'executivo.demo@example.com', 'Executivo Demo'),
  (5, 'auditor.demo@example.com', 'Auditor Demo')) v(n, e, nome);
insert into auth.identities (id, provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id::text, id, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true), 'email', now(), now(), now()
from auth.users where id::text like 'de000000-0000-4000-a000-0000000000a_';
insert into public.memberships (organization_id, user_id, role) values
  (pg_temp.org(), pg_temp.u(1), 'admin_ehs'), (pg_temp.org(), pg_temp.u(2), 'gestor'), (pg_temp.org(), pg_temp.u(3), 'trabalhador'),
  (pg_temp.org(), pg_temp.u(4), 'executivo'), (pg_temp.org(), pg_temp.u(5), 'auditor');

insert into public.workers (id, organization_id, full_name, sector_id, job_role_id, user_id, email, hired_at, active)
select pg_temp.w(g), pg_temp.org(),
  (array['Ana','Bruno','Carla','Diego','Eduarda','Felipe','Gabriela','Henrique','Isabela','Júlio','Karina','Lucas','Mariana',
         'Nelson','Olívia','Paulo','Quitéria','Rafael','Sabrina','Tiago','Ursula','Vinícius','Wesley','Yasmin','Zeca'])[1 + g % 25]
  || ' ' || (array['Almeida Prado','Barros Lima','Campos Neves','Duarte Rocha','Esteves Moura','Falcão Reis','Gouveia Pinto',
         'Holanda Viana','Ipanema Sales','Jardim Costa'])[1 + (g * 3) % 10] || ' (fictício)',
  pg_temp.setor(case g when 1 then '6' when 2 then '1' when 3 then '1' else (1 + g % 6)::text end),
  pg_temp.id('cargo-' || case g when 1 then 'tst' when 2 then 'sup' when 3 then '1'
    when 4 then 'sup' when 5 then 'sup' when 6 then 'sup' when 7 then 'sup' else (1 + g % 6)::text end),
  case when g <= 3 then pg_temp.u(g) end,
  case g when 1 then 'ehs.demo@example.com' when 2 then 'gestor.demo@example.com' when 3 then 'trabalhador.demo@example.com' end,
  current_date - (200 + g * 37), true
from generate_series(1, 50) g;
-- Supervisores: w2 na Usinagem; w4, w5, w6 e w7 nos setores 2, 3, 4 e 5
update public.workers set sector_id = pg_temp.setor(s) from (values (4, '2'), (5, '3'), (6, '4'), (7, '5')) v(g, s)
where id = pg_temp.w(v.g);
update public.workers w set leader_id = (select l.id from public.workers l where l.organization_id = pg_temp.org()
  and l.sector_id = w.sector_id and l.id in (pg_temp.w(2), pg_temp.w(4), pg_temp.w(5), pg_temp.w(6), pg_temp.w(7)) limit 1)
where w.organization_id = pg_temp.org() and w.id not in (pg_temp.w(1), pg_temp.w(2), pg_temp.w(4), pg_temp.w(5), pg_temp.w(6), pg_temp.w(7));
create function pg_temp.lider(setor text) returns uuid language sql stable as $$
  select case setor when '1' then pg_temp.w(2) when '2' then pg_temp.w(4) when '3' then pg_temp.w(5)
    when '4' then pg_temp.w(6) else pg_temp.w(7) end $$;
create function pg_temp.equipe(setor text, n int) returns uuid language sql stable as $$
  select id from public.workers where organization_id = pg_temp.org() and sector_id = pg_temp.setor(setor)
    and id not in (pg_temp.w(1), pg_temp.w(2), pg_temp.w(4), pg_temp.w(5), pg_temp.w(6), pg_temp.w(7))
  order by full_name offset n limit 1 $$;

-- 4. PGR: matriz 5×5 da empresa, inventário com 30 riscos e revisão publicada
select pg_temp.como(1);
insert into public.processes (id, organization_id, sector_id, name)
select pg_temp.id('proc' || s), pg_temp.org(), pg_temp.setor(s), n from (values ('1', 'Usinagem de peças'),
  ('2', 'Soldagem e montagem'), ('3', 'Pintura industrial'), ('4', 'Manutenção de equipamentos'),
  ('5', 'Armazenagem e expedição'), ('6', 'Rotinas administrativas')) v(s, n);
insert into public.activities (id, organization_id, process_id, name)
select pg_temp.id('ativ' || k), pg_temp.org(), pg_temp.id('proc' || left(k, 1)), n from (values
  ('1a', 'Operação de torno CNC'), ('1b', 'Rebarbação manual'), ('2a', 'Solda MIG em estruturas'), ('2b', 'Corte com maçarico'),
  ('3a', 'Pintura com pistola em cabine'), ('3b', 'Preparo de tintas e solventes'), ('4a', 'Manutenção elétrica de painéis'),
  ('4b', 'Manutenção mecânica em altura'), ('5a', 'Movimentação com empilhadeira'), ('5b', 'Carga e descarga de caminhões'),
  ('6a', 'Trabalho em computador')) v(k, n);
insert into public.risks (id, organization_id, activity_id, risk_type, hazard, source, possible_harm, exposed_count, severity, probability, existing_controls, additional_controls)
select pg_temp.id('risco' || row_number() over ()), pg_temp.org(), pg_temp.id('ativ' || a), t::public.risk_type, h, f, d, e, s, p, c, nullif(x, '')
from (values
  ('1a','acidente','Contato com partes móveis da placa do torno','Placa e cavaco','Amputação ou fratura de dedos',6,5,2,'Proteção com intertravamento; botão de emergência',''),
  ('1a','fisico','Ruído contínuo','Usinagem','Perda auditiva induzida por ruído',6,3,4,'Protetor auricular tipo concha','Enclausurar a bomba de refrigeração'),
  ('1a','quimico','Névoa de fluido de corte','Fluido solúvel','Dermatite e irritação respiratória',6,2,3,'Luva nitrílica; troca do fluido',''),
  ('1a','acidente','Projeção de cavacos','Usinagem','Lesão nos olhos',6,3,3,'Óculos de proteção; anteparo',''),
  ('1b','acidente','Corte com rebarbas','Peças usinadas','Cortes nas mãos',4,2,4,'Luva anticorte nível 5',''),
  ('1b','ergonomico','Movimentos repetitivos de punho','Rebarbação','LER/DORT',4,3,3,'Rodízio a cada 2 h','Bancada com altura regulável'),
  ('2a','fisico','Radiação não ionizante do arco','Solda MIG','Queimaduras e lesões nos olhos',8,3,4,'Máscara de solda automática; biombos',''),
  ('2a','quimico','Fumos metálicos','Solda MIG','Doença pulmonar',8,4,3,'Exaustão local; respirador PFF2','Medir fumos (avaliação quantitativa)'),
  ('2a','acidente','Queimadura por respingos','Solda','Queimaduras',8,3,3,'Avental e mangote de raspa',''),
  ('2b','acidente','Incêndio por fagulhas','Corte com maçarico','Queimaduras e danos materiais',3,5,2,'Permissão de trabalho a quente; extintor',''),
  ('2b','acidente','Vazamento de gás combustível','Cilindros de acetileno','Explosão',3,5,1,'Válvula corta-chama; cilindros presos',''),
  ('3a','quimico','Vapores orgânicos de tintas','Pistola de pintura','Intoxicação',5,4,3,'Cabine com exaustão; respirador com filtro químico',''),
  ('3a','acidente','Atmosfera inflamável na cabine','Solventes','Incêndio e explosão',5,5,2,'Equipamentos à prova de explosão; aterramento',''),
  ('3b','quimico','Contato com solventes','Diluente','Dermatite',3,3,3,'Luva nitrílica; lava-olhos',''),
  ('3b','ergonomico','Levantamento de latas de 18 L','Preparo de tintas','Lombalgia',3,3,3,'Carrinho para latas',''),
  ('4a','acidente','Choque elétrico','Painéis energizados','Morte',4,5,2,'Bloqueio e etiquetagem; NR-10','Termografia semestral'),
  ('4a','acidente','Arco elétrico','Manobra de disjuntores','Queimaduras graves',4,5,1,'Vestimenta antichama ATPV 8',''),
  ('4b','acidente','Queda de altura','Plataforma e escadas','Fratura ou morte',4,5,2,'Cinto paraquedista; linha de vida',''),
  ('4b','acidente','Queda de ferramentas','Trabalho sobre a linha','Lesão em quem está embaixo',4,3,2,'Isolamento da área; porta-ferramentas',''),
  ('4b','fisico','Calor no telhado','Telhado metálico','Estresse térmico',4,3,3,'Pausas e hidratação',''),
  ('5a','acidente','Atropelamento por empilhadeira','Circulação mista','Fraturas ou morte',7,5,3,'Faixas de pedestre; alarme de ré','Separar rotas com barreiras físicas'),
  ('5a','acidente','Tombamento da empilhadeira','Rampas e carga alta','Esmagamento',4,5,1,'Cinto do operador; limite de carga',''),
  ('5a','quimico','Monóxido de carbono','Empilhadeira a GLP','Intoxicação',7,3,2,'Manutenção do motor; ventilação',''),
  ('5b','ergonomico','Levantamento manual de volumes','Carga e descarga','Lombalgia',6,3,4,'Treinamento; paleteira','Plataforma niveladora'),
  ('5b','acidente','Queda de carga','Paletes empilhados','Contusões',6,3,2,'Filme stretch; altura máxima',''),
  ('5b','fisico','Frio da câmara de expedição','Doca refrigerada','Hipotermia leve',3,2,2,'Japona térmica; tempo limite',''),
  ('6a','ergonomico','Postura sentada prolongada','Posto de trabalho','Dor lombar e cervical',8,2,3,'Cadeira regulável; pausas',''),
  ('6a','psicossocial','Sobrecarga de trabalho','Prazos de fechamento','Estresse',8,3,2,'Distribuição de tarefas',''),
  ('6a','fisico','Iluminação inadequada','Salas internas','Fadiga visual',8,2,2,'Luminárias LED',''),
  ('6a','acidente','Queda no mesmo nível','Fios no piso','Contusões',8,2,2,'Canaletas para cabos','')
) v(a, t, h, f, d, e, s, p, c, x);
select public.publicar_revisao_pgr(pg_temp.org(), 'Revisão anual do inventário de riscos (demonstração)');

-- 5. EPI: 30 itens, estoque, entregas assinadas
insert into public.ppe_items (id, organization_id, name, category, ca_number, ca_valid_until, manufacturer, stock, min_stock, replacement_days)
select pg_temp.id('epi' || i), pg_temp.org(), n, c, '99' || lpad(i::text, 4, '0'), current_date + v, 'Fabricante Fictício ' || (1 + i % 4), 0, m, r
from (values
  (1,'Óculos de proteção incolor','olhos_face',400,20,90),(2,'Óculos de proteção escuro','olhos_face',380,5,90),
  (3,'Protetor facial em policarbonato','olhos_face',300,3,180),(4,'Máscara de solda automática','olhos_face',500,2,730),
  (5,'Protetor auricular tipo plug','auditiva',600,100,15),(6,'Protetor auricular tipo concha','auditiva',250,10,365),
  (7,'Respirador PFF2 sem válvula','respiratoria',200,50,7),(8,'Respirador semifacial com filtro químico','respiratoria',-12,5,180),
  (9,'Filtro químico para vapores orgânicos','respiratoria',150,10,30),(10,'Luva de vaqueta','membros_superiores',350,30,30),
  (11,'Luva nitrílica','membros_superiores',420,40,15),(12,'Luva anticorte nível 5','membros_superiores',25,20,60),(13,'Luva isolante classe 0','membros_superiores',600,2,180),
  (14,'Mangote de raspa para solda','membros_superiores',300,4,180),(15,'Avental de raspa para solda','tronco',300,4,365),
  (16,'Vestimenta antichama ATPV 8','tronco',520,4,365),(17,'Japona térmica','tronco',700,6,730),
  (18,'Capacete classe B com jugular','cabeca',800,10,730),(19,'Touca árabe para solda','cabeca',-40,6,180),
  (20,'Botina de segurança com bico de composite','membros_inferiores',450,15,180),(21,'Botina isolante para eletricista','membros_inferiores',450,4,365),
  (22,'Bota de PVC cano longo','membros_inferiores',600,4,365),(23,'Cinto paraquedista com dois talabartes','quedas',300,4,1825),
  (24,'Trava-quedas para linha de vida','quedas',300,2,1825),(25,'Creme protetor para pele grupo 2','outros',180,10,30),
  (26,'Perneira de raspa','membros_inferiores',300,4,365),(27,'Macacão de pintura descartável','tronco',240,20,7),
  (28,'Colete refletivo','tronco',600,10,365),(29,'Calçado de segurança para escritório','membros_inferiores',900,0,730),
  (30,'Respirador facial inteiro','respiratoria',10,2,365)) v(i, n, c, v, m, r);
select public.movimentar_estoque(pg_temp.id('epi' || i), q, 'Compra inicial (demonstração)')
from (values (1,60),(2,8),(3,6),(4,12),(5,300),(6,20),(7,30),(8,21),(9,30),(10,80),(11,90),(12,14),(13,12),(14,18),(15,18),
  (16,16),(17,10),(18,48),(19,10),(20,73),(21,16),(22,8),(23,16),(24,4),(25,30),(26,8),(27,66),(28,28),(29,14),(30,3)) v(i, q);
insert into public.ppe_deliveries (id, organization_id, ppe_item_id, worker_id, delivered_on, quantity, reason, ca_number, size)
select pg_temp.id('ent' || g || '-' || i), pg_temp.org(), pg_temp.id('epi' || i), pg_temp.w(g), current_date - (g * 7 + i) % 150, q, 'primeira',
  '99' || lpad(i::text, 4, '0'), case when i in (20, 21, 22) then '41' end
from generate_series(2, 50) g
cross join lateral (select unnest(case (case when g in (2, 3) then 1 when g between 4 and 7 then g - 2 else 1 + g % 6 end)
  when 1 then array[1, 5, 10, 20] when 2 then array[4, 14, 15, 20] when 3 then array[8, 11, 27, 20]
  when 4 then array[13, 16, 21, 23] when 5 then array[18, 20, 28, 12] else array[29] end) as i) e
cross join lateral (select case when e.i in (5, 7, 27) then 4 else 1 end as q) x;
do $ass$ declare d record; begin
  for d in select id from public.ppe_deliveries where organization_id = pg_temp.org() order by id loop
    if ('x' || left(d.id::text, 2))::bit(8)::int % 10 < 8 then perform pg_temp.assinar('epi', d.id); end if;
  end loop;
end $ass$;

-- 6. Horas trabalhadas do ano (painel: TF e TG)
insert into public.hht_records (organization_id, month, workers_count, hours_worked, notes)
select pg_temp.org(), make_date(extract(year from now())::int, m, 1), 48 + m % 3, (48 + m % 3) * 176, 'Folha de ponto (demonstração)'
from generate_series(1, extract(month from now())::int) m;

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
