-- EHS One · 0039 · Logo da empresa (APR digital, Passo A)
--
-- O que muda:
--   1. organizations ganha logo_path (caminho do arquivo da logo).
--   2. Bucket privado "logos". Cada arquivo fica na pasta da empresa: <id da empresa>/logo-….
--      Qualquer membro da empresa vê a logo (ela aparece na APR, no PDF e na consulta).
--      Só proprietário e administrador de SSMA enviam ou apagam.
--   3. A função set_org_logo grava (ou limpa) o caminho. Só aceita arquivo da própria empresa.
--
-- Precisa do 0038 rodado antes. Para desfazer: 0039_reverter.sql. Pode rodar mais de uma vez.

do $migracao$
begin
  if to_regclass('public.apr_revisions') is null then
    raise exception 'Rode antes o 0038_apr_revisoes.sql (e o 0035, 0036 e 0037 antes dele).';
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'organizations' and column_name = 'logo_path') then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;

  execute $sql$
    alter table public.organizations add column logo_path text;

    insert into storage.buckets (id, name, public) values ('logos', 'logos', false)
      on conflict (id) do nothing;

    create policy logos_read on storage.objects for select to authenticated using (
      bucket_id = 'logos' and public.is_member(((storage.foldername(name))[1])::uuid));
    create policy logos_write on storage.objects for insert to authenticated with check (
      bucket_id = 'logos'
      and public.has_role(((storage.foldername(name))[1])::uuid, array['proprietario','admin_ehs']::public.member_role[]));
    create policy logos_delete on storage.objects for delete to authenticated using (
      bucket_id = 'logos'
      and public.has_role(((storage.foldername(name))[1])::uuid, array['proprietario','admin_ehs']::public.member_role[]));

    create function public.set_org_logo(p_org uuid, p_path text)
    returns void language plpgsql security definer set search_path = public as $f$
    begin
      if not public.has_role(p_org, array['proprietario','admin_ehs']::public.member_role[]) then
        raise exception 'Sem permissão para trocar a logo da empresa.';
      end if;
      if p_path is not null and (storage.foldername(p_path))[1] is distinct from p_org::text then
        raise exception 'O arquivo da logo precisa estar na pasta da própria empresa.';
      end if;
      update public.organizations set logo_path = p_path where id = p_org;
    end $f$;

    revoke all on function public.set_org_logo(uuid, text) from public, anon;
    grant execute on function public.set_org_logo(uuid, text) to authenticated;
  $sql$;
end $migracao$;

select '0039: pronto no banco' as resultado
where exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'organizations' and column_name = 'logo_path');
