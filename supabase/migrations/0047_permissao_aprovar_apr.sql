-- EHS One · 0047 · Tela de permissões: quem aprova e finaliza APR
--
-- O que muda:
--   1. org_people(org): lista as pessoas com login na empresa (nome, e-mail e perfil) para a tela
--      Administração › Permissões. Só o proprietário e o administrador de SSMA enxergam.
--   2. can_finalize_apr(apr): quem pode finalizar a APR passa a ser
--        • o Emissor ou o Responsável pela atividade que assinaram (como já era), ou
--        • o proprietário, o administrador de SSMA, ou quem recebeu a permissão "Aprovar e finalizar APR"
--          (na unidade do setor da APR ou em todas as unidades).
--      Antes, qualquer gestor ou o autor do rascunho também finalizava. Agora o administrador escolhe.
--   3. finalize_apr passa a usar essa regra. O resto (abas completas, duas assinaturas) não muda.
--
-- As permissões ficam na tabela member_capabilities, criada no 0035; nada novo é criado nela.
-- Precisa do 0035 e do 0042 rodados antes. Para desfazer: 0047_reverter.sql. Pode rodar mais de uma vez.

do $migracao$
begin
  if to_regclass('public.member_capabilities') is null then
    raise exception 'Rode antes o 0035_frentes_modelos.sql.';
  end if;
  if to_regprocedure('public.finalize_apr(uuid)') is null then
    raise exception 'Rode antes o 0042_apr_finalizar.sql.';
  end if;

  execute $sql$
    -- Pessoas com login na empresa, para escolher a quem dar permissão.
    create or replace function public.org_people(p_org uuid)
    returns table (user_id uuid, email text, full_name text, role public.member_role)
    language sql stable security definer set search_path = public as $f$
      select m.user_id, u.email::text,
             coalesce((select w.full_name from public.workers w
                       where w.organization_id = p_org and w.user_id = m.user_id order by w.active desc limit 1),
                      nullif(u.raw_user_meta_data ->> 'full_name', ''), u.email::text),
             m.role
      from public.memberships m
      join auth.users u on u.id = m.user_id
      where m.organization_id = p_org
        and public.has_role(p_org, array['proprietario', 'admin_ehs']::public.member_role[])
      order by 3;
    $f$;

    -- Quem pode finalizar esta APR.
    create or replace function public.can_finalize_apr(p_id uuid)
    returns boolean language sql stable security definer set search_path = public as $f$
      select exists (
        select 1 from public.aprs a
        left join public.sectors s on s.id = a.sector_id
        where a.id = p_id and (
          public.can_approve_apr(a.organization_id, s.unit_id)
          or exists (select 1 from public.task_signatures t
                     where t.apr_id = p_id and t.role in ('emitente', 'responsavel')
                       and t.signed_at is not null and public.owns_worker(t.worker_id))));
    $f$;

    create or replace function public.finalize_apr(p_id uuid)
    returns integer language plpgsql security definer set search_path = public as $f$
    declare
      a public.aprs;
      falta text;
      sig_emit uuid;
      sig_resp uuid;
      snap jsonb;
      rev integer;
    begin
      select * into a from public.aprs where id = p_id for update;
      if not found then raise exception 'APR não encontrada.'; end if;
      select worker_id into sig_emit from public.task_signatures
        where apr_id = p_id and role = 'emitente' and signed_at is not null order by signed_at limit 1;
      select worker_id into sig_resp from public.task_signatures
        where apr_id = p_id and role = 'responsavel' and signed_at is not null and worker_id is distinct from sig_emit
        order by signed_at limit 1;
      if not public.can_finalize_apr(p_id) then
        raise exception 'Sem permissão para finalizar esta APR. Quem finaliza: o Emissor ou o Responsável que assinaram, ou quem tem a permissão "Aprovar e finalizar APR" (Administração › Permissões).';
      end if;
      if a.status not in ('rascunho', 'reprovada') then raise exception 'Só APR em rascunho pode ser finalizada.'; end if;
      falta := public.apr_blocos_falta(p_id);
      if length(falta) > 0 then raise exception 'Falta antes de finalizar: %.', falta; end if;
      if sig_emit is null then raise exception 'Falta a assinatura do Emissor.'; end if;
      if sig_resp is null then raise exception 'Falta a assinatura do Responsável pela atividade (uma pessoa diferente do Emissor).'; end if;

      perform set_config('ehs.apr_rpc', '1', true);
      update public.apr_steps set validation_status = 'validada' where apr_id = p_id;
      rev := a.revision + 1;
      update public.aprs set status = 'aprovada', reviewed_by = auth.uid(), reviewed_at = now(),
        review_notes = null, revision = rev, revision_reason = null, revision_answers = null
      where id = p_id;
      snap := public.apr_snapshot(p_id);
      insert into public.apr_revisions (organization_id, apr_id, revision, snapshot, reason, questions, approved_by, hash)
      values (a.organization_id, p_id, rev, snap,
              coalesce(a.revision_reason, case when rev = 1 then 'Finalização (Emissor e Responsável)' else 'Nova versão finalizada' end),
              a.revision_answers, auth.uid(), encode(sha256(convert_to(snap::text, 'UTF8')), 'hex'));
      perform set_config('ehs.apr_rpc', '', true);
      return rev;
    end $f$;

    revoke all on function public.org_people(uuid), public.can_finalize_apr(uuid), public.finalize_apr(uuid) from public, anon;
    grant execute on function public.org_people(uuid), public.can_finalize_apr(uuid), public.finalize_apr(uuid) to authenticated;
  $sql$;
end $migracao$;

select '0047: pronto no banco' as resultado where to_regprocedure('public.can_finalize_apr(uuid)') is not null;
