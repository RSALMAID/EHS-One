-- EHS One · 0033 · Site comercial
-- 1. Planos, módulos e o que cada plano inclui ficam visíveis no site público (sem login).
-- 2. Só a equipe EHS One (administrador da plataforma) edita nome, descrição e preço dos planos.
-- 3. Pedido de contratação: o visitante escolhe o plano e deixa os dados; o pedido aparece em /admin.
--
-- Pode rodar mais de uma vez: se já foi rodado neste banco, não faz nada.

do $migracao$
begin
  if to_regclass('public.sales_leads') is not null then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;
  execute $sql$

grant select on public.plans, public.modules, public.plan_modules to anon;

create policy plans_admin_update on public.plans for update
  using (public.is_platform_admin()) with check (public.is_platform_admin());
grant update (name, description, price_label, listed) on public.plans to authenticated;

create table public.sales_leads (
  id            uuid primary key default gen_random_uuid(),
  plan_code     text references public.plans(code) on delete set null,
  company       text not null check (length(trim(company)) between 2 and 200),
  cnpj          text check (cnpj is null or length(cnpj) <= 20),
  contact_name  text not null check (length(trim(contact_name)) between 2 and 120),
  email         text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 200),
  phone         text check (phone is null or length(phone) <= 40),
  employees     integer check (employees is null or employees between 1 and 1000000),
  message       text check (message is null or length(message) <= 2000),
  status        text not null default 'novo' check (status in ('novo', 'em_contato', 'fechado', 'descartado')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index sales_leads_created_idx on public.sales_leads(created_at desc);

alter table public.sales_leads enable row level security;
-- Só a equipe EHS One lê e atualiza. Ninguém grava direto: o site usa a função submit_lead.
create policy sales_leads_admin_select on public.sales_leads for select using (public.is_platform_admin());
create policy sales_leads_admin_update on public.sales_leads for update
  using (public.is_platform_admin()) with check (public.is_platform_admin());
grant select, update (status) on public.sales_leads to authenticated;
create trigger sales_leads_touch before update on public.sales_leads
  for each row execute function public.touch_updated_at();

-- Grava o pedido vindo do site. Limita repetição: 3 pedidos por e-mail por dia e 300 por dia no total.
create or replace function public.submit_lead(
  p_plan text, p_company text, p_contact text, p_email text,
  p_phone text default null, p_cnpj text default null, p_employees integer default null, p_message text default null)
returns uuid language plpgsql security definer set search_path = public as $f$
declare novo uuid; v_email text := lower(trim(coalesce(p_email, '')));
begin
  if length(trim(coalesce(p_company, ''))) < 2 then raise exception 'Informe o nome da empresa.'; end if;
  if length(trim(coalesce(p_contact, ''))) < 2 then raise exception 'Informe o seu nome.'; end if;
  if v_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Informe um e-mail válido.'; end if;
  if (select count(*) from public.sales_leads l where l.email = v_email and l.created_at > now() - interval '1 day') >= 3
     or (select count(*) from public.sales_leads l where l.created_at > now() - interval '1 day') >= 300 then
    raise exception 'Recebemos muitos pedidos agora. Tente de novo mais tarde.';
  end if;
  insert into public.sales_leads (plan_code, company, cnpj, contact_name, email, phone, employees, message)
  values (
    (select code from public.plans where code = p_plan and listed),
    left(trim(p_company), 200), nullif(left(trim(coalesce(p_cnpj, '')), 20), ''),
    left(trim(p_contact), 120), left(v_email, 200), nullif(left(trim(coalesce(p_phone, '')), 40), ''),
    case when p_employees between 1 and 1000000 then p_employees end,
    nullif(left(trim(coalesce(p_message, '')), 2000), ''))
  returning id into novo;
  return novo;
end;
$f$;
revoke all on function public.submit_lead(text, text, text, text, text, text, integer, text) from public;
grant execute on function public.submit_lead(text, text, text, text, text, text, integer, text) to anon, authenticated;

  $sql$;
end $migracao$;

select '0033: pronto no banco' as resultado where to_regclass('public.sales_leads') is not null;
