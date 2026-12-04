-- EHS One · 0041 · DESFAZER (só se precisar voltar atrás)
--
-- Apaga a chave "geral" dos blocos de todas as APRs (posto de emergência e localização técnica)
-- e volta a regra do 0040. Ordem segura: primeiro voltar o código, depois rodar isto.
-- Pode rodar mais de uma vez.

update public.aprs set blocos = blocos - 'geral' where blocos ? 'geral';
alter table public.aprs drop constraint if exists aprs_blocos_check;
alter table public.aprs add constraint aprs_blocos_check
  check (jsonb_typeof(blocos) = 'object' and pg_column_size(blocos) < 65536
         and blocos - array['limitacoes','ambiente','perigos','epis','energias']::text[] = '{}'::jsonb);
