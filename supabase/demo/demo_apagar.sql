-- EHS One · APAGA a empresa de demonstração "Metalúrgica Demonstração (DEMO)" e os 5 logins dela.
-- Não mexe em nenhuma outra empresa. Pode rodar quantas vezes quiser.
begin;
do $apagar$
declare
  org constant uuid := 'de000000-0000-4000-a000-000000000001';
  t record;
begin
  if exists (select 1 from public.organizations where id = org and name <> 'Metalúrgica Demonstração (DEMO)') then
    raise exception 'O código % não é da empresa de demonstração: nada foi apagado.', org;
  end if;
  -- Sem as travas (assinatura e revisão não se apagam no uso normal), só para as linhas da demo.
  perform set_config('session_replication_role', 'replica', true);
  for t in
    select c.table_name from information_schema.columns c
    join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
    where c.table_schema = 'public' and c.column_name = 'organization_id' and tb.table_type = 'BASE TABLE'
  loop
    execute format('delete from public.%I where organization_id = $1', t.table_name) using org;
  end loop;
  delete from public.organizations where id = org;
  perform set_config('session_replication_role', 'origin', true);
  delete from auth.users where id in ('de000000-0000-4000-a000-0000000000a1', 'de000000-0000-4000-a000-0000000000a2',
    'de000000-0000-4000-a000-0000000000a3', 'de000000-0000-4000-a000-0000000000a4', 'de000000-0000-4000-a000-0000000000a5');
end
$apagar$;
commit;
select 'Demo apagada' as resultado, (select count(*) from public.organizations where id = 'de000000-0000-4000-a000-000000000001') as empresas_demo_restantes;
