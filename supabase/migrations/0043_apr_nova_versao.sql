-- EHS One · 0043 · APR: nova versão com Geral travado, histórico com assinaturas e entrega da tarefa
--
-- O que muda:
--   1. Depois da primeira finalização, a aba Geral (tarefa, operação, área, local, equipamento, executante
--      e posto de emergência) não muda mais: nova versão é a mesma atividade. Vigência, atividades
--      simultâneas, interfaces e as outras abas continuam editáveis na nova versão.
--   2. O retrato congelado de cada versão passa a incluir quem estava na equipe e quem assinou.
--      (As assinaturas já registradas não são apagadas: valem para as versões seguintes.)
--   3. Entrega da tarefa: deliver_apr registra local seguro, área limpa e quem recebeu, e encerra a APR.
--      Depois disso não há mais nova versão. Só entrega APR finalizada, quem edita a APR ou quem a assinou.
--   4. Os blocos da APR aceitam a chave "entrega".
--
-- Precisa do 0042 rodado antes. Para desfazer: 0043_reverter.sql. Pode rodar mais de uma vez.

do $migracao$
begin
  if to_regprocedure('public.finalize_apr(uuid)') is null then
    raise exception 'Rode antes o 0042_apr_finalizar.sql (e o 0041 antes dele).';
  end if;
  if to_regprocedure('public.deliver_apr(uuid, boolean, boolean, text)') is not null then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;

  execute $sql$
    alter table public.aprs drop constraint if exists aprs_blocos_check;
    alter table public.aprs add constraint aprs_blocos_check
      check (jsonb_typeof(blocos) = 'object' and pg_column_size(blocos) < 65536
             and blocos - array['geral','limitacoes','ambiente','perigos','epis','energias','entrega']::text[] = '{}'::jsonb);

