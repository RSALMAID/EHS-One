-- EHS One · 0036 · DESFAZER (só se precisar voltar atrás)
--
-- Remove o que o 0036_checklist_desvio.sql criou e devolve a conclusão antiga da inspeção
-- (que criava ações direto). ATENÇÃO: apaga as marcas dos itens (N/A, crítico, foto), as
-- justificativas de N/A, o vínculo item→desvio e os campos de relato original e validação dos
-- eventos. Os desvios já criados continuam existindo como eventos comuns.
-- A correção da numeração (I-, E-, APR-...) é mantida: ela só corrige um defeito.
-- Ordem segura: primeiro voltar o código (Vercel ou "Revert" no GitHub), depois rodar isto.
-- Pode rodar mais de uma vez.

do $reverter$
begin
  drop function if exists public.submit_inspection(jsonb);
  drop function if exists public.inspection_result(uuid);
  drop trigger if exists events_relato_guard on public.events;
  drop function if exists public.events_relato_guard();
  drop trigger if exists inspection_answers_copy_item on public.inspection_answers;
  drop trigger if exists inspection_answers_flags_lock on public.inspection_answers;
  drop function if exists public.inspection_answer_copy_item();
  drop function if exists public.inspection_answer_flags_lock();

  drop index if exists public.inspection_answers_event_idx;
  alter table public.inspection_answers
    drop column if exists allow_na, drop column if exists critical, drop column if exists photo_required,
    drop column if exists na_reason, drop column if exists event_id;
  alter table public.checklist_items
    drop column if exists allow_na, drop column if exists critical, drop column if exists photo_required;

  drop index if exists public.events_inspection_answer_idx;
  drop index if exists public.events_inspection_idx;
  alter table public.events
    drop column if exists reported_kind, drop column if exists reported_description, drop column if exists reported_risk_type,
    drop column if exists origin, drop column if exists inspection_id, drop column if exists inspection_answer_id,
    drop column if exists equipment_tag, drop column if exists reporter_contractor_id, drop column if exists executor_contractor_id,
    drop column if exists validated_kind, drop column if exists validated_risk_type, drop column if exists validated_severity,
    drop column if exists validated_probability, drop column if exists validation_reason, drop column if exists validated_by,
    drop column if exists validated_at;
end $reverter$;

-- Funções como eram antes do 0036.
CREATE OR REPLACE FUNCTION public.conclude_inspection(p_id uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  insp record;
  faltam integer;
  sem_obs integer;
  plano uuid;
  nc record;
  aid uuid;
  n integer := 0;
begin
  if not public.can_edit_inspection(p_id) then
    raise exception 'Sem permissão para concluir esta inspeção.';
  end if;
  select i.*, t.name as modelo, s.name as setor into insp
  from public.inspections i
  join public.checklist_templates t on t.id = i.template_id
  left join public.sectors s on s.id = i.sector_id
  where i.id = p_id for update of i;
  if insp.status = 'concluida' then return 0; end if;
  select count(*) into faltam from public.inspection_answers where inspection_id = p_id and answer is null;
  if faltam > 0 then
    raise exception 'Responda todas as perguntas antes de concluir (faltam %).', faltam;
  end if;
  select count(*) into sem_obs from public.inspection_answers
  where inspection_id = p_id and answer = 'nao_conforme' and coalesce(trim(comment), '') = '';
  if sem_obs > 0 then
    raise exception 'Escreva a observação de cada item com "Não" antes de concluir (faltam %).', sem_obs;
  end if;

  for nc in
    select id, question, comment from public.inspection_answers
    where inspection_id = p_id and answer = 'nao_conforme' and action_id is null order by position
  loop
    if plano is null then
      select id into plano from public.action_plans
      where organization_id = insp.organization_id and origin = 'inspecao' and origin_ref = p_id
        and status in ('aberto', 'em_andamento') limit 1;
      if plano is null then
        insert into public.action_plans (organization_id, title, origin, origin_ref, due_date)
        values (insp.organization_id,
                format('I-%s · %s%s%s · %s', lpad(insp.number::text, 4, '0'), insp.modelo,
                       coalesce(' ' || insp.equipment_tag, ''),
                       coalesce(' (' || insp.setor || ')', ''), to_char(insp.inspected_on, 'DD/MM/YYYY')),
                'inspecao', p_id, current_date + 15)
        returning id into plano;
      end if;
    end if;
    insert into public.actions (organization_id, plan_id, origin, origin_ref, problem, action, due_date)
    values (insp.organization_id, plano, 'inspecao', p_id,
            nc.question || coalesce(' — ' || nc.comment, ''),
            'Corrigir a não conformidade apontada na inspeção', current_date + 15)
    returning id into aid;
    update public.inspection_answers set action_id = aid where id = nc.id;
    n := n + 1;
  end loop;

  update public.inspections set status = 'concluida', concluded_at = now() where id = p_id;
  return n;
end;
$function$

;

CREATE OR REPLACE FUNCTION public.inspection_signed_lock()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare insp uuid; org uuid;
begin
  if tg_table_name = 'inspections' then insp := old.id; org := old.organization_id;
  else insp := old.inspection_id; org := old.organization_id; end if;
  if not exists (select 1 from public.organizations where id = org) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_table_name = 'inspection_answers' and tg_op = 'UPDATE' then
    if (new.answer, new.comment, new.photo_path, new.question)
       is not distinct from (old.answer, old.comment, old.photo_path, old.question) then
      return new; -- só o vínculo com a ação mudou
    end if;
  end if;
  if exists (select 1 from public.inspection_signatures s where s.inspection_id = insp) then
    raise exception 'Inspeção assinada: não pode mais ser alterada nem excluída.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$function$

;

select '0036 desfeito' as resultado where to_regprocedure('public.submit_inspection(jsonb)') is null;
