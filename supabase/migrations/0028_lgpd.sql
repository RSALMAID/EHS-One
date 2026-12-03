-- EHS One · 0028 · LGPD: registro de acesso a dados de saúde e termo de ciência e consentimento
-- 1) Cada vez que alguém da equipe abre o prontuário ou o PPP de um trabalhador, fica registrado
--    quem, quando e o quê. O registro não pode ser alterado nem apagado (só some com a empresa).
--    Veem o registro: proprietário, admin EHS, médico e o próprio trabalhador (dos dados dele).
-- 2) Termo de ciência e consentimento aceito pelo trabalhador no Meu EHS, com versão, hash do texto,
--    data, IP e aparelho. Pode ser revogado; a revogação fica registrada.
--
-- Pode rodar mais de uma vez: se já foi rodado neste banco, não faz nada.

do $migracao$
begin
  if to_regclass('public.health_access_log') is not null then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;
  execute $sql$

create table public.health_access_log (
  id               bigint generated always as identity primary key,
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  worker_id        uuid not null references public.workers(id) on delete cascade,
  user_id          uuid references auth.users(id) on delete set null,
  viewer           text not null,          -- nome ou e-mail de quem acessou, guardado no momento
  viewer_role      text,
  area             text not null check (area in ('prontuario', 'ppp')),
  accessed_at      timestamptz not null default now()
);
create index health_access_log_org_idx on public.health_access_log(organization_id, accessed_at desc);
create index health_access_log_worker_idx on public.health_access_log(worker_id, accessed_at desc);

alter table public.health_access_log enable row level security;
grant select on public.health_access_log to authenticated;
create policy health_access_log_select on public.health_access_log for select
  using (public.has_role(organization_id, array['proprietario','admin_ehs','medico']::public.member_role[])
         or public.owns_worker(worker_id));

-- Registra o acesso. Quem não é da equipe (ou é o próprio trabalhador) não gera registro.
-- Repetições do mesmo usuário, trabalhador e tela em 10 minutos contam uma vez só.
create or replace function public.log_health_access(p_worker uuid, p_area text)
returns void language plpgsql security definer set search_path = public as $f$
declare org uuid; papel text; nome text;
begin
  if auth.uid() is null or p_area not in ('prontuario', 'ppp') then return; end if;
  select organization_id into org from public.workers where id = p_worker;
  if org is null or public.owns_worker(p_worker) or not public.is_staff(org) then return; end if;
  if exists (select 1 from public.health_access_log l
             where l.worker_id = p_worker and l.user_id = auth.uid() and l.area = p_area
               and l.accessed_at > now() - interval '10 minutes') then
    return;
  end if;
  select m.role::text into papel from public.memberships m where m.organization_id = org and m.user_id = auth.uid();
  select coalesce(
    (select w.full_name from public.workers w where w.organization_id = org and w.user_id = auth.uid() limit 1),
    (select u.email from auth.users u where u.id = auth.uid()),
    'usuário')
  into nome;
  insert into public.health_access_log (organization_id, worker_id, user_id, viewer, viewer_role, area)
  values (org, p_worker, auth.uid(), nome, papel, p_area);
end;
$f$;
revoke all on function public.log_health_access(uuid, text) from public, anon;
grant execute on function public.log_health_access(uuid, text) to authenticated;

create table public.privacy_consents (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  worker_id        uuid not null references public.workers(id) on delete cascade,
  term_version     text not null,
  term_hash        text not null,          -- SHA-256 do texto aceito
  accepted_at      timestamptz not null default now(),
  ip               text,
  device           text,
  user_id          uuid references auth.users(id) on delete set null default auth.uid(),
  revoked_at       timestamptz
);
create unique index privacy_consents_ativo_idx on public.privacy_consents(worker_id, term_version) where revoked_at is null;
create index privacy_consents_org_idx on public.privacy_consents(organization_id, worker_id);

alter table public.privacy_consents enable row level security;
grant select on public.privacy_consents to authenticated;
create policy privacy_consents_select on public.privacy_consents for select
  using (public.is_staff(organization_id) or public.owns_worker(worker_id));

create trigger privacy_consents_audit after insert or update on public.privacy_consents
  for each row execute function public.audit_row();

-- O próprio trabalhador aceita o termo. Devolve o id do aceite.
create or replace function public.accept_privacy_term(p_worker uuid, p_version text, p_text text,
  p_ip text default null, p_device text default null)
returns uuid language plpgsql security definer set search_path = public as $f$
declare org uuid; novo uuid;
begin
  if not public.owns_worker(p_worker) then raise exception 'Só o próprio trabalhador aceita o termo.'; end if;
  if coalesce(trim(p_version), '') = '' or coalesce(trim(p_text), '') = '' then raise exception 'Termo inválido.'; end if;
  select organization_id into org from public.workers where id = p_worker;
  select id into novo from public.privacy_consents
  where worker_id = p_worker and term_version = p_version and revoked_at is null;
  if novo is not null then return novo; end if;
  insert into public.privacy_consents (organization_id, worker_id, term_version, term_hash, ip, device)
  values (org, p_worker, left(p_version, 40), encode(sha256(convert_to(p_text, 'UTF8')), 'hex'), left(p_ip, 100), left(p_device, 300))
  returning id into novo;
  return novo;
end;
$f$;

-- O próprio trabalhador revoga. O aceite continua guardado, com a data da revogação.
create or replace function public.revoke_privacy_term(p_worker uuid)
returns void language plpgsql security definer set search_path = public as $f$
begin
  if not public.owns_worker(p_worker) then raise exception 'Só o próprio trabalhador revoga o termo.'; end if;
  update public.privacy_consents set revoked_at = now() where worker_id = p_worker and revoked_at is null;
end;
$f$;
revoke all on function public.accept_privacy_term(uuid, text, text, text, text) from public, anon;
revoke all on function public.revoke_privacy_term(uuid) from public, anon;
grant execute on function public.accept_privacy_term(uuid, text, text, text, text) to authenticated;
grant execute on function public.revoke_privacy_term(uuid) to authenticated;

  $sql$;
end $migracao$;

select '0028: pronto no banco' as resultado where to_regclass('public.health_access_log') is not null;
