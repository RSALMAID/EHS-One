-- EHS One · 0049 · DESFAZER (só se precisar voltar atrás)
--
-- Tira as travas da PT e as funções de liberar e encerrar: a liberação volta a ser feita direto pela
-- tela antiga (qualquer gestor). A coluna apr_revision fica (sem uso), para não perder o registro.

drop trigger if exists work_permits_status_guard on public.work_permits;
drop trigger if exists permit_checks_status_guard on public.permit_checks;
drop trigger if exists task_signatures_permit_guard on public.task_signatures;
drop function if exists public.permit_status_guard();
drop function if exists public.permit_child_guard();
drop function if exists public.issue_permit(uuid);
drop function if exists public.close_permit(uuid, boolean, text);
drop function if exists public.can_issue_permit(uuid);
drop function if exists public.pt_rpc_ativo();

select '0049 desfeito' as resultado where to_regprocedure('public.issue_permit(uuid)') is null;
