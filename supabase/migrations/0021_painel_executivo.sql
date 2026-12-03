-- EHS One · 0021 · Painel executivo
-- HHT pode ser lançado por unidade (ou para a empresa toda, como antes).
-- Novo perfil "executivo": só vê o Painel, com números consolidados.
-- painel_indicadores(): todos os números do Painel numa chamada, com filtro por
-- unidade e setor. Não apaga dados: o HHT já lançado continua valendo para a empresa toda.
--
-- Pode rodar mais de uma vez: se já foi rodado neste banco, não faz nada.

do $migracao$
begin
  if to_regprocedure('public.painel_indicadores(uuid,integer,uuid,uuid)') is not null then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;
  execute $sql$

alter type public.member_role add value if not exists 'executivo';

/* ---------------- HHT por unidade ---------------- */

alter table public.hht_records
  add column if not exists unit_id uuid references public.units(id) on delete restrict;
alter table public.hht_records drop constraint if exists hht_records_organization_id_month_key;
create unique index if not exists hht_records_mes_unidade_idx
  on public.hht_records (organization_id, month, coalesce(unit_id, '00000000-0000-0000-0000-000000000000'::uuid));

create or replace function public.hht_same_org_check()
returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if new.unit_id is not null and not exists (
    select 1 from public.units where id = new.unit_id and organization_id = new.organization_id) then
    raise exception 'registro de outra empresa';
  end if;
  return new;
end;
$f$;
create trigger hht_records_same_org before insert or update on public.hht_records
  for each row execute function public.hht_same_org_check();

/* ---------------- Números do Painel ---------------- */

