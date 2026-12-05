-- EHS One · 0056 · V1 comercial, Etapa 7: EPI
-- 1. Catálogo de CAs (base pública do CAEPI) para todas as empresas; só a equipe EHS One carrega/atualiza.
-- 2. EPI ganha categoria (NR-6), finalidade, restrições, descrição, referência e anexo.
-- 3. Entrega ganha tamanho e "usar até" e guarda a situação do CA no dia (CA vencido não bloqueia: só avisa).
-- 4. Devolução (com volta ao estoque) e substituição ligada à entrega anterior.
-- 5. Movimentos de estoque com motivo e quem fez.
-- 6. EPI ligado ao risco do PGR.
-- Não apaga nada. Pode rodar mais de uma vez. Precisa do 0055 rodado antes.
begin;
set local client_min_messages = warning;
do $guarda$
begin
  if to_regclass('public.pgr_revisions') is null then
    raise exception 'Rode antes o 0055_v1_pgr.sql.';
  end if;
end
$guarda$;

-- 1. Catálogo de CAs ---------------------------------------------------------
create table if not exists public.ca_catalog (
  ca text primary key,
  valid_until date,
  status text,
  cnpj text,
  manufacturer text,
  origin text,
  equipment text,
  description text,
  brand_mark text,
  reference text,
  color text,
  approved_for text,
  restrictions text,
  standards text,
  updated_at timestamptz not null default now()
);
create index if not exists ca_catalog_equip_idx on public.ca_catalog (lower(equipment));
alter table public.ca_catalog enable row level security;
drop policy if exists ca_catalog_select on public.ca_catalog;
create policy ca_catalog_select on public.ca_catalog for select to authenticated using (true);
revoke all on public.ca_catalog from anon, authenticated;
grant select on public.ca_catalog to authenticated;

-- Recebe um lote de CAs (até 1000) já agrupados por número; insere ou atualiza. Só equipe EHS One com MFA.
create or replace function public.importar_cas(p_linhas jsonb)
returns integer language plpgsql security definer set search_path = public as $f$
declare n integer;
begin
  if not public.is_platform_admin() or not public.mfa_ok() then
    raise exception 'Só a equipe EHS One, com verificação em duas etapas, carrega a base de CAs.';
  end if;
  if jsonb_typeof(p_linhas) <> 'array' or jsonb_array_length(p_linhas) > 1000 then
    raise exception 'Envie de 1 a 1000 CAs por vez.';
  end if;
  insert into public.ca_catalog as c (ca, valid_until, status, cnpj, manufacturer, origin, equipment, description, brand_mark,
    reference, color, approved_for, restrictions, standards, updated_at)
  select trim(x->>'ca'), nullif(x->>'validade', '')::date, upper(nullif(trim(x->>'situacao'), '')), x->>'cnpj', x->>'fabricante',
    x->>'natureza', x->>'equipamento', left(x->>'descricao', 3000), x->>'marca', x->>'referencia', x->>'cor',
    left(x->>'aprovado', 4000), left(x->>'restricao', 1000), left(x->>'norma', 1000), now()
  from jsonb_array_elements(p_linhas) x
  where coalesce(trim(x->>'ca'), '') ~ '^\d{1,7}$'
  on conflict (ca) do update set valid_until = excluded.valid_until, status = excluded.status, cnpj = excluded.cnpj,
    manufacturer = excluded.manufacturer, origin = excluded.origin, equipment = excluded.equipment,
    description = excluded.description, brand_mark = excluded.brand_mark, reference = excluded.reference,
    color = excluded.color, approved_for = excluded.approved_for, restrictions = excluded.restrictions,
    standards = excluded.standards, updated_at = now();
  get diagnostics n = row_count;
  -- EPIs das empresas acompanham a validade do CA no catálogo.
  update public.ppe_items i set ca_valid_until = c.valid_until
  from public.ca_catalog c, jsonb_array_elements(p_linhas) x
  where c.ca = trim(x->>'ca') and i.ca_number = c.ca and i.ca_valid_until is distinct from c.valid_until;
  return n;
