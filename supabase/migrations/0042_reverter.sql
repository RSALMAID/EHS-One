-- EHS One · 0042 · DESFAZER (só se precisar voltar atrás)
--
-- Remove finalize_apr e apr_blocos_falta. As APRs já finalizadas e suas revisões continuam como estão.
-- Ordem segura: primeiro voltar o código (Vercel ou "Revert" no GitHub), depois rodar isto.
-- Pode rodar mais de uma vez.

drop function if exists public.finalize_apr(uuid);
drop function if exists public.apr_blocos_falta(uuid);