-- Equipe e executivo leem os números consolidados (nunca as linhas de origem).
create or replace function public.painel_indicadores(p_org uuid, p_ano integer, p_unidade uuid default null, p_setor uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $f$
declare
  ini date := make_date(p_ano, 1, 1);
  fim date := make_date(p_ano + 1, 1, 1);
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  setores uuid[];
  filtra boolean := p_unidade is not null or p_setor is not null;
  meses jsonb;
  tipos jsonb;
  acoes jsonb;
  insp jsonb;
  dds jsonb;
begin
  if not exists (select 1 from public.memberships m where m.organization_id = p_org and m.user_id = auth.uid()
                 and m.role::text in ('proprietario', 'admin_ehs', 'gestor', 'medico', 'consultor', 'executivo')) then
    raise exception 'Sem acesso ao painel desta empresa.';
  end if;
  if p_setor is not null then
    setores := array[p_setor];
  elsif p_unidade is not null then
    select coalesce(array_agg(id), '{}') into setores from public.sectors where organization_id = p_org and unit_id = p_unidade;
  end if;

  with ev as (
    select e.kind::text as kind, e.lost_days, e.debited_days,
           extract(month from (e.occurred_at at time zone 'America/Sao_Paulo'))::int as mes
    from public.events e
    where e.organization_id = p_org and e.status <> 'cancelado'
      and e.occurred_at >= ini and e.occurred_at < fim
      and (not filtra or e.sector_id = any(setores))
  ), h as (
    select extract(month from month)::int as mes, unit_id, workers_count, hours_worked
    from public.hht_records where organization_id = p_org and month >= ini and month < fim
  ), hm as (
    select s.mes,
      case
        when p_setor is not null then null
        when p_unidade is not null then (select sum(hours_worked) from h where h.mes = s.mes and h.unit_id = p_unidade)
        else coalesce((select sum(hours_worked) from h where h.mes = s.mes and h.unit_id is null),
                      (select sum(hours_worked) from h where h.mes = s.mes))
      end as hht,
      case
        when p_setor is not null then null
        when p_unidade is not null then (select sum(workers_count) from h where h.mes = s.mes and h.unit_id = p_unidade)
        else coalesce((select sum(workers_count) from h where h.mes = s.mes and h.unit_id is null),
                      (select sum(workers_count) from h where h.mes = s.mes))
      end as trab
    from generate_series(1, 12) as s(mes)
  )
  select jsonb_agg(jsonb_build_object(
      'mes', hm.mes - 1,
      'hht', hm.hht,
      'trabalhadores', hm.trab,
      'eventos', (select count(*) from ev where ev.mes = hm.mes and ev.kind not like 'desvio%'),
      'desvios', (select count(*) from ev where ev.mes = hm.mes and ev.kind like 'desvio%'),
      'comLesao', (select count(*) from ev where ev.mes = hm.mes and ev.kind in ('acidente_com_afastamento', 'acidente_sem_afastamento')),
      'comAfastamento', (select count(*) from ev where ev.mes = hm.mes and ev.kind = 'acidente_com_afastamento'),
      'dias', (select coalesce(sum(coalesce(lost_days, 0) + coalesce(debited_days, 0)), 0) from ev where ev.mes = hm.mes)
    ) order by hm.mes),
    (select coalesce(jsonb_object_agg(kind, n), '{}') from (select kind, count(*) as n from ev group by kind) t)
  into meses, tipos
  from hm;

  select jsonb_build_object(
    'abertas', count(*) filter (where status not in ('concluida', 'cancelada')),
    'atrasadas', count(*) filter (where status not in ('concluida', 'cancelada') and due_date < hoje),
    'concluidasNoAno', count(*) filter (where status = 'concluida' and closed_at >= ini and closed_at < fim))
  into acoes from public.actions where organization_id = p_org;

  with i as (
    select i.status, extract(month from i.inspected_on)::int as mes, a.answer
    from public.inspections i left join public.inspection_answers a on a.inspection_id = i.id
    where i.organization_id = p_org and i.inspected_on >= ini and i.inspected_on < fim
      and (not filtra or i.sector_id = any(setores))
  )
  select jsonb_build_object(
    'concluidas', (select count(*) from public.inspections x where x.organization_id = p_org and x.status = 'concluida'
                     and x.inspected_on >= ini and x.inspected_on < fim and (not filtra or x.sector_id = any(setores))),
    'conformes', count(*) filter (where answer = 'conforme'),
    'naoConformidades', count(*) filter (where answer = 'nao_conforme'),
    'porMes', (select jsonb_agg(jsonb_build_array(
                 (select count(*) from i i2 where i2.mes = s.mes and i2.answer = 'conforme'),
                 (select count(*) from i i2 where i2.mes = s.mes and i2.answer = 'nao_conforme')) order by s.mes)
               from generate_series(1, 12) s(mes)))
  into insp from i;

  with d as (
    select t.id, extract(month from t.held_on)::int as mes
    from public.dds_talks t
    where t.organization_id = p_org and t.held_on >= ini and t.held_on < fim
      and (not filtra or t.sector_id = any(setores))
  )
  select jsonb_build_object(
    'realizados', (select count(*) from d),
    'presencas', (select count(*) from public.dds_attendances a join d on d.id = a.talk_id where a.confirmed_at is not null),
    'porMes', (select jsonb_agg((select count(*) from d where d.mes = s.mes) order by s.mes) from generate_series(1, 12) s(mes)))
  into dds;

  return jsonb_build_object('meses', meses, 'porTipo', tipos, 'acoes', acoes, 'inspecoes', insp, 'dds', dds);
end;
$f$;
revoke all on function public.painel_indicadores(uuid, integer, uuid, uuid) from public, anon;
grant execute on function public.painel_indicadores(uuid, integer, uuid, uuid) to authenticated;

-- Unidades e setores: o executivo também precisa dos nomes para filtrar o Painel.
create or replace function public.painel_filtros(p_org uuid)
returns jsonb language sql stable security definer set search_path = public as $f$
  select case when exists (select 1 from public.memberships m where m.organization_id = p_org and m.user_id = auth.uid()
                           and m.role::text in ('proprietario', 'admin_ehs', 'gestor', 'medico', 'consultor', 'executivo'))
  then jsonb_build_object(
    'unidades', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', name) order by name), '[]') from public.units where organization_id = p_org),
    'setores', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', name, 'unidade', unit_id) order by name), '[]') from public.sectors where organization_id = p_org))
  end;
$f$;
revoke all on function public.painel_filtros(uuid) from public, anon;
grant execute on function public.painel_filtros(uuid) to authenticated;

  $sql$;
end $migracao$;

select '0021: pronto no banco' as resultado where to_regprocedure('public.painel_indicadores(uuid,integer,uuid,uuid)') is not null;
