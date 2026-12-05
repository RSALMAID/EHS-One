-- EHS One · 0052 · V1 comercial: perfil Auditor e verificação em duas etapas (MFA) conferida no banco
--
-- O que faz:
--   1. Perfil novo "auditor": vê a Gestão da empresa (como a equipe) e o histórico de alterações,
--      mas o banco recusa qualquer gravação dele, inclusive fotos e convites.
--   2. MFA obrigatória para administradores (decisão do Raul em 05/12):
--      proprietário e Profissional EHS (admin_ehs) só gravam com a sessão confirmada pelo código
--      do app autenticador (aal2). A equipe EHS One também, nas funções de administração.
--      Trabalhador, gestor e os demais perfis não mudam.
--   3. Convites e equipe (memberships) passam pela mesma conferência de situação da empresa do 0051.
--
-- Não apaga nada. Pode rodar mais de uma vez. Precisa do 0051 rodado antes.

begin;

do $guarda$
begin
  if to_regprocedure('public.admin_set_status(uuid, text, date, text)') is null then
    raise exception 'Rode antes o 0051_v1_estado_da_empresa.sql.';
  end if;
end
$guarda$;

-- O valor novo só pode ser usado depois do commit; por isso abaixo ele é comparado como texto.
alter type public.member_role add value if not exists 'auditor';

-- ---------------------------------------------------------------------------
-- Funções de apoio
-- ---------------------------------------------------------------------------
-- Sessão confirmada com o código do app autenticador.
create or replace function public.mfa_ok()
returns boolean language sql stable set search_path = public as $f$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2';
$f$;

-- Perfil do usuário logado na empresa (texto), ou null se não for membro.
create or replace function public.meu_perfil(org uuid)
returns text language sql stable security definer set search_path = public as $f$
  select m.role::text from public.memberships m where m.organization_id = org and m.user_id = auth.uid();
$f$;

revoke all on function public.mfa_ok(), public.meu_perfil(uuid) from public, anon;
grant execute on function public.mfa_ok(), public.meu_perfil(uuid) to authenticated;

-- A equipe da empresa passa a incluir o Auditor na leitura (as gravações dele são recusadas abaixo).
create or replace function public.is_staff(org uuid)
returns boolean language sql stable security definer set search_path = public as $f$
  select public.has_role(org, array['proprietario','admin_ehs','gestor','medico','consultor']::public.member_role[])
      or public.meu_perfil(org) = 'auditor';
$f$;

-- Empresas em que o usuário pode gravar: sem o Auditor e, para administradores, só com MFA.
create or replace function public.orgs_gravacao()
returns setof uuid language sql stable security definer set search_path = public as $f$
  select m.organization_id from public.memberships m
  join public.organizations o on o.id = m.organization_id
  where m.user_id = auth.uid()
    and m.role::text <> 'auditor'
    and (m.role::text not in ('proprietario', 'admin_ehs') or public.mfa_ok())
    and (o.status = 'ativo' or (o.status in ('trial', 'piloto') and o.trial_ends_at >= now()));
$f$;

-- ---------------------------------------------------------------------------
-- Gatilho de gravação (0051) com Auditor e MFA
-- ---------------------------------------------------------------------------
create or replace function public.guard_org_write()
returns trigger language plpgsql security definer set search_path = public as $f$
declare
  linha jsonb := to_jsonb(coalesce(new, old));
  org uuid := (linha ->> 'organization_id')::uuid;
  modulo text := nullif(tg_argv[0], '');
  situacao text;
  perfil text;
begin
  -- Banco (migrações, SQL Editor), modelos globais (sem empresa) e o aceite de convite passam.
  if auth.uid() is null or org is null or coalesce(current_setting('ehs.aceite_convite', true), '') = '1' then
    return coalesce(new, old);
  end if;
  if public.is_platform_admin() then
    if not public.mfa_ok() then
      raise exception 'Equipe EHS One: confirme a verificação em duas etapas para gravar.';
    end if;
    return coalesce(new, old);
  end if;
  -- Quem não é da empresa é recusado pelas regras de acesso (RLS), sem saber nada da situação dela.
  perfil := public.meu_perfil(org);
  if perfil is null then
    return coalesce(new, old);
  end if;
  if perfil = 'auditor' then
    raise exception 'Perfil Auditor: só consulta, não grava.';
  end if;
  if perfil in ('proprietario', 'admin_ehs') and not public.mfa_ok() then
    raise exception 'Para gravar como administrador, entre com a verificação em duas etapas (código do app autenticador).';
  end if;
  situacao := public.org_situacao(org);
  if situacao is distinct from 'trial' and situacao is distinct from 'piloto' and situacao is distinct from 'ativo' then
    raise exception '%', case situacao
      when 'suspenso' then 'Empresa suspensa: não é possível gravar. Fale com a equipe EHS One para reativar.'
      when 'cancelado' then 'Empresa cancelada: não é possível gravar. Fale com a equipe EHS One.'
      else 'O prazo de uso terminou: não é possível gravar. Veja em Plano como continuar.' end;
  end if;
  if modulo is not null and not public.has_module(org, modulo) then
    raise exception 'O módulo "%" não está liberado para esta empresa.',
      coalesce((select name from public.modules where code = modulo), modulo);
  end if;
  return coalesce(new, old);
