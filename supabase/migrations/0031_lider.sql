-- EHS One · 0031 · Perfil líder (encarregado de equipe)
-- Cada trabalhador pode ter um líder, que também é um trabalhador da empresa.
-- No Meu EHS, o líder vê a equipe dele: treinamentos exigidos, situação do ASO (sem detalhe médico)
-- e entregas de EPI ainda não confirmadas. Só a equipe de gestão escolhe o líder.
--
-- Pode rodar mais de uma vez: se já foi rodado neste banco, não faz nada.

do $migracao$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'workers' and column_name = 'leader_id') then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;
  execute $sql$

alter table public.workers
  add column leader_id uuid references public.workers(id) on delete set null,
  add constraint workers_leader_not_self check (leader_id is null or leader_id <> id);
create index workers_leader_idx on public.workers(leader_id) where leader_id is not null;

-- O líder é da mesma empresa e só a equipe de gestão define ou troca o líder.
create or replace function public.worker_leader_check()
returns trigger language plpgsql security definer set search_path = public as $f$
declare org uuid;
begin
  if new.leader_id is not distinct from (case when tg_op = 'UPDATE' then old.leader_id else null end) then
    return new;
  end if;
  if auth.uid() is not null and not coalesce(public.is_staff(new.organization_id), false) then
    raise exception 'Só a equipe de segurança define o líder.';
  end if;
  if new.leader_id is not null then
    select organization_id into org from public.workers where id = new.leader_id;
    if org is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
  end if;
  return new;
end;
$f$;
create trigger workers_leader_check before insert or update of leader_id on public.workers
  for each row execute function public.worker_leader_check();
revoke all on function public.worker_leader_check() from public, anon;

-- Equipe do líder logado. Mostra só o que o encarregado precisa para escalar o pessoal:
-- treinamentos do cargo, situação do ASO (sem resultado clínico nem restrição) e EPI a confirmar.
create or replace function public.my_team()
returns table (worker_id uuid, full_name text, job_role text, sector text,
               aso text, aso_due date, trainings jsonb, ppe_last date, ppe_unconfirmed integer)
language plpgsql stable security definer set search_path = public as $f$
declare hoje date := current_date;
begin
  if auth.uid() is null then return; end if;
  return query
  select w.id, w.full_name, j.name, s.name,
    case
      when a.id is null then 'sem'
      when a.result <> 'apto' then 'falar_seguranca'
      when a.next_due is not null and a.next_due < hoje then 'vencido'
      when a.next_due is not null and a.next_due <= hoje + 30 then 'a_vencer'
      else 'em_dia'
    end,
    a.next_due,
    coalesce((
      select jsonb_agg(jsonb_build_object('nome', x.name, 'situacao', x.situacao, 'vence', x.vence) order by x.name)
      from (
        select tr.name, v.vence,
          case
            when v.feito is null then 'falta'
            when v.vence is null then 'ok'
            when v.vence < hoje then 'vencido'
            when v.vence <= hoje + 30 then 'a_vencer'
            else 'ok'
          end as situacao
        from public.training_job_roles tj
        join public.trainings tr on tr.id = tj.training_id and tr.active
        cross join lateral (
          select f.feito, (f.feito + make_interval(months => tr.validity_months))::date as vence
          from (select max(se.held_on) as feito
                  from public.training_attendances at
                  join public.training_sessions se on se.id = at.session_id
                 where at.worker_id = w.id and at.approved and se.training_id = tr.id) f
        ) v
        where tj.job_role_id = w.job_role_id
      ) x
    ), '[]'::jsonb),
    (select max(d.delivered_on) from public.ppe_deliveries d where d.worker_id = w.id),
    (select count(*)::integer from public.ppe_deliveries d where d.worker_id = w.id and d.confirmed_at is null and d.signature_name is null)
  from public.workers w
  join public.workers l on l.id = w.leader_id and l.user_id = auth.uid() and l.active
  left join public.job_roles j on j.id = w.job_role_id
  left join public.sectors s on s.id = w.sector_id
  left join lateral (
    select x.id, x.result::text as result, x.next_due from public.asos x
    where x.worker_id = w.id order by x.issued_on desc limit 1
  ) a on true
  where w.active and w.organization_id = l.organization_id
  order by w.full_name;
end;
$f$;
revoke all on function public.my_team() from public, anon;
grant execute on function public.my_team() to authenticated;

  $sql$;
end $migracao$;

select '0031: pronto no banco' as resultado
where exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'workers' and column_name = 'leader_id');
