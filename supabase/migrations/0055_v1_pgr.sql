-- EHS One · 0055 · V1 comercial, Etapa 6: PGR
-- 1. Matriz de risco por empresa: 3x3, 4x4 ou 5x5, nomes de severidade/probabilidade e faixas de nível editáveis.
--    Trocar o tamanho marca os riscos avaliados na matriz antiga como "Reavaliar" (matrix_size diferente).
-- 2. Risco ganha situação (ativo, em revisão, controlado, eliminado) e controles adicionais.
-- 3. Revisões do inventário (Rev. 01, 02…): cópia fixa publicada por Proprietário ou Profissional EHS.
-- Não apaga nada. Pode rodar mais de uma vez. Precisa do 0054 rodado antes.
begin;
set local client_min_messages = warning;
do $guarda$
begin
  if to_regclass('public.access_log') is null then
    raise exception 'Rode antes o 0054_v1_historico_lgpd.sql.';
  end if;
end
$guarda$;

create table if not exists public.risk_matrices (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  size smallint not null default 5 check (size in (3, 4, 5)),
  severity_labels text[] not null,
  probability_labels text[] not null,
  bands jsonb not null,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);

create or replace function public.matriz_padrao(p_size smallint)
returns jsonb language sql immutable as $f$
  select case p_size
    when 3 then jsonb_build_object('size', 3,
      'severity_labels', jsonb_build_array('Leve', 'Moderada', 'Grave'),
      'probability_labels', jsonb_build_array('Improvável', 'Possível', 'Provável'),
      'bands', '[{"nome":"Baixo","min":1},{"nome":"Moderado","min":3},{"nome":"Alto","min":6}]'::jsonb)
    when 4 then jsonb_build_object('size', 4,
      'severity_labels', jsonb_build_array('Leve', 'Moderada', 'Grave', 'Gravíssima'),
      'probability_labels', jsonb_build_array('Rara', 'Improvável', 'Possível', 'Provável'),
      'bands', '[{"nome":"Baixo","min":1},{"nome":"Moderado","min":4},{"nome":"Alto","min":8},{"nome":"Crítico","min":12}]'::jsonb)
    else jsonb_build_object('size', 5,
      'severity_labels', jsonb_build_array('Leve', 'Baixa', 'Moderada', 'Grave', 'Gravíssima'),
      'probability_labels', jsonb_build_array('Rara', 'Improvável', 'Possível', 'Provável', 'Quase certa'),
      'bands', '[{"nome":"Baixo","min":1},{"nome":"Moderado","min":5},{"nome":"Alto","min":10},{"nome":"Crítico","min":17}]'::jsonb)
  end;
$f$;

-- Tamanho atual da matriz da empresa (5 quando ainda não configurada).
create or replace function public.matriz_tamanho(p_org uuid)
returns smallint language sql stable security definer set search_path = public as $f$
  select coalesce((select size from public.risk_matrices where organization_id = p_org), 5::smallint);
$f$;

create or replace function public.risk_matrix_check()
returns trigger language plpgsql as $f$
declare
  b jsonb;
  anterior int := 0;
  qtd int;
begin
  if coalesce(array_length(new.severity_labels, 1), 0) <> new.size
     or coalesce(array_length(new.probability_labels, 1), 0) <> new.size then
    raise exception 'Informe % nomes de severidade e % de probabilidade.', new.size, new.size;
  end if;
  if exists (select 1 from unnest(new.severity_labels || new.probability_labels) x where coalesce(trim(x), '') = '') then
    raise exception 'Os nomes da matriz não podem ficar em branco.';
  end if;
  if jsonb_typeof(new.bands) <> 'array' then raise exception 'Faixas inválidas.'; end if;
  qtd := jsonb_array_length(new.bands);
  if qtd < 2 or qtd > 4 then raise exception 'A matriz precisa de 2 a 4 faixas de nível.'; end if;
  for b in select value from jsonb_array_elements(new.bands) loop
    if coalesce(trim(b->>'nome'), '') = '' or (b->>'min') !~ '^\d+$' then
      raise exception 'Cada faixa precisa de nome e de nível inicial.';
    end if;
    if anterior = 0 and (b->>'min')::int <> 1 then raise exception 'A primeira faixa começa no nível 1.'; end if;
    if anterior > 0 and (b->>'min')::int <= anterior then raise exception 'As faixas precisam estar em ordem crescente.'; end if;
    if (b->>'min')::int > new.size * new.size then
      raise exception 'Na matriz %x% o nível vai até %.', new.size, new.size, new.size * new.size;
    end if;
    anterior := (b->>'min')::int;
  end loop;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$f$;

