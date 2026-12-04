-- EHS One · 0038 · DESFAZER (só se precisar voltar atrás)
--
-- Remove o que o 0038_apr_revisoes.sql criou. ATENÇÃO: apaga as revisões congeladas das APRs e os
-- campos novos do cabeçalho e das etapas (expostos, controles adicionais, risco residual, janela...).
-- Depois disso, a aprovação volta a ser feita pela tela antiga (qualquer gestor aprova).
-- Ordem segura: primeiro voltar o código (Vercel ou "Revert" no GitHub), depois rodar isto.
-- Pode rodar mais de uma vez.

drop trigger if exists aprs_guard on public.aprs;
drop trigger if exists apr_steps_guard on public.apr_steps;
drop table if exists public.apr_revisions;
drop function if exists public.start_apr_revision(uuid, text, jsonb, uuid[]);
drop function if exists public.return_apr(uuid, text);
drop function if exists public.approve_apr(uuid, text);
drop function if exists public.apr_snapshot(uuid);
drop function if exists public.can_approve_apr(uuid, uuid);
drop function if exists public.apr_guard();
drop function if exists public.apr_step_guard();
drop function if exists public.apr_rpc_ativo();
alter table public.apr_steps
  drop column if exists exposed, drop column if exists additional_controls, drop column if exists implement_owner_id,
  drop column if exists verify_owner_id, drop column if exists evidence_before_start, drop column if exists residual_level,
  drop column if exists residual_severity, drop column if exists residual_probability, drop column if exists stop_condition,
  drop column if exists validation_status;
alter table public.aprs
  drop constraint if exists aprs_window_check,
  drop column if exists equipment_tag, drop column if exists contractor_id, drop column if exists window_start,
  drop column if exists window_end, drop column if exists simultaneous_activities, drop column if exists interfaces,
  drop column if exists matrix_version, drop column if exists revision, drop column if exists revision_reason,
  drop column if exists revision_answers;

select '0038 desfeito' as resultado where to_regclass('public.apr_revisions') is null;
