-- EHS One · 0032 · Ajustes finais
-- 1. Relato pelo celular guarda a localização (GPS) quando o trabalhador permite.
-- 2. Saída de resíduo ganha o CDF (Certificado de Destinação Final), lançado quando o destinador emite.
--
-- Pode rodar mais de uma vez: se já foi rodado neste banco, não faz nada.

do $migracao$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'events' and column_name = 'latitude') then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;
  execute $sql$

alter table public.events
  add column latitude          numeric(9, 6) check (latitude between -90 and 90),
  add column longitude         numeric(9, 6) check (longitude between -180 and 180),
  add column location_accuracy integer check (location_accuracy >= 0),   -- precisão em metros
  add constraint events_coords_pair check ((latitude is null) = (longitude is null));

alter table public.waste_records
  add column cdf_number text,
  add column cdf_on     date;

  $sql$;
end $migracao$;

select '0032: pronto no banco' as resultado
where exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'events' and column_name = 'latitude');