alter table public.risks add column if not exists matrix_size smallint not null default 5;
alter table public.risks add column if not exists status text not null default 'ativo';
alter table public.risks add column if not exists additional_controls text;
do $chk$
begin
  if not exists (select 1 from pg_constraint where conname = 'risks_status_check') then
    alter table public.risks add constraint risks_status_check check (status in ('ativo', 'em_revisao', 'controlado', 'eliminado'));
  end if;
end
$chk$;

-- Ao (re)avaliar um risco, os valores precisam caber na matriz atual da empresa.
create or replace function public.risk_matrix_size_check()
returns trigger language plpgsql security definer set search_path = public as $f$
declare tam smallint := public.matriz_tamanho(new.organization_id);
begin
  if tg_op = 'INSERT' or new.severity is distinct from old.severity or new.probability is distinct from old.probability
     or new.residual_severity is distinct from old.residual_severity
     or new.residual_probability is distinct from old.residual_probability
     or new.matrix_size is distinct from old.matrix_size then
    if new.severity > tam or new.probability > tam or coalesce(new.residual_severity, 1) > tam
       or coalesce(new.residual_probability, 1) > tam then
      raise exception 'Na matriz %x% da empresa, use severidade e probabilidade de 1 a %.', tam, tam, tam;
    end if;
    new.matrix_size := tam;
  end if;
  return new;
end;
$f$;

create table if not exists public.pgr_revisions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  number integer not null,
  reason text not null check (length(trim(reason)) > 0),
  risk_count integer not null default 0,
  snapshot jsonb not null,
  published_by uuid default auth.uid(),
  published_at timestamptz not null default now(),
  unique (organization_id, number)
);

create or replace function public.pgr_revision_lock()
returns trigger language plpgsql as $f$
begin
  if coalesce(current_setting('ehs.pgr_publicar', true), '') <> '1' then
    raise exception 'Revisão do inventário publicada não pode ser alterada nem apagada.';
  end if;
  return coalesce(new, old);
end;
$f$;

create or replace function public.publicar_revisao_pgr(p_org uuid, p_motivo text)
returns integer language plpgsql security definer set search_path = public as $f$
declare
  num integer;
  dados jsonb;
begin
  if coalesce(public.meu_perfil(p_org), '') not in ('proprietario', 'admin_ehs') then
    raise exception 'Só o Proprietário ou o Profissional EHS publica revisão do inventário.';
  end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'Escreva o motivo da revisão.'; end if;
  perform pg_advisory_xact_lock(hashtext('pgr_rev:' || p_org::text));
  select coalesce(max(number), 0) + 1 into num from public.pgr_revisions where organization_id = p_org;
  select jsonb_build_object(
    'matriz', coalesce((select jsonb_build_object('size', m.size, 'severity_labels', to_jsonb(m.severity_labels),
                 'probability_labels', to_jsonb(m.probability_labels), 'bands', m.bands)
               from public.risk_matrices m where m.organization_id = p_org), public.matriz_padrao(5::smallint)),
    'riscos', coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'unidade', u.name, 'setor', s.name, 'processo', p.name, 'atividade', a.name,
      'tipo', r.risk_type, 'perigo', r.hazard, 'fonte', r.source, 'dano', r.possible_harm,
      'expostos', r.exposed_count,
      'funcoes', (select coalesce(jsonb_agg(j.name order by j.name), '[]') from public.risk_job_roles rj
                  join public.job_roles j on j.id = rj.job_role_id where rj.risk_id = r.id),
      'severidade', r.severity, 'probabilidade', r.probability, 'nivel', r.level, 'matriz', r.matrix_size,
      'controles_existentes', r.existing_controls, 'controles_adicionais', r.additional_controls,
      'severidade_residual', r.residual_severity, 'probabilidade_residual', r.residual_probability,
      'situacao', r.status, 'validado_em', r.validated_at,
      'acoes', (select coalesce(jsonb_agg(jsonb_build_object('numero', x.number, 'acao', x.action, 'situacao', x.status,
                  'prazo', x.due_date) order by x.number), '[]')
                from public.actions x where x.organization_id = p_org and x.origin = 'pgr' and x.origin_ref = r.id)
    ) order by u.name, s.name, p.name, a.name, r.level desc), '[]'))
  into dados
  from public.risks r
  join public.activities a on a.id = r.activity_id
  join public.processes p on p.id = a.process_id
  join public.sectors s on s.id = p.sector_id
  join public.units u on u.id = s.unit_id
  where r.organization_id = p_org;
  perform set_config('ehs.pgr_publicar', '1', true);
  insert into public.pgr_revisions (organization_id, number, reason, risk_count, snapshot)
  values (p_org, num, trim(p_motivo), jsonb_array_length(dados->'riscos'), dados);
  perform set_config('ehs.pgr_publicar', '', true);
  return num;