create or replace function public.apr_snapshot(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $f$
  select jsonb_build_object(
    'cabecalho', jsonb_build_object(
      'number', a.number, 'title', a.title, 'description', a.description,
      'sector', (select s.name from public.sectors s where s.id = a.sector_id), 'location', a.location,
      'planned_on', a.planned_on, 'window_start', a.window_start, 'window_end', a.window_end,
      'equipment_tag', a.equipment_tag,
      'contractor', (select c.name from public.contractors c where c.id = a.contractor_id),
      'front', (select f.number from public.work_fronts f where f.id = a.front_id),
      'simultaneous_activities', a.simultaneous_activities, 'interfaces', a.interfaces,
      'matrix_version', a.matrix_version),
    'etapas', coalesce((select jsonb_agg(jsonb_build_object(
        'id', e.id, 'position', e.position, 'step', e.step, 'hazard', e.hazard, 'harm', e.harm,
        'exposed', e.exposed, 'controls', e.controls, 'additional_controls', e.additional_controls,
        'implement_owner', (select w.full_name from public.workers w where w.id = e.implement_owner_id),
        'verify_owner', (select w.full_name from public.workers w where w.id = e.verify_owner_id),
        'evidence_before_start', e.evidence_before_start,
        'severity', e.severity, 'probability', e.probability, 'level', e.level,
        'residual_severity', e.residual_severity, 'residual_probability', e.residual_probability,
        'residual_level', e.residual_level, 'stop_condition', e.stop_condition) order by e.position, e.created_at)
      from public.apr_steps e where e.apr_id = a.id), '[]'::jsonb),
    'blocos', a.blocos,
    'assinaturas', coalesce((select jsonb_agg(jsonb_build_object(
        'nome', w.full_name, 'papel', s.role, 'assinada_em', s.signed_at) order by s.created_at)
      from public.task_signatures s join public.workers w on w.id = s.worker_id where s.apr_id = a.id), '[]'::jsonb))
  from public.aprs a where a.id = p_id;
$f$;

create or replace function public.apr_guard()
returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if tg_op = 'INSERT' then
    new.revision := 0; new.revision_reason := null; new.revision_answers := null;
    return new;
  end if;
  if not public.apr_rpc_ativo() then
    if new.status is distinct from old.status and new.status in ('aprovada', 'reprovada') then
      raise exception 'Aprovar ou devolver APR é feito pela tela de aprovação.';
    end if;
    if old.status = 'aprovada' and new.status not in ('aprovada', 'encerrada') then
      raise exception 'APR aprovada não volta direto: abra uma nova revisão.';
    end if;
    if old.status = 'encerrada' and new.status <> 'encerrada' then
      raise exception 'APR encerrada não reabre.';
    end if;
    if old.status in ('aprovada', 'encerrada') and
       (new.title, new.description, new.sector_id, new.location, new.planned_on, new.window_start, new.window_end,
        new.equipment_tag, new.contractor_id, new.front_id, new.simultaneous_activities, new.interfaces, new.matrix_version, new.blocos)
       is distinct from
       (old.title, old.description, old.sector_id, old.location, old.planned_on, old.window_start, old.window_end,
        old.equipment_tag, old.contractor_id, old.front_id, old.simultaneous_activities, old.interfaces, old.matrix_version, old.blocos) then
      raise exception 'APR aprovada não muda: abra uma nova revisão.';
    end if;
    if old.revision > 0 and
       (new.title, new.description, new.sector_id, new.location, new.equipment_tag, new.contractor_id, new.blocos -> 'geral')
       is distinct from
       (old.title, old.description, old.sector_id, old.location, old.equipment_tag, old.contractor_id, old.blocos -> 'geral') then
      raise exception 'A aba Geral não muda em uma nova versão: é a mesma atividade.';
    end if;
    if (new.revision, new.revision_reason, new.revision_answers, new.reviewed_by, new.reviewed_at)
       is distinct from (old.revision, old.revision_reason, old.revision_answers, old.reviewed_by, old.reviewed_at) then
      raise exception 'Revisão e aprovação só mudam pela tela de aprovação.';
    end if;
  end if;
  if new.status = 'aguardando_aprovacao' and old.status is distinct from 'aguardando_aprovacao'
     and exists (select 1 from public.apr_steps where apr_id = new.id and validation_status = 'afetada') then
    raise exception 'Há etapas marcadas como afetadas pela revisão. Revise cada uma antes de enviar.';
  end if;
  if new.contractor_id is not null and (select organization_id from public.contractors where id = new.contractor_id)
       is distinct from new.organization_id then
    raise exception 'registro de outra empresa';
  end if;
  return new;
end;
$f$;

create function public.deliver_apr(p_id uuid, p_local_seguro boolean, p_area_limpa boolean, p_recebido_por text)
returns void language plpgsql security definer set search_path = public as $f$
declare
  a public.aprs;
  pode boolean;
begin
  select * into a from public.aprs where id = p_id for update;
  if not found then raise exception 'APR não encontrada.'; end if;
  pode := public.has_role(a.organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[])
          or a.created_by = auth.uid()
          or exists (select 1 from public.task_signatures s
                     where s.apr_id = p_id and s.role in ('emitente', 'responsavel') and public.owns_worker(s.worker_id));
  if not pode then raise exception 'Sem permissão para entregar esta tarefa.'; end if;
  if a.status <> 'aprovada' then raise exception 'Só APR finalizada pode ser entregue.'; end if;
  if p_local_seguro is distinct from true then raise exception 'Só entregue a tarefa com o local em condição segura.'; end if;
  if p_area_limpa is distinct from true then raise exception 'Só entregue a tarefa com a área limpa.'; end if;
  if length(trim(coalesce(p_recebido_por, ''))) = 0 then raise exception 'Informe quem recebeu a tarefa.'; end if;
  perform set_config('ehs.apr_rpc', '1', true);
  update public.aprs set status = 'encerrada',
    blocos = blocos || jsonb_build_object('entrega', jsonb_build_object(
      'local_seguro', true, 'area_limpa', true, 'recebido_por', trim(p_recebido_por),
      'entregue_por', auth.uid(), 'em', now()))
  where id = p_id;
  perform set_config('ehs.apr_rpc', '', true);
end;
$f$;

revoke all on function public.deliver_apr(uuid, boolean, boolean, text) from public, anon;
grant execute on function public.deliver_apr(uuid, boolean, boolean, text) to authenticated;

  $sql$;
end $migracao$;

select '0043: pronto no banco' as resultado where to_regprocedure('public.deliver_apr(uuid, boolean, boolean, text)') is not null;
