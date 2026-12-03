-- EHS One · 0029 · Carteirinha do trabalhador com QR
-- Cada trabalhador ganha um código secreto (badge_token) que vai no QR da carteirinha.
-- Quem lê o QR vê uma página de conferência: nome, empresa, cargo, se está ativo e os treinamentos
-- válidos. A situação do ASO só aparece para quem é da equipe da empresa e está logado.
-- Se a carteirinha for perdida, a equipe gera um código novo e o QR antigo deixa de valer.
--
-- Pode rodar mais de uma vez: se já foi rodado neste banco, não faz nada.

do $migracao$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'workers' and column_name = 'badge_token') then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;
  execute $sql$

alter table public.workers add column badge_token uuid not null default gen_random_uuid();
create unique index workers_badge_token_idx on public.workers(badge_token);

-- Conferência pelo QR. Pode ser chamada sem login; dados de saúde só para a equipe da empresa.
create or replace function public.badge_lookup(p_token uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $f$
declare w record; res jsonb; aso jsonb;
begin
  select wk.id, wk.organization_id, wk.full_name, wk.active, wk.is_contractor,
         o.name as empresa, j.name as cargo, s.name as setor
  into w
  from public.workers wk
  join public.organizations o on o.id = wk.organization_id
  left join public.job_roles j on j.id = wk.job_role_id
  left join public.sectors s on s.id = wk.sector_id
  where wk.badge_token = p_token;
  if w.id is null then return null; end if;

  res := jsonb_build_object(
    'nome', w.full_name, 'empresa', w.empresa, 'cargo', w.cargo, 'setor', w.setor,
    'ativo', w.active, 'contratada', w.is_contractor,
    'treinamentos', coalesce((
      select jsonb_agg(jsonb_build_object('nome', x.name, 'nr', x.norm_reference, 'realizado', x.held_on, 'vence', x.vence)
                       order by x.name)
      from (
        select distinct on (t.id) t.name, t.norm_reference, se.held_on,
               case when t.validity_months is null then null
                    else (se.held_on + make_interval(months => t.validity_months))::date end as vence
        from public.training_attendances a
        join public.training_sessions se on se.id = a.session_id
        join public.trainings t on t.id = se.training_id
        where a.worker_id = w.id and a.approved
        order by t.id, se.held_on desc
      ) x), '[]'::jsonb));

  if auth.uid() is not null and public.is_staff(w.organization_id) then
    select jsonb_build_object('resultado', a.result, 'emitido', a.issued_on, 'proximo', a.next_due)
    into aso
    from public.asos a where a.worker_id = w.id order by a.issued_on desc limit 1;
    res := res || jsonb_build_object('equipe', true, 'aso', aso);
  end if;
  return res;
end;
$f$;
revoke all on function public.badge_lookup(uuid) from public;
grant execute on function public.badge_lookup(uuid) to anon, authenticated;

  $sql$;
end $migracao$;

select '0029: pronto no banco' as resultado
where exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'workers' and column_name = 'badge_token');