end;
$f$;

do $gat$
declare g record;
begin
  for g in select * from (values
    ('risk_matrices', 'risk_matrices_check', 'before insert or update', 'risk_matrix_check()'),
    ('risk_matrices', 'risk_matrices_audit', 'after insert or update or delete', 'audit_row(''organization_id'')'),
    ('risk_matrices', 'risk_matrices_estado_empresa', 'before insert or update or delete', 'guard_org_write(''pgr'')'),
    ('risks', 'risks_matriz', 'before insert or update', 'risk_matrix_size_check()'),
    ('pgr_revisions', 'pgr_revisions_lock', 'before insert or update or delete', 'pgr_revision_lock()'),
    ('pgr_revisions', 'pgr_revisions_audit', 'after insert', 'audit_row()'),
    ('pgr_revisions', 'pgr_revisions_estado_empresa', 'before insert or update or delete', 'guard_org_write(''pgr'')')
  ) as x(tabela, nome, quando, funcao) loop
    execute format('drop trigger if exists %I on public.%I', g.nome, g.tabela);
    execute format('create trigger %I %s on public.%I for each row execute function public.%s', g.nome, g.quando, g.tabela, g.funcao);
  end loop;
end
$gat$;

alter table public.risk_matrices enable row level security;
alter table public.pgr_revisions enable row level security;
drop policy if exists risk_matrices_select on public.risk_matrices;
create policy risk_matrices_select on public.risk_matrices for select using (public.is_member(organization_id));
drop policy if exists risk_matrices_write on public.risk_matrices;
create policy risk_matrices_write on public.risk_matrices
  using (public.has_role(organization_id, array['proprietario', 'admin_ehs']::public.member_role[]))
  with check (public.has_role(organization_id, array['proprietario', 'admin_ehs']::public.member_role[]));
drop policy if exists pgr_revisions_select on public.pgr_revisions;
create policy pgr_revisions_select on public.pgr_revisions for select using (public.is_staff(organization_id));
do $leitura$
declare t text;
begin
  foreach t in array array['risk_matrices', 'pgr_revisions'] loop
    execute format('drop policy if exists %I on public.%I', t || '_estado_empresa', t);
    execute format('create policy %I on public.%I as restrictive for select to authenticated
      using (organization_id in (select public.orgs_com_modulo(%L)) or (select public.is_platform_admin()))',
      t || '_estado_empresa', t, 'pgr');
  end loop;
end
$leitura$;

revoke all on public.risk_matrices, public.pgr_revisions from anon, authenticated;
grant select, insert, update on public.risk_matrices to authenticated;
grant select on public.pgr_revisions to authenticated;
revoke execute on function public.publicar_revisao_pgr(uuid, text), public.matriz_tamanho(uuid) from public, anon;
grant execute on function public.publicar_revisao_pgr(uuid, text), public.matriz_tamanho(uuid) to authenticated;
grant execute on function public.matriz_padrao(smallint) to authenticated;

commit;
