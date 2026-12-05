-- EHS One · 0048 · DESFAZER (só se precisar voltar atrás)
--
-- Remove a consulta pública da APR: os QR já impressos com o código param de abrir a consulta.

drop function if exists public.apr_public_view(uuid);
drop function if exists public.set_apr_public(uuid, boolean);
drop function if exists public.apr_public_link(uuid);
drop function if exists public.nome_curto(text);
drop table if exists public.apr_public_links;

select '0048 desfeito' as resultado where to_regclass('public.apr_public_links') is null;
