-- EHS One · 0039 · DESFAZER (só se precisar voltar atrás)
--
-- Remove a coluna logo_path, a função set_org_logo e as regras do bucket "logos".
-- Os arquivos já enviados continuam no bucket (apague pelo painel do Supabase, se quiser).
-- Ordem segura: primeiro voltar o código (Vercel ou "Revert" no GitHub), depois rodar isto.
-- Pode rodar mais de uma vez.

drop policy if exists logos_read on storage.objects;
drop policy if exists logos_write on storage.objects;
drop policy if exists logos_delete on storage.objects;
drop function if exists public.set_org_logo(uuid, text);
alter table public.organizations drop column if exists logo_path;
