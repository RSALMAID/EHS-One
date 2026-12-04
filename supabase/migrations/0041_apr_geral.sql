-- EHS One · 0041 · APR: bloco "geral" (posto de emergência e localização técnica)
--
-- O que muda: os blocos da APR passam a aceitar a chave "geral" (posto de emergência, localização
-- técnica), usada na primeira aba do assistente. Nada mais muda.
--
-- Precisa do 0040 rodado antes. Para desfazer: 0041_reverter.sql. Pode rodar mais de uma vez.

do $migracao$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'aprs' and column_name = 'blocos') then
    raise exception 'Rode antes o 0040_apr_blocos.sql (e o 0039 antes dele).';
  end if;
  execute $sql$
    alter table public.aprs drop constraint if exists aprs_blocos_check;
    alter table public.aprs add constraint aprs_blocos_check
      check (jsonb_typeof(blocos) = 'object' and pg_column_size(blocos) < 65536
             and blocos - array['geral','limitacoes','ambiente','perigos','epis','energias']::text[] = '{}'::jsonb);
  $sql$;
end $migracao$;

select '0041: pronto no banco' as resultado
where exists (select 1 from pg_constraint where conname = 'aprs_blocos_check'
              and pg_get_constraintdef(oid) like '%geral%');
