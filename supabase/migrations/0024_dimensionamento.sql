-- EHS One · 0024 · Grau de risco da empresa para o dimensionamento da CIPA (NR-05) e do SESMT (NR-04)
-- CNAE principal e grau de risco (1 a 4, Anexo I da NR-04), informados pelo proprietário em Empresa.
--
-- Pode rodar mais de uma vez: se já foi rodado neste banco, não faz nada.

do $migracao$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'organizations' and column_name = 'risk_grade') then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;
  execute $sql$

alter table public.organizations
  add column cnae text check (cnae is null or length(trim(cnae)) between 4 and 12),
  add column risk_grade smallint check (risk_grade between 1 and 4);

  $sql$;
end $migracao$;

select '0024: pronto no banco' as resultado
where exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'organizations' and column_name = 'risk_grade');
