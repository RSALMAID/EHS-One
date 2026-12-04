-- EHS One · 0035 · DESFAZER (só se precisar voltar atrás)
--
-- Remove exatamente o que o 0035_frentes_modelos.sql criou e devolve a regra antiga de
-- leitura de fotos. ATENÇÃO: apaga as frentes, equipes de frente, permissões operacionais
-- e modelos versionados que tiverem sido cadastrados depois do 0035.
-- Ordem segura: primeiro voltar o código (Vercel ou "Revert" no GitHub), depois rodar isto.
-- Pode rodar mais de uma vez.

do $reverter$
declare t text;
begin
  if to_regclass('public.work_fronts') is null then
    raise notice '0035 não está aplicado: nada a desfazer.';
    return;
  end if;

  -- Fotos: volta à regra do 0008 (qualquer membro da empresa lê).
  drop policy if exists evidencias_read on storage.objects;
  create policy evidencias_read on storage.objects for select to authenticated
    using (bucket_id = 'evidencias' and public.is_member(((storage.foldername(name))[1])::uuid));

  foreach t in array array['aprs', 'work_permits', 'inspections', 'events', 'actions'] loop
    execute format('drop trigger if exists %1$s_front_link on public.%1$s;', t);
    execute format('drop trigger if exists %1$s_form_version on public.%1$s;', t);
  end loop;

  alter table public.aprs drop column if exists front_id, drop column if exists form_version_id, drop column if exists extra;
  alter table public.work_permits drop column if exists front_id, drop column if exists form_version_id, drop column if exists extra;
  alter table public.inspections drop column if exists front_id, drop column if exists form_version_id,
    drop column if exists extra, drop column if exists client_op_id, drop column if exists received_at;
  alter table public.events drop column if exists front_id, drop column if exists form_version_id,
    drop column if exists extra, drop column if exists client_op_id, drop column if exists received_at;
  alter table public.actions drop column if exists front_id;

  drop table if exists public.front_members;
  drop table if exists public.work_fronts;
  drop table if exists public.member_capabilities;
  drop table if exists public.form_definition_versions;
  drop table if exists public.form_definitions;

  drop function if exists public.front_requirements(uuid);
  drop function if exists public.can_read_evidence(text);
  drop function if exists public.clone_form_version(uuid, uuid, uuid, text);
  drop function if exists public.can_write_forms(uuid);
  drop function if exists public.can_manage_front(uuid, uuid);
  drop function if exists public.can_see_front(uuid);
  drop function if exists public.has_capability(uuid, text, uuid);
  drop function if exists public.front_same_org_check();
  drop function if exists public.work_front_guard();
  drop function if exists public.front_member_guard();
  drop function if exists public.front_link_check();
  drop function if exists public.form_version_guard();
  drop function if exists public.form_definition_guard();
  drop function if exists public.form_version_link_check();
  drop function if exists public.member_capability_guard();

  delete from public.organization_modules where module_code = 'frentes';
  delete from public.plan_modules where module_code = 'frentes';
  delete from public.modules where code = 'frentes';
end $reverter$;

select '0035 desfeito' as resultado where to_regclass('public.work_fronts') is null;