end;
$f$;

-- Convites e equipe também passam pelo gatilho (quem aceita um convite ainda não é membro e passa).
do $gatilhos$
declare
  t text;
begin
  foreach t in array array['invitations', 'memberships'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_estado_empresa', t);
    execute format('create trigger %I before insert or update or delete on public.%I
                    for each row execute function public.guard_org_write(%L)', t || '_estado_empresa', t, '');
  end loop;
end
$gatilhos$;

-- Aceitar convite no primeiro acesso: liga o login à empresa e à ficha, antes de a pessoa ter MFA.
create or replace function public.accept_invitations()
returns integer language plpgsql security definer set search_path = public as $f$
declare
  meu_email text;
  inv record;
  n integer := 0;
begin
  if auth.uid() is null then return 0; end if;
  select email into meu_email from auth.users
  where id = auth.uid() and email_confirmed_at is not null;
  if meu_email is null then return 0; end if;
  perform set_config('ehs.aceite_convite', '1', true);
  for inv in
    select * from public.invitations
    where lower(email) = lower(meu_email) and accepted_at is null
  loop
    insert into public.memberships (organization_id, user_id, role)
    values (inv.organization_id, auth.uid(), inv.role)
    on conflict (organization_id, user_id) do nothing;
    if inv.worker_id is not null then
      update public.workers set user_id = auth.uid()
      where id = inv.worker_id and organization_id = inv.organization_id and user_id is null;
    end if;
    update public.invitations set accepted_at = now(), accepted_by = auth.uid() where id = inv.id;
    n := n + 1;
  end loop;
  perform set_config('ehs.aceite_convite', '', true);
  return n;
end;
$f$;

-- ---------------------------------------------------------------------------
-- Equipe EHS One: funções de administração só com MFA
-- ---------------------------------------------------------------------------
create or replace function public.exige_mfa_plataforma()
returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if auth.uid() is not null and public.is_platform_admin() and not public.mfa_ok() then
    raise exception 'Equipe EHS One: confirme a verificação em duas etapas para mudar plano, situação ou módulos.';
  end if;
  return coalesce(new, old);
end;
$f$;

drop trigger if exists organizations_mfa_plataforma on public.organizations;
create trigger organizations_mfa_plataforma before update on public.organizations
  for each row execute function public.exige_mfa_plataforma();
drop trigger if exists organization_modules_mfa_plataforma on public.organization_modules;
create trigger organization_modules_mfa_plataforma before insert or update or delete on public.organization_modules
  for each row execute function public.exige_mfa_plataforma();
drop trigger if exists plans_mfa_plataforma on public.plans;
create trigger plans_mfa_plataforma before insert or update or delete on public.plans
  for each row execute function public.exige_mfa_plataforma();
drop trigger if exists plan_requests_mfa_plataforma on public.plan_requests;
create trigger plan_requests_mfa_plataforma before update on public.plan_requests
  for each row execute function public.exige_mfa_plataforma();

-- Proprietário muda os dados da empresa só com MFA.
create or replace function public.organizations_mfa_dono()
returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if auth.uid() is not null and public.meu_perfil(new.id) = 'proprietario' and not public.mfa_ok()
     and not public.is_platform_admin() then
    raise exception 'Para mudar os dados da empresa, entre com a verificação em duas etapas.';
  end if;
  return new;
end;
$f$;
drop trigger if exists organizations_mfa_dono on public.organizations;
create trigger organizations_mfa_dono before update on public.organizations
  for each row execute function public.organizations_mfa_dono();

-- ---------------------------------------------------------------------------
-- Auditor lê o histórico de alterações; não envia fotos nem logos
-- ---------------------------------------------------------------------------
drop policy if exists audit_log_auditor on public.audit_log;
create policy audit_log_auditor on public.audit_log for select to authenticated
  using (public.meu_perfil(organization_id) = 'auditor');

-- O envio de fotos e logos (0051) já usa orgs_gravacao(), que agora exclui o Auditor e exige MFA dos administradores.

commit;

select '0052: pronto no banco' as resultado
 where to_regprocedure('public.mfa_ok()') is not null;
