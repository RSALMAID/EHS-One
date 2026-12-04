-- EHS One · 0045 · APR: assinaturas refeitas a cada nova versão
--
-- O que muda:
--   1. Ao criar nova versão de uma APR finalizada, as assinaturas da versão anterior saem da versão nova:
--      a equipe continua na lista, mas todo mundo assina de novo. Sem as duas assinaturas novas
--      (Emissor e Responsável), a nova versão não finaliza.
--   2. As assinaturas antigas não são apagadas: ficam guardadas com o número da versão em que valeram
--      (colunas superseded_apr_id e superseded_revision) e continuam no retrato congelado da versão.
--   3. APRs que já estão em nova versão (rascunho depois de finalizada) também passam a pedir as
--      assinaturas de novo: as que foram dadas antes da última finalização vão para o histórico.
--
-- Precisa do 0043 rodado antes. Para desfazer: 0045_reverter.sql. Pode rodar mais de uma vez.

do $migracao$
begin
  if to_regprocedure('public.deliver_apr(uuid, boolean, boolean, text)') is null then
    raise exception 'Rode antes o 0043_apr_nova_versao.sql (e o 0042 antes dele).';
  end if;

  execute $sql$
    alter table public.task_signatures
      add column if not exists superseded_apr_id uuid references public.aprs(id) on delete cascade,
      add column if not exists superseded_revision integer,
      add column if not exists superseded_at timestamptz;

    -- Uma linha pertence a uma APR, a uma PT ou ao histórico de uma APR: só uma das três.
    alter table public.task_signatures drop constraint if exists task_signatures_check;
    alter table public.task_signatures drop constraint if exists task_signatures_alvo_check;
    alter table public.task_signatures add constraint task_signatures_alvo_check
      check (num_nonnulls(apr_id, permit_id, superseded_apr_id) = 1);
    create index if not exists task_signatures_hist_idx on public.task_signatures(superseded_apr_id)
      where superseded_apr_id is not null;

    create or replace function public.task_same_org_check()
    returns trigger language plpgsql security definer set search_path = public as $f$
    declare a uuid; b uuid;
    begin
      a := new.organization_id; b := a;
      if tg_table_name in ('aprs', 'work_permits') then
        if new.sector_id is not null then select organization_id into a from public.sectors where id = new.sector_id; end if;
        if tg_table_name = 'work_permits' then
          if new.apr_id is not null then select organization_id into b from public.aprs where id = new.apr_id; end if;
        end if;
      elsif tg_table_name = 'apr_steps' then
        select organization_id into a from public.aprs where id = new.apr_id;
      elsif tg_table_name = 'permit_checks' then
        select organization_id into a from public.work_permits where id = new.permit_id;
      elsif tg_table_name = 'task_signatures' then
        if coalesce(new.apr_id, new.superseded_apr_id) is not null then
          select organization_id into a from public.aprs where id = coalesce(new.apr_id, new.superseded_apr_id);
        else select organization_id into a from public.work_permits where id = new.permit_id; end if;
        select organization_id into b from public.workers where id = new.worker_id;
      end if;
      if a is distinct from new.organization_id or b is distinct from new.organization_id then
        raise exception 'registro de outra empresa';
      end if;
      return new;
    end;
    $f$;

    -- Leva as assinaturas já dadas da APR para o histórico (versão p_rev) e devolve a equipe sem assinatura.
    create or replace function public.apr_reset_assinaturas(p_id uuid, p_rev integer, p_antes timestamptz default null)
    returns integer language plpgsql security definer set search_path = public as $f$
    declare s record; n integer := 0;
    begin
      for s in select * from public.task_signatures
               where apr_id = p_id and signed_at is not null and (p_antes is null or signed_at <= p_antes)
               order by created_at
      loop
        update public.task_signatures
          set apr_id = null, superseded_apr_id = p_id, superseded_revision = p_rev, superseded_at = now()
          where id = s.id;
        insert into public.task_signatures (organization_id, apr_id, worker_id, role)
          values (s.organization_id, p_id, s.worker_id, s.role)
          on conflict do nothing;
        n := n + 1;
      end loop;
      return n;
    end;
    $f$;
    revoke all on function public.apr_reset_assinaturas(uuid, integer, timestamptz) from public, anon, authenticated;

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
      -- Aprovada antes do 0038 e sem retrato: guarda a versão vigente como revisão 1 antes de abrir a nova.
      if not exists (select 1 from public.apr_revisions where apr_id = p_id) then
        snap := public.apr_snapshot(p_id);
        insert into public.apr_revisions (organization_id, apr_id, revision, snapshot, reason, approved_by, approved_at, hash)
        values (a.organization_id, p_id, greatest(a.revision, 1), snap,
                'Versão aprovada antes do controle de revisões', a.reviewed_by, coalesce(a.reviewed_at, now()),
                encode(sha256(convert_to(snap::text, 'UTF8')), 'hex'));
        update public.aprs set revision = greatest(a.revision, 1) where id = p_id;
      end if;
      -- 0045: a nova versão começa sem assinaturas; as antigas vão para o histórico da versão vigente.
      perform public.apr_reset_assinaturas(p_id, greatest(a.revision, 1));
      update public.apr_steps set validation_status = case when id = any(p_affected) then 'afetada' else 'pendente' end
      where apr_id = p_id;
      update public.aprs set status = 'rascunho', revision_reason = trim(p_reason), revision_answers = p_answers
      where id = p_id;
      perform set_config('ehs.apr_rpc', '', true);
      return (select revision from public.aprs where id = p_id) + 1;
    end;
    $f$;
    revoke all on function public.start_apr_revision(uuid, text, jsonb, uuid[]) from public, anon;
    grant execute on function public.start_apr_revision(uuid, text, jsonb, uuid[]) to authenticated;

    -- Assinaturas do histórico não mudam: só a função acima mexe nelas.
    create or replace function public.task_signatures_hist_guard()
    returns trigger language plpgsql security definer set search_path = public as $f$
    begin
      if old.superseded_apr_id is not null then
        raise exception 'Assinatura de versão anterior: fica no histórico e não muda.';
      end if;
      return new;
    end;
    $f$;
    drop trigger if exists task_signatures_hist_guard on public.task_signatures;
    create trigger task_signatures_hist_guard before update on public.task_signatures
      for each row execute function public.task_signatures_hist_guard();
    revoke all on function public.task_signatures_hist_guard() from public, anon;
  $sql$;

  -- APRs que já estavam em nova versão: assinaturas dadas até a última finalização vão para o histórico.
  perform public.apr_reset_assinaturas(a.id, a.revision,
           (select max(r.approved_at) from public.apr_revisions r where r.apr_id = a.id))
  from public.aprs a
  where a.revision > 0 and a.status in ('rascunho', 'reprovada')
    and exists (select 1 from public.apr_revisions r where r.apr_id = a.id);
end $migracao$;

select '0045: pronto no banco' as resultado
where exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'task_signatures' and column_name = 'superseded_apr_id');
