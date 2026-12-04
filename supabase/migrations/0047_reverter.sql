-- EHS One · 0047 · DESFAZER (só se precisar voltar atrás)
--
-- Volta a regra antiga do 0042 (qualquer gestor ou o autor do rascunho finaliza a APR) e remove as
-- funções org_people e can_finalize_apr. As permissões concedidas na tela continuam guardadas.

do $desfazer$
begin
  execute $sql$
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
      if not (public.can_edit_apr(p_id) or exists (
        select 1 from public.task_signatures s
        where s.apr_id = p_id and s.role in ('emitente', 'responsavel') and s.signed_at is not null and public.owns_worker(s.worker_id)))
      then raise exception 'Sem permissão para finalizar esta APR.'; end if;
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

    drop function if exists public.can_finalize_apr(uuid);
    drop function if exists public.org_people(uuid);
  $sql$;
end $desfazer$;

select '0047 desfeito' as resultado where to_regprocedure('public.can_finalize_apr(uuid)') is null;
