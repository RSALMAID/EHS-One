-- EHS One · 0045 · DESFAZER (só se precisar voltar atrás)
--
-- Volta a nova versão da APR a manter as assinaturas da versão anterior (comportamento do 0043).
-- As assinaturas que já foram para o histórico continuam guardadas (assinatura não se apaga);
-- só a regra para as próximas versões volta a ser a antiga. Pode rodar mais de uma vez.

create or replace function public.start_apr_revision(p_id uuid, p_reason text, p_answers jsonb, p_affected uuid[] default '{}')
returns integer language plpgsql security definer set search_path = public as $f$
declare
  a public.aprs;
  k text;
  snap jsonb;
begin
  select * into a from public.aprs where id = p_id for update;
  if not found then raise exception 'APR não encontrada.'; end if;
  if not (public.has_role(a.organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[])
          or a.created_by = auth.uid()) then
    raise exception 'Sem permissão para revisar esta APR.';
  end if;
  if a.status <> 'aprovada' then raise exception 'Só APR aprovada pode ganhar nova revisão.'; end if;
  if length(trim(coalesce(p_reason, ''))) = 0 then raise exception 'Informe o motivo da revisão.'; end if;
  foreach k in array array['escopo_local', 'equipamento_equipe', 'atividade_simultanea', 'controle_nao_confirmado'] loop
    if jsonb_typeof(p_answers->k->'resposta') is distinct from 'boolean' then
      raise exception 'Responda todas as perguntas da revisão.';
    end if;
    if (p_answers->k->>'resposta')::boolean and length(trim(coalesce(p_answers->k->>'justificativa', ''))) = 0 then
      raise exception 'Toda resposta "sim" precisa de justificativa.';
    end if;
  end loop;
  if exists (select 1 from unnest(p_affected) x where not exists (
               select 1 from public.apr_steps e where e.id = x and e.apr_id = p_id)) then
    raise exception 'Etapa afetada não pertence a esta APR.';
  end if;

  perform set_config('ehs.apr_rpc', '1', true);
  if not exists (select 1 from public.apr_revisions where apr_id = p_id) then
    snap := public.apr_snapshot(p_id);
    insert into public.apr_revisions (organization_id, apr_id, revision, snapshot, reason, approved_by, approved_at, hash)
    values (a.organization_id, p_id, greatest(a.revision, 1), snap,
            'Versão aprovada antes do controle de revisões', a.reviewed_by, coalesce(a.reviewed_at, now()),
            encode(sha256(convert_to(snap::text, 'UTF8')), 'hex'));
    update public.aprs set revision = greatest(a.revision, 1) where id = p_id;
  end if;
  update public.apr_steps set validation_status = case when id = any(p_affected) then 'afetada' else 'pendente' end
  where apr_id = p_id;
  update public.aprs set status = 'rascunho', revision_reason = trim(p_reason), revision_answers = p_answers
  where id = p_id;
  perform set_config('ehs.apr_rpc', '', true);
  return (select revision from public.aprs where id = p_id) + 1;
end;
$f$;

drop function if exists public.apr_reset_assinaturas(uuid, integer, timestamptz);

select '0045 desfeito: nova versão volta a manter as assinaturas' as resultado;
