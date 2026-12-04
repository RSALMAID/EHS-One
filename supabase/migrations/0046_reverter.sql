-- EHS One · 0046 · DESFAZER (só se precisar voltar atrás)
--
-- Tira o botão de nova versão da PT do banco. As PTs que já foram criadas como nova versão
-- continuam existindo (com as assinaturas delas); só perdem a ligação com a versão anterior.
-- Ordem segura: primeiro voltar o código, depois rodar isto. Pode rodar mais de uma vez.

drop function if exists public.new_permit_version(uuid, text, timestamptz, timestamptz);
drop trigger if exists work_permits_version_guard on public.work_permits;
drop function if exists public.permit_version_guard();
drop index if exists public.work_permits_previous_idx;
alter table public.work_permits
  drop column if exists previous_id,
  drop column if exists version,
  drop column if exists version_reason;

select '0046 desfeito' as resultado;
