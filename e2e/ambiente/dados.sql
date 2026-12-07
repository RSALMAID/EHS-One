-- EHS One · dados FICTÍCIOS dos testes de fluxo (Playwright). Nunca rodar no Supabase de produção.
-- Empresa A completa; Empresa B (isolamento); Empresa C suspensa (bloqueio); auditor na A.
begin;
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'ehs@demo.local'),
  ('00000000-0000-0000-0000-0000000000a2', 'gestor@demo.local'),
  ('00000000-0000-0000-0000-0000000000a3', 'trabalhador@demo.local'),
  ('00000000-0000-0000-0000-0000000000a4', 'executivo@demo.local'),
  ('00000000-0000-0000-0000-0000000000a5', 'auditor@demo.local'),
  ('00000000-0000-0000-0000-0000000000b9', 'ehs-b@demo.local'),
  ('00000000-0000-0000-0000-0000000000c9', 'ehs-c@demo.local');
insert into public.organizations (id, name, plan, status) values
  ('00000000-0000-0000-0000-00000000000a', 'Metalúrgica Demonstração Ltda', 'profissional', 'ativo'),
  ('00000000-0000-0000-0000-00000000000b', 'Empresa Demo B', 'profissional', 'ativo'),
  ('00000000-0000-0000-0000-00000000000c', 'Empresa Demo C Suspensa', 'profissional', 'ativo');
insert into public.memberships (organization_id, user_id, role) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a1', 'admin_ehs'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a2', 'gestor'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a3', 'trabalhador'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a4', 'executivo'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000a5', 'auditor'),
  ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000000b9', 'admin_ehs'),
  ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-0000000000c9', 'admin_ehs');
insert into public.events (organization_id, kind, occurred_at, description, lost_days) values
  ('00000000-0000-0000-0000-00000000000b', 'acidente_com_afastamento', now() - interval '2 days', 'Evento sigiloso da empresa B', 30);