end;
$f$;
revoke execute on function public.importar_cas(jsonb) from public, anon;
grant execute on function public.importar_cas(jsonb) to authenticated;

-- 2. Cadastro do EPI ----------------------------------------------------------
alter table public.ppe_items add column if not exists category text;
alter table public.ppe_items add column if not exists purpose text;
alter table public.ppe_items add column if not exists restrictions text;
alter table public.ppe_items add column if not exists description text;
alter table public.ppe_items add column if not exists reference text;
alter table public.ppe_items add column if not exists attachment_path text;
alter table public.ppe_items add column if not exists attachment_name text;
do $chk$
begin
  if not exists (select 1 from pg_constraint where conname = 'ppe_items_category_check') then
    alter table public.ppe_items add constraint ppe_items_category_check check (category is null or category in
      ('cabeca', 'olhos_face', 'auditiva', 'respiratoria', 'tronco', 'membros_superiores', 'membros_inferiores', 'corpo_inteiro', 'quedas', 'outros'));
  end if;
end
$chk$;

-- Situação do CA: catálogo primeiro, depois a validade digitada no EPI.
create or replace function public.ca_situacao(p_ca text, p_validade date, p_data date default current_date)
returns text language sql stable security definer set search_path = public as $f$
  select case
    when coalesce(trim(p_ca), '') = '' then 'sem_ca'
    when c.status in ('CANCELADO', 'SUSPENSO') then lower(c.status)
    when coalesce(c.valid_until, p_validade) is null then 'sem_validade'
    when coalesce(c.valid_until, p_validade) < p_data then 'vencido'
    when coalesce(c.valid_until, p_validade) < p_data + 30 then 'vence_30'
    else 'valido' end
  from (select 1) d left join public.ca_catalog c on c.ca = trim(p_ca);
$f$;
grant execute on function public.ca_situacao(text, date, date) to authenticated;

-- 3. Entrega -----------------------------------------------------------------
alter table public.ppe_deliveries add column if not exists size text;
alter table public.ppe_deliveries add column if not exists use_until date;
alter table public.ppe_deliveries add column if not exists returned_on date;
alter table public.ppe_deliveries add column if not exists return_reason text;
alter table public.ppe_deliveries add column if not exists returned_to_stock boolean not null default false;
alter table public.ppe_deliveries add column if not exists ca_status text;
alter table public.ppe_deliveries add column if not exists replaces_id uuid references public.ppe_deliveries(id) on delete set null;
do $chk$
begin
  if not exists (select 1 from pg_constraint where conname = 'ppe_deliveries_return_reason_check') then
    alter table public.ppe_deliveries add constraint ppe_deliveries_return_reason_check check (return_reason is null or return_reason in
      ('desgaste', 'dano', 'perda', 'desligamento', 'troca_tamanho', 'outro'));
  end if;
end
$chk$;

create or replace function public.ppe_delivery_rules()
returns trigger language plpgsql security definer set search_path = public as $f$
declare i record;
begin
  select ca_number, ca_valid_until, replacement_days, name into i from public.ppe_items where id = new.ppe_item_id;
  -- Não bloqueia: guarda como o CA estava no dia da entrega (a tela avisa).
  new.ca_status := public.ca_situacao(coalesce(new.ca_number, i.ca_number), i.ca_valid_until, coalesce(new.delivered_on, current_date));
  if new.use_until is null and i.replacement_days is not null then
    new.use_until := coalesce(new.delivered_on, current_date) + i.replacement_days;
  end if;
  if new.replaces_id is not null and not exists (select 1 from public.ppe_deliveries d where d.id = new.replaces_id
       and d.organization_id = new.organization_id and d.worker_id = new.worker_id) then
    raise exception 'A entrega substituída precisa ser do mesmo trabalhador.';
  end if;
  return new;
end;
$f$;

