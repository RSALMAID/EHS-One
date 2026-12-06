-- EHS One · 0061 · V1 comercial, Etapa 12: Indicadores
-- 1. Horas trabalhadas (HHT) voltam: um lançamento por mês (empresa toda ou por unidade), base da TF e da TG (NBR 14280).
-- 2. EPI ganha estoque mínimo (opcional), para o aviso de estoque baixo.
-- 3. O painel calcula tudo no banco, numa função só: eventos, taxas, PGR, APR e PT, EPI, ações e checklists.
--    Cada bloco só aparece com o módulo liberado; empresa suspensa ou cancelada não vê o painel; o Auditor também lê.
-- Não apaga dados. Pode rodar mais de uma vez. Precisa do 0060 rodado antes.
begin;
set local client_min_messages = warning;
do $guarda$
begin
  if to_regprocedure('public.validar_acao(uuid)') is null then raise exception 'Rode antes o 0060_v1_acoes.sql.'; end if;
end
$guarda$;

create table if not exists public.hht_records (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  unit_id uuid references public.units(id) on delete restrict,
  workers_count integer not null check (workers_count >= 0),
  hours_worked numeric not null check (hours_worked >= 0),
  notes text,
  created_by uuid default auth.uid() references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists hht_records_mes_unidade_idx
  on public.hht_records (organization_id, month, coalesce(unit_id, '00000000-0000-0000-0000-000000000000'::uuid));

create or replace function public.hht_same_org_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.unit_id is not null and not exists (select 1 from public.units where id = new.unit_id and organization_id = new.organization_id) then
    raise exception 'Unidade de outra empresa.';
  end if;
  return new;
end $$;
drop trigger if exists hht_records_same_org on public.hht_records;
create trigger hht_records_same_org before insert or update on public.hht_records for each row execute function public.hht_same_org_check();
drop trigger if exists hht_records_touch on public.hht_records;
create trigger hht_records_touch before update on public.hht_records for each row execute function public.touch_updated_at();
drop trigger if exists hht_records_audit on public.hht_records;
create trigger hht_records_audit after insert or update or delete on public.hht_records for each row execute function public.audit_row();
drop trigger if exists hht_records_estado_empresa on public.hht_records;
create trigger hht_records_estado_empresa before insert or update or delete on public.hht_records
  for each row execute function public.guard_org_write('dashboard');

alter table public.hht_records enable row level security;
drop policy if exists hht_records_select on public.hht_records;
create policy hht_records_select on public.hht_records for select using (public.is_staff(organization_id));
drop policy if exists hht_records_write on public.hht_records;
create policy hht_records_write on public.hht_records for all
  using (public.has_role(organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[]))
  with check (public.has_role(organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[]));
drop policy if exists hht_records_estado_empresa on public.hht_records;
create policy hht_records_estado_empresa on public.hht_records as restrictive for select to authenticated
  using (organization_id in (select public.orgs_com_modulo('dashboard')) or (select public.is_platform_admin()));
revoke all on public.hht_records from anon;
grant select, insert, update, delete on public.hht_records to authenticated;

alter table public.ppe_items add column if not exists min_stock integer check (min_stock is null or min_stock >= 0);

-- Quem vê o painel: equipe, executivo e auditor; só empresa com acesso de leitura e com o módulo Indicadores.
create or replace function public.painel_pode(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.memberships m where m.organization_id = p_org and m.user_id = auth.uid()
                 and m.role::text in ('proprietario', 'admin_ehs', 'gestor', 'consultor', 'executivo', 'auditor'))
     and p_org in (select public.orgs_leitura())
     and public.has_module(p_org, 'dashboard');
$$;

create or replace function public.painel_filtros(p_org uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when public.painel_pode(p_org) then jsonb_build_object(
    'unidades', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', name) order by name), '[]') from public.units where organization_id = p_org),
    'setores', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', name, 'unidade', unit_id) order by name), '[]') from public.sectors where organization_id = p_org))
  end;
$$;

create or replace function public.painel_indicadores(p_org uuid, p_ano integer, p_unidade uuid default null, p_setor uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $f$
declare
  ini date := make_date(p_ano, 1, 1);
  fim date := make_date(p_ano + 1, 1, 1);
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  setores uuid[];
  filtra boolean := p_unidade is not null or p_setor is not null;
  m_ev boolean; m_pgr boolean; m_apr boolean; m_epi boolean; m_acoes boolean; m_insp boolean;
  meses jsonb; tipos jsonb; eventos jsonb; acoes jsonb; pgr jsonb; aprpt jsonb; epi jsonb; insp jsonb;
  tam int; faixas jsonb;
begin
  if not public.painel_pode(p_org) then raise exception 'Sem acesso ao painel desta empresa.'; end if;
  m_ev := public.has_module(p_org, 'eventos'); m_pgr := public.has_module(p_org, 'pgr'); m_apr := public.has_module(p_org, 'apr_pt');
  m_epi := public.has_module(p_org, 'epi'); m_acoes := public.has_module(p_org, 'acoes'); m_insp := public.has_module(p_org, 'inspecoes');
  if p_setor is not null then
    setores := array[p_setor];
  elsif p_unidade is not null then
    select coalesce(array_agg(id), '{}') into setores from public.sectors where organization_id = p_org and unit_id = p_unidade;
  end if;

  -- Eventos por mês e horas trabalhadas (taxas por setor não existem: HHT é da empresa ou da unidade)
  with ev as (
    select e.kind::text as kind, e.lost_days, e.debited_days, extract(month from (e.occurred_at at time zone 'America/Sao_Paulo'))::int as mes
    from public.events e
    where m_ev and e.organization_id = p_org and e.status <> 'cancelado' and e.occurred_at >= ini and e.occurred_at < fim
      and (not filtra or e.sector_id = any(setores))
  ), h as (
    select extract(month from month)::int as mes, unit_id, workers_count, hours_worked
    from public.hht_records where organization_id = p_org and month >= ini and month < fim
  ), hm as (
    select s.mes,
      case when p_setor is not null then null
           when p_unidade is not null then (select sum(hours_worked) from h where h.mes = s.mes and h.unit_id = p_unidade)
           else coalesce((select sum(hours_worked) from h where h.mes = s.mes and h.unit_id is null), (select sum(hours_worked) from h where h.mes = s.mes)) end as hht,
      case when p_setor is not null then null
           when p_unidade is not null then (select sum(workers_count) from h where h.mes = s.mes and h.unit_id = p_unidade)
           else coalesce((select sum(workers_count) from h where h.mes = s.mes and h.unit_id is null), (select sum(workers_count) from h where h.mes = s.mes)) end as trab
    from generate_series(1, 12) as s(mes)
  )
  select
    (select jsonb_agg(jsonb_build_object(
        'mes', hm.mes - 1, 'hht', hm.hht, 'trabalhadores', hm.trab,
        'eventos', (select count(*) from ev where ev.mes = hm.mes and ev.kind not like 'desvio%'),
        'desvios', (select count(*) from ev where ev.mes = hm.mes and ev.kind like 'desvio%'),
        'comLesao', (select count(*) from ev where ev.mes = hm.mes and ev.kind in ('acidente_com_afastamento', 'acidente_sem_afastamento')),
        'comAfastamento', (select count(*) from ev where ev.mes = hm.mes and ev.kind = 'acidente_com_afastamento'),
        'dias', (select coalesce(sum(coalesce(lost_days, 0) + coalesce(debited_days, 0)), 0) from ev where ev.mes = hm.mes)
      ) order by hm.mes) from hm),
    (select coalesce(jsonb_object_agg(kind, n), '{}') from (select kind, count(*) as n from ev group by kind) t)
  into meses, tipos;

  if m_ev then
    select jsonb_build_object(
      'abertos', count(*) filter (where status::text in ('relatado', 'em_analise', 'em_investigacao')),
      'emInvestigacao', count(*) filter (where status::text in ('em_analise', 'em_investigacao')),
      'investigacaoAtrasada', count(*) filter (where status::text in ('relatado', 'em_analise', 'em_investigacao') and investigation_due < hoje))
    into eventos from public.events
    where organization_id = p_org and (not filtra or sector_id = any(setores));
  end if;

  -- Ações: estado atual da empresa toda (a ação não tem setor)
  if m_acoes then
    select jsonb_build_object(
      'abertas', count(*) filter (where status::text in ('aberta', 'em_andamento', 'aguardando_validacao')),
      'atrasadas', count(*) filter (where status::text in ('aberta', 'em_andamento') and due_date < hoje),
      'aguardandoValidacao', count(*) filter (where status::text = 'aguardando_validacao'),
      'reprogramadas', count(*) filter (where status::text in ('aberta', 'em_andamento', 'aguardando_validacao') and due_changes > 0),
      'concluidasNoAno', count(*) filter (where status::text = 'concluida' and closed_at >= ini and closed_at < fim),
      'noPrazo', count(*) filter (where status::text = 'concluida' and closed_at >= ini and closed_at < fim
                                    and (coalesce(due_original, due_date) is null or (closed_at at time zone 'America/Sao_Paulo')::date <= coalesce(due_original, due_date))),
      'eficaciaPendente', count(*) filter (where status::text = 'concluida' and efficacy_result is null),
      'eficaciaVencida', count(*) filter (where status::text = 'concluida' and efficacy_result is null and efficacy_due < hoje),
      'eficazes', count(*) filter (where efficacy_result = 'eficaz' and efficacy_checked_at >= ini and efficacy_checked_at < fim),
      'naoEficazes', count(*) filter (where efficacy_result = 'nao_eficaz' and efficacy_checked_at >= ini and efficacy_checked_at < fim),
      'porOrigem', jsonb_build_object(
        'ocorrencia', count(*) filter (where origin::text = 'ocorrencia' and status::text in ('aberta', 'em_andamento', 'aguardando_validacao')),
        'inspecao', count(*) filter (where origin::text = 'inspecao' and status::text in ('aberta', 'em_andamento', 'aguardando_validacao')),
        'pgr', count(*) filter (where origin::text = 'pgr' and status::text in ('aberta', 'em_andamento', 'aguardando_validacao'))))
    into acoes from public.actions where organization_id = p_org;
  end if;

  -- PGR: riscos por faixa da matriz da empresa (estado atual)
  if m_pgr then
    select size, bands into tam, faixas from public.risk_matrices where organization_id = p_org;
    tam := coalesce(tam, 5);
    if faixas is null or jsonb_array_length(faixas) = 0 then
      faixas := case tam
        when 3 then '[{"nome":"Baixo","min":1},{"nome":"Moderado","min":3},{"nome":"Alto","min":6}]'
        when 4 then '[{"nome":"Baixo","min":1},{"nome":"Moderado","min":4},{"nome":"Alto","min":8},{"nome":"Crítico","min":12}]'
        else '[{"nome":"Baixo","min":1},{"nome":"Moderado","min":5},{"nome":"Alto","min":10},{"nome":"Crítico","min":17}]' end::jsonb;
    end if;
    with r as (
      select x.status, x.matrix_size, coalesce(x.level, x.severity * x.probability, 0) as nivel
      from public.risks x
      left join public.activities a on a.id = x.activity_id
      left join public.processes p on p.id = a.process_id
      where x.organization_id = p_org and (not filtra or p.sector_id = any(setores))
    )
    select jsonb_build_object(
      'tamanho', tam,
      'total', (select count(*) from r where coalesce(status, 'ativo') <> 'eliminado'),
      'reavaliar', (select count(*) from r where coalesce(status, 'ativo') <> 'eliminado' and matrix_size is distinct from tam),
      'porSituacao', (select coalesce(jsonb_object_agg(s, n), '{}') from (select coalesce(status, 'ativo') as s, count(*) as n from r group by 1) t),
      'porFaixa', (select jsonb_agg(jsonb_build_object('nome', f.b ->> 'nome',
          'n', (select count(*) from r where coalesce(status, 'ativo') <> 'eliminado' and matrix_size = tam
                  and nivel >= (f.b ->> 'min')::int
                  and (f.prox is null or nivel < f.prox))) order by f.i)
        from (select b, i, lead((b ->> 'min')::int) over (order by i) as prox
              from jsonb_array_elements(faixas) with ordinality as e(b, i)) f))
    into pgr;
  end if;

  -- APR (pela data planejada) e PT (pelo início da validade) do ano; "agora" = estado atual
  if m_apr then
    with a as (
      select case when status::text in ('aprovada', 'em_execucao') and expires_at < now() then 'expirada' else status::text end as st, planned_on
      from public.aprs where organization_id = p_org and (not filtra or sector_id = any(setores))
    ), p as (
      select case when status::text = 'liberada' and valid_until < now() then 'expirada' else status::text end as st, valid_from
      from public.work_permits where organization_id = p_org and (not filtra or sector_id = any(setores))
    )
    select jsonb_build_object(
      'aprAno', (select count(*) from a where planned_on >= ini and planned_on < fim),
      'aprPorSituacao', (select coalesce(jsonb_object_agg(st, n), '{}') from (select st, count(*) as n from a where planned_on >= ini and planned_on < fim group by st) t),
      'aprEmExecucao', (select count(*) from a where st = 'em_execucao'),
      'aprEmRevisao', (select count(*) from a where st = 'aguardando_aprovacao'),
      'ptAno', (select count(*) from p where valid_from >= ini and valid_from < fim),
      'ptPorSituacao', (select coalesce(jsonb_object_agg(st, n), '{}') from (select st, count(*) as n from p where valid_from >= ini and valid_from < fim group by st) t),
      'ptLiberadas', (select count(*) from p where st = 'liberada'),
      'ptSuspensas', (select count(*) from p where st = 'suspensa'))
    into aprpt;
  end if;

  -- EPI: entregas do ano (pelo setor do trabalhador) e situação do cadastro (empresa toda)
  if m_epi then
    select jsonb_build_object(
      'entregasAno', (select count(*) from public.ppe_deliveries d left join public.workers w on w.id = d.worker_id
                      where d.organization_id = p_org and d.delivered_on >= ini and d.delivered_on < fim and (not filtra or w.sector_id = any(setores))),
      'unidadesAno', (select coalesce(sum(d.quantity), 0) from public.ppe_deliveries d left join public.workers w on w.id = d.worker_id
                      where d.organization_id = p_org and d.delivered_on >= ini and d.delivered_on < fim and (not filtra or w.sector_id = any(setores))),
      'itens', count(*),
      'caVencido', count(*) filter (where public.ca_situacao(ca_number, ca_valid_until, hoje) in ('vencido', 'cancelado', 'suspenso')),
      'caVence30', count(*) filter (where public.ca_situacao(ca_number, ca_valid_until, hoje) = 'vence_30'),
      'estoqueBaixo', count(*) filter (where stock <= coalesce(min_stock, 0)))
    into epi from public.ppe_items where organization_id = p_org and active;
  end if;

  -- Checklists do ano: atendimento = Sim ÷ (Sim + Não)
  if m_insp then
    with i as (
      select x.id, x.status, extract(month from x.inspected_on)::int as mes
      from public.inspections x
      where x.organization_id = p_org and x.inspected_on >= ini and x.inspected_on < fim and (not filtra or x.sector_id = any(setores))
    ), r as (
      select i.mes, ans.answer from i join public.inspection_answers ans on ans.inspection_id = i.id where ans.answer in ('conforme', 'nao_conforme')
    )
    select jsonb_build_object(
      'concluidas', (select count(*) from i where status = 'concluida'),
      'conformes', (select count(*) from r where answer = 'conforme'),
      'naoConformidades', (select count(*) from r where answer = 'nao_conforme'),
      'porMes', (select jsonb_agg(jsonb_build_array(
          (select count(*) from r where r.mes = s.mes and answer = 'conforme'),
          (select count(*) from r where r.mes = s.mes and answer = 'nao_conforme')) order by s.mes) from generate_series(1, 12) as s(mes)))
    into insp;
  end if;

  return jsonb_build_object('versao', 61, 'meses', meses, 'porTipo', case when m_ev then tipos end, 'eventos', eventos,
    'acoes', acoes, 'pgr', pgr, 'aprPt', aprpt, 'epi', epi, 'inspecoes', insp);
end;
$f$;

revoke all on function public.painel_pode(uuid), public.painel_filtros(uuid), public.painel_indicadores(uuid, integer, uuid, uuid),
  public.hht_same_org_check() from public, anon;
grant execute on function public.painel_pode(uuid), public.painel_filtros(uuid), public.painel_indicadores(uuid, integer, uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