insert into public.units (id, organization_id, name) values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000a', 'Unidade Fictícia Norte');
insert into public.sectors (id, organization_id, unit_id, name) values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000b1', 'Manutenção Mecânica e Elétrica'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000b1', 'Expedição');
insert into public.job_roles (id, organization_id, name) values ('00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-00000000000a', 'Mecânico de manutenção industrial');
insert into public.workers (id, organization_id, full_name, sector_id, job_role_id, user_id, email) values
  ('00000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-00000000000a', 'Maria Aparecida dos Santos Oliveira Ficticia', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a3', 'trabalhador@demo.local'),
  ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-00000000000a', 'João Demonstração Pereira', '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1', '00000000-0000-0000-0000-0000000000a2', 'gestor@demo.local');
insert into public.workers (organization_id, full_name, sector_id, job_role_id)
  select '00000000-0000-0000-0000-00000000000a', 'Trabalhador Fictício ' || g, '00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000d1' from generate_series(1, 8) g;

-- EPI
insert into public.ppe_items (id, organization_id, name, ca_number, ca_valid_until, stock, min_stock, replacement_days) values
  ('00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-00000000000a', 'Luva de segurança em vaqueta com reforço na palma', '99901', current_date - 10, 4, 20, 30),
  ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-00000000000a', 'Óculos de proteção incolor', '99902', current_date + 15, 9, 10, 90),
  ('00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-00000000000a', 'Protetor auricular tipo plug', '99903', current_date + 400, 130, 50, 15);
insert into public.ppe_deliveries (organization_id, ppe_item_id, worker_id, delivered_on, quantity, reason, ca_number) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000e1', current_date - 40, 2, 'primeira', '99901'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000e1', current_date - 5, 1, 'primeira', '99902'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000e1', current_date - 1, 10, 'troca', '99903');

-- PGR
insert into public.processes (id, organization_id, sector_id, name) values ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000000c1', 'Manutenção preventiva de equipamentos');
insert into public.activities (id, organization_id, process_id, name) values ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000101', 'Troca de correia do transportador');
insert into public.risks (id, organization_id, activity_id, risk_type, hazard, possible_harm, severity, probability, existing_controls) values
  ('00000000-0000-0000-0000-000000000103', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000102', 'acidente', 'Prensamento de mãos entre correia e polia', 'Amputação de dedos', 5, 4, 'Bloqueio e etiquetagem'),
  ('00000000-0000-0000-0000-000000000104', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000102', 'fisico', 'Ruído contínuo acima de 85 dB(A)', 'Perda auditiva', 3, 3, 'Protetor auricular');

-- APR e PT
insert into public.aprs (id, organization_id, number, title, sector_id, location, planned_on, description, status, window_start) values
  ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-00000000000a', 1, 'Troca de correia do transportador TC-04 com bloqueio de energias', '00000000-0000-0000-0000-0000000000c1', 'Galpão 2, linha de envase, área próxima à balança', current_date, 'Retirar correia desgastada e instalar nova', 'rascunho', now());
insert into public.apr_steps (organization_id, apr_id, position, step, hazard, harm, severity, probability, controls) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000201', 1, 'Bloquear energias do transportador', 'Partida inesperada', 'Prensamento', 5, 3, 'Cadeado e etiqueta em cada fonte de energia; teste de partida'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000201', 2, 'Remover a correia desgastada', 'Prensamento de mãos', 'Lesão nas mãos', 4, 3, 'Luvas, ferramenta adequada, dois trabalhadores');
insert into public.task_signatures (organization_id, apr_id, worker_id, role) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-0000000000e1', 'executante');
insert into public.work_permits (id, organization_id, number, kind, apr_id, sector_id, location, description, valid_from, valid_until) values
  ('00000000-0000-0000-0000-000000000301', '00000000-0000-0000-0000-00000000000a', 1, 'altura', '00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-0000000000c1', 'Telhado do galpão 2', 'Troca de telhas translúcidas sobre a linha de envase', now(), now() + interval '6 hours');
insert into public.permit_checks (organization_id, permit_id, position, question) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000301', 1, 'Linha de vida instalada e inspecionada?'),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000301', 2, 'Cinto tipo paraquedista com talabarte duplo inspecionado?');
insert into public.task_signatures (organization_id, permit_id, worker_id, role) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000301', '00000000-0000-0000-0000-0000000000e1', 'executante');

-- Eventos
insert into public.events (organization_id, kind, occurred_at, sector_id, location, description, reported_by, lost_days) values
  ('00000000-0000-0000-0000-00000000000a', 'acidente_com_afastamento', now() - interval '20 days', '00000000-0000-0000-0000-0000000000c1', 'Galpão 2', 'Corte no antebraço durante a troca de lâmina da guilhotina', '00000000-0000-0000-0000-0000000000a3', 6),
  ('00000000-0000-0000-0000-00000000000a', 'quase_acidente', now() - interval '3 days', '00000000-0000-0000-0000-0000000000c2', 'Doca 1', 'Empilhadeira passou rente ao pedestre na faixa', '00000000-0000-0000-0000-0000000000a3', null),
  ('00000000-0000-0000-0000-00000000000a', 'desvio_seguranca', now() - interval '1 day', '00000000-0000-0000-0000-0000000000c1', 'Oficina', 'Esmeril sem proteção da rebolo', '00000000-0000-0000-0000-0000000000a3', null);

-- Ações
insert into public.actions (organization_id, origin, problem, action, responsible_id, due_date) values
  ('00000000-0000-0000-0000-00000000000a', 'ocorrencia', 'Guilhotina sem proteção na troca de lâmina', 'Instalar suporte de troca de lâmina e treinar operadores no procedimento', '00000000-0000-0000-0000-0000000000e1', current_date - 2),
  ('00000000-0000-0000-0000-00000000000a', 'pgr', 'Ruído acima de 85 dB(A) na linha de envase', 'Enclausurar o compressor e medir de novo', '00000000-0000-0000-0000-0000000000e1', current_date + 20),
  ('00000000-0000-0000-0000-00000000000a', 'inspecao', 'Extintor vencido no corredor B', 'Trocar o extintor e revisar a rota de inspeção', '00000000-0000-0000-0000-0000000000e2', current_date + 5);

-- Checklist
insert into public.checklist_templates (id, organization_id, name, equipment) values ('00000000-0000-0000-0000-000000000401', '00000000-0000-0000-0000-00000000000a', 'Inspeção diária de empilhadeira a combustão', 'Empilhadeira');
insert into public.checklist_items (organization_id, template_id, position, question, allow_na) values
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000401', 1, 'Buzina e alarme de ré funcionam?', false),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000401', 2, 'Garfos sem trincas, empenamentos ou desgaste acima do permitido pelo fabricante?', true),
  ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000401', 3, 'Cinto de segurança em bom estado?', false);

-- HHT
insert into public.hht_records (organization_id, month, workers_count, hours_worked)
  select '00000000-0000-0000-0000-00000000000a', make_date(extract(year from now())::int, m, 1), 10, 1760 from generate_series(1, extract(month from now())::int) m;
commit;
-- Situações do fluxo, gravadas sem os gatilhos (só no banco de teste).
begin;
set local session_replication_role = replica;
update public.aprs set status = 'em_execucao', expires_at = now() + interval '20 hours', started_at = now(), matrix_size = 5 where id = '00000000-0000-0000-0000-000000000201';
update public.work_permits set status = 'liberada', issued_at = now() where id = '00000000-0000-0000-0000-000000000301';
update public.events set status = 'em_investigacao', investigation_due = current_date - 2 where kind = 'acidente_com_afastamento';
commit;
-- Empresa C fica suspensa depois de montada.
update public.organizations set status = 'suspenso' where id = '00000000-0000-0000-0000-00000000000c';