-- 5. Movimentos de estoque ------------------------------------------------------
create table if not exists public.ppe_stock_moves (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  ppe_item_id uuid not null references public.ppe_items(id) on delete cascade,
  kind text not null check (kind in ('entrada', 'ajuste', 'entrega', 'devolucao', 'estorno')),
  quantity integer not null,
  balance integer not null,
  reason text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists ppe_stock_moves_item_idx on public.ppe_stock_moves (ppe_item_id, created_at desc);
alter table public.ppe_stock_moves enable row level security;
drop policy if exists ppe_stock_moves_select on public.ppe_stock_moves;
create policy ppe_stock_moves_select on public.ppe_stock_moves for select using (public.is_staff(organization_id));
drop policy if exists ppe_stock_moves_estado_empresa on public.ppe_stock_moves;
create policy ppe_stock_moves_estado_empresa on public.ppe_stock_moves as restrictive for select to authenticated
  using (organization_id in (select public.orgs_com_modulo('epi')) or (select public.is_platform_admin()));
revoke all on public.ppe_stock_moves from anon, authenticated;
grant select on public.ppe_stock_moves to authenticated;

-- Toda mudança de saldo vira movimento. Tipo e motivo vêm de ehs.estoque_tipo/ehs.estoque_motivo.
create or replace function public.ppe_stock_log()
returns trigger language plpgsql security definer set search_path = public as $f$
declare delta integer := new.stock - case when tg_op = 'INSERT' then 0 else old.stock end;
begin
  if delta <> 0 then
    insert into public.ppe_stock_moves (organization_id, ppe_item_id, kind, quantity, balance, reason)
    values (new.organization_id, new.id,
      case when tg_op = 'INSERT' then 'entrada'
           else coalesce(nullif(current_setting('ehs.estoque_tipo', true), ''), case when delta > 0 then 'entrada' else 'ajuste' end) end,
      delta, new.stock, nullif(current_setting('ehs.estoque_motivo', true), ''));
  end if;
  perform set_config('ehs.estoque_tipo', '', true);
  perform set_config('ehs.estoque_motivo', '', true);
  return null;
end;
$f$;

create or replace function public.movimentar_estoque(p_item uuid, p_qtd integer, p_motivo text)
returns integer language plpgsql security definer set search_path = public as $f$
declare i record;
begin
  select * into i from public.ppe_items where id = p_item for update;
  if not found or not public.has_role(i.organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[]) then
    raise exception 'Sem permissão para movimentar o estoque deste EPI.';
  end if;
  if coalesce(p_qtd, 0) = 0 then raise exception 'Informe a quantidade.'; end if;
  if p_qtd < 0 and coalesce(trim(p_motivo), '') = '' then raise exception 'Escreva o motivo da baixa.'; end if;
  if i.stock + p_qtd < 0 then raise exception 'O estoque ficaria negativo (há %).', i.stock; end if;
  perform set_config('ehs.estoque_tipo', case when p_qtd > 0 then 'entrada' else 'ajuste' end, true);
  perform set_config('ehs.estoque_motivo', nullif(trim(p_motivo), ''), true);
  update public.ppe_items set stock = stock + p_qtd where id = p_item;
  return i.stock + p_qtd;
end;
$f$;

-- 4. Devolução ------------------------------------------------------------------
create or replace function public.devolver_epi(p_entrega uuid, p_data date, p_motivo text, p_estoque boolean)
returns void language plpgsql security definer set search_path = public as $f$
declare d record;
begin
  select * into d from public.ppe_deliveries where id = p_entrega for update;
  if not found or not public.has_role(d.organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[]) then
    raise exception 'Sem permissão para registrar a devolução.';
  end if;
  if d.returned_on is not null then raise exception 'Esta entrega já foi devolvida.'; end if;
  if p_motivo is null or p_motivo not in ('desgaste', 'dano', 'perda', 'desligamento', 'troca_tamanho', 'outro') then
    raise exception 'Escolha o motivo da devolução.';
  end if;
  if coalesce(p_data, current_date) < d.delivered_on then raise exception 'A devolução não pode ser antes da entrega.'; end if;
  update public.ppe_deliveries set returned_on = coalesce(p_data, current_date), return_reason = p_motivo,
    returned_to_stock = coalesce(p_estoque, false) and p_motivo not in ('perda', 'dano') where id = p_entrega;
  if coalesce(p_estoque, false) and p_motivo not in ('perda', 'dano') then
    perform set_config('ehs.estoque_tipo', 'devolucao', true);
    perform set_config('ehs.estoque_motivo', 'Devolução de entrega', true);
    update public.ppe_items set stock = stock + d.quantity where id = d.ppe_item_id;
  end if;
end;
$f$;

revoke execute on function public.movimentar_estoque(uuid, integer, text), public.devolver_epi(uuid, date, text, boolean) from public, anon;
grant execute on function public.movimentar_estoque(uuid, integer, text), public.devolver_epi(uuid, date, text, boolean) to authenticated;

-- Estorno de entrega excluída também vira movimento.
create or replace function public.ppe_stock_move()
returns trigger language plpgsql as $f$
declare saldo integer; nome text;
begin
  if tg_op = 'INSERT' then
    select stock, name into saldo, nome from public.ppe_items where id = new.ppe_item_id for update;
    if saldo < new.quantity then
      raise exception 'Estoque insuficiente de "%": há % e a entrega pede %.', nome, saldo, new.quantity;
    end if;
    perform set_config('ehs.estoque_tipo', 'entrega', true);
    update public.ppe_items set stock = stock - new.quantity where id = new.ppe_item_id;
    if new.ca_number is null then
      select ca_number into new.ca_number from public.ppe_items where id = new.ppe_item_id;
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    if not old.returned_to_stock then
      perform set_config('ehs.estoque_tipo', 'estorno', true);
      perform set_config('ehs.estoque_motivo', 'Entrega excluída', true);
      update public.ppe_items set stock = stock + old.quantity where id = old.ppe_item_id;
    end if;
    return old;
  end if;
  return null;
end;
$f$;

-- 6. EPI x risco do PGR ----------------------------------------------------------
create table if not exists public.ppe_risks (
  risk_id uuid not null references public.risks(id) on delete cascade,
  ppe_item_id uuid not null references public.ppe_items(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  primary key (risk_id, ppe_item_id)
);
create index if not exists ppe_risks_item_idx on public.ppe_risks (ppe_item_id);

create or replace function public.ppe_risk_same_org()
returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if not exists (select 1 from public.risks where id = new.risk_id and organization_id = new.organization_id)
     or not exists (select 1 from public.ppe_items where id = new.ppe_item_id and organization_id = new.organization_id) then
    raise exception 'Risco e EPI precisam ser da mesma empresa.';
  end if;
  return new;
end;
$f$;

alter table public.ppe_risks enable row level security;
drop policy if exists ppe_risks_select on public.ppe_risks;
create policy ppe_risks_select on public.ppe_risks for select using (public.is_member(organization_id));
drop policy if exists ppe_risks_write on public.ppe_risks;
create policy ppe_risks_write on public.ppe_risks
  using (public.has_role(organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[]))
  with check (public.has_role(organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[]));
drop policy if exists ppe_risks_estado_empresa on public.ppe_risks;
create policy ppe_risks_estado_empresa on public.ppe_risks as restrictive for select to authenticated
  using (organization_id in (select public.orgs_com_modulo('epi')) or (select public.is_platform_admin()));
revoke all on public.ppe_risks from anon;
grant select, insert, delete on public.ppe_risks to authenticated;

do $gat$
declare g record;
begin
  for g in select * from (values
    ('ppe_deliveries', 'ppe_deliveries_rules', 'before insert', 'ppe_delivery_rules()'),
    ('ppe_items', 'ppe_items_stock_log', 'after insert or update of stock', 'ppe_stock_log()'),
    ('ppe_risks', 'ppe_risks_same_org', 'before insert or update', 'ppe_risk_same_org()'),
    ('ppe_risks', 'ppe_risks_audit', 'after insert or update or delete', 'audit_row(''risk_id,ppe_item_id'')'),
    ('ppe_risks', 'ppe_risks_estado_empresa', 'before insert or update or delete', 'guard_org_write(''epi'')')
  ) as x(tabela, nome, quando, funcao) loop
    execute format('drop trigger if exists %I on public.%I', g.nome, g.tabela);
    execute format('create trigger %I %s on public.%I for each row execute function public.%s', g.nome, g.quando, g.tabela, g.funcao);
  end loop;
end
$gat$;

commit;
