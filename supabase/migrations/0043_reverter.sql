-- EHS One · 0043 · DESFAZER (só se precisar voltar atrás)
--
-- Remove deliver_apr, volta o retrato e a trava da APR para a versão do 0040 e tira a chave "entrega"
-- dos blocos (apaga os registros de entrega das APRs encerradas). Ordem segura: primeiro voltar o
-- código, depois rodar isto. Pode rodar mais de uma vez.

drop function if exists public.deliver_apr(uuid, boolean, boolean, text);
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
    'blocos', a.blocos)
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

update public.aprs set blocos = blocos - 'entrega' where blocos ? 'entrega';
alter table public.aprs drop constraint if exists aprs_blocos_check;
alter table public.aprs add constraint aprs_blocos_check
  check (jsonb_typeof(blocos) = 'object' and pg_column_size(blocos) < 65536
         and blocos - array['geral','limitacoes','ambiente','perigos','epis','energias']::text[] = '{}'::jsonb);
