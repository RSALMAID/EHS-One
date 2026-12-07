-- EHS One · APAGA a empresa de demonstração "Metalúrgica Demonstração (DEMO)" e os 5 logins dela.
-- Não mexe em nenhuma outra empresa. Pode rodar quantas vezes quiser.
begin;
do $apagar$
declare org constant uuid := 'de000000-0000-4000-a000-000000000001'; t record; falta int; passo int := 0;
begin
  if exists (select 1 from public.organizations where id = org and name <> 'Metalúrgica Demonstração (DEMO)') then
    raise exception 'O código % não é da empresa de demonstração: nada foi apagado.', org;
  end if;
  -- Desliga as travas (assinatura e revisão não se apagam no uso normal) só durante este SQL; religa no fim.
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and exists (select 1 from pg_trigger g where g.tgrelid = c.oid and not g.tgisinternal)
  loop execute format('alter table public.%I disable trigger user', t.relname); end loop;
  -- Apaga as linhas da demo; o que depende de outra tabela sai numa próxima volta.
  loop
    falta := 0; passo := passo + 1;
    for t in select c.table_name from information_schema.columns c
      join information_schema.tables tb on tb.table_schema = c.table_schema and tb.table_name = c.table_name
      where c.table_schema = 'public' and c.column_name = 'organization_id' and tb.table_type = 'BASE TABLE' and c.table_name <> 'organizations'
    loop
      begin
        execute format('delete from public.%I where organization_id = $1', t.table_name) using org;
      exception when foreign_key_violation then falta := falta + 1;
      end;
    end loop;
    exit when falta = 0;
    if passo > 20 then raise exception 'Não consegui apagar a demo: dependência entre tabelas.'; end if;
  end loop;
  delete from public.organizations where id = org;
  for t in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and exists (select 1 from pg_trigger g where g.tgrelid = c.oid and not g.tgisinternal)
  loop execute format('alter table public.%I enable trigger user', t.relname); end loop;
  delete from auth.users where id::text like 'de000000-0000-4000-a000-0000000000a_';
end
$apagar$;
commit;
select 'Demo apagada' as resultado, (select count(*) from public.organizations where id = 'de000000-0000-4000-a000-000000000001') as empresas_demo_restantes;
