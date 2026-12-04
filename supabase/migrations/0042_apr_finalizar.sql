-- EHS One · 0042 · APR: finalizar com a assinatura do Emissor e do Responsável (APR digital)
--
-- O que muda:
--   1. finalize_apr(apr): finaliza a APR sem aprovação de gestor. Exige as abas completas (geral,
--      condições pessoais todas "Sim", meteorologia, os 13 perigos respondidos, EPI, bloqueios) e a assinatura
--      de duas pessoas diferentes: uma como Emitente (Emissor) e outra como Responsável pela atividade.
--      Grava a revisão congelada (retrato + código de verificação), como na aprovação antiga.
--   2. Quem pode finalizar: quem edita a APR (autor em rascunho, gestor, administrador) ou uma das duas
--      pessoas que assinaram como Emitente e Responsável.
--   3. Não exige etapas nem janela de vigência. approve_apr e return_apr continuam existindo (APRs
--      antigas "aguardando aprovação"), mas a tela nova não as usa.
--
-- Os 13 perigos e as regras de preenchimento repetem src/lib/aprBlocos.ts: mudar um exige mudar o outro.
-- Precisa do 0041 rodado antes. Para desfazer: 0042_reverter.sql. Pode rodar mais de uma vez.

do $migracao$
begin
  if not exists (select 1 from pg_constraint where conname = 'aprs_blocos_check'
                 and pg_get_constraintdef(oid) like '%geral%') then
    raise exception 'Rode antes o 0041_apr_geral.sql (e o 0040 antes dele).';
  end if;
  if to_regprocedure('public.finalize_apr(uuid)') is not null then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;

  execute $sql$
    -- Devolve o que falta nas abas, em texto (vazio quando está tudo completo).
    create function public.apr_blocos_falta(p_id uuid)
    returns text language plpgsql stable security definer set search_path = public as $f$
    declare
      a public.aprs;
      b jsonb;
      falta text[] := '{}';
      k text;
      v jsonb;
      ids text[] := array['altura','eletrico','quente','confinado','movel','carga','quimico','mecanico',
                          'escavacao','ruido_calor','ergonomia','biologico','outros'];
      vazio constant text := '';
    begin
      select * into a from public.aprs where id = p_id;
      if not found then return 'APR não encontrada.'; end if;
      b := a.blocos;
      if length(trim(coalesce(a.title, ''))) = 0 then falta := falta || 'tarefa'; end if;
      if length(trim(coalesce(a.description, ''))) = 0 then falta := falta || 'operação a realizar'; end if;
      if length(trim(coalesce(a.location, ''))) = 0 then falta := falta || 'localização técnica'; end if;
      if length(trim(coalesce(b #>> '{geral,posto_emergencia}', ''))) = 0 then falta := falta || 'posto de emergência'; end if;

      foreach k in array array['aptidao','treinamento','escopo'] loop
        if b #>> array['limitacoes', k] is distinct from 'true' then
          falta := falta || ('condições pessoais (' || k || ') precisa estar como Sim');
        end if;
      end loop;

      if length(coalesce(b #>> '{ambiente,condicao}', '')) = 0 then falta := falta || 'condição do tempo'; end if;
      if b #>> '{ambiente,existe_risco}' is null then falta := falta || 'risco pelo tempo (Sim ou Não)';
      elsif b #>> '{ambiente,existe_risco}' = 'true' and length(trim(coalesce(b #>> '{ambiente,medidas}', ''))) = 0 then
        falta := falta || 'medidas para o risco do tempo';
      end if;

      foreach k in array ids loop
        v := b -> 'perigos' -> k;
        if v is null or v ->> 'presente' is null then falta := falta || ('perigo ' || k || ' sem resposta'); continue; end if;
        if v ->> 'presente' = 'true' then
          if k = 'outros' then
            if length(trim(coalesce(v ->> 'descricao', ''))) = 0 or length(trim(coalesce(v ->> 'risco_texto', ''))) = 0
               or length(trim(coalesce(v ->> 'controle_texto', ''))) = 0 then
              falta := falta || 'outros perigos incompleto';
            end if;
          else
            if coalesce(jsonb_array_length(v -> 'riscos'), 0) = 0 and length(trim(coalesce(v ->> 'outro_risco', ''))) = 0 then
              falta := falta || ('perigo ' || k || ' sem risco');
            end if;
            if coalesce(jsonb_array_length(v -> 'controles'), 0) = 0 and length(trim(coalesce(v ->> 'outro_controle', ''))) = 0 then
              falta := falta || ('perigo ' || k || ' sem controle');
            end if;
          end if;
        end if;
      end loop;

      if not (coalesce((b #>> '{epis,nenhum}') = 'true', false)
              or coalesce(jsonb_array_length(b #> '{epis,selecionados}'), 0) > 0
              or length(trim(coalesce(b #>> '{epis,outros}', ''))) > 0) then
        falta := falta || 'EPI específico (ou "não requer")';
      end if;

      if b #>> '{energias,precisa}' is null then falta := falta || 'bloqueios (Sim ou Não)';
      elsif b #>> '{energias,precisa}' = 'true' then
        if length(trim(coalesce(b #>> '{energias,fonte}', ''))) = 0 then falta := falta || 'energia ou equipamento a bloquear'; end if;
        if b #>> '{energias,executado}' is distinct from 'true' then falta := falta || 'bloqueio ainda não executado'; end if;
        if b #>> '{energias,residual}' is null then falta := falta || 'energia remanescente (Sim ou Não)';
        elsif b #>> '{energias,residual}' = 'true' and length(trim(coalesce(b #>> '{energias,residual_descricao}', ''))) = 0 then
          falta := falta || 'como a energia remanescente foi controlada';
        end if;
      end if;
      return array_to_string(falta, '; ');
    end $f$;

    create function public.finalize_apr(p_id uuid)
    returns integer language plpgsql security definer set search_path = public as $f$
    declare
      a public.aprs;
      falta text;
      sig_emit uuid;
      sig_resp uuid;
      pode boolean;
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
      pode := public.can_edit_apr(p_id) or exists (
        select 1 from public.task_signatures s
        where s.apr_id = p_id and s.role in ('emitente', 'responsavel') and s.signed_at is not null and public.owns_worker(s.worker_id));
      if not pode then raise exception 'Sem permissão para finalizar esta APR.'; end if;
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

    revoke all on function public.apr_blocos_falta(uuid), public.finalize_apr(uuid) from public, anon;
    grant execute on function public.apr_blocos_falta(uuid), public.finalize_apr(uuid) to authenticated;
  $sql$;
end $migracao$;

select '0042: pronto no banco' as resultado where to_regprocedure('public.finalize_apr(uuid)') is not null;
