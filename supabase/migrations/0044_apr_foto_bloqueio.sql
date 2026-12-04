-- EHS One · 0044 · APR: foto de evidência do bloqueio (cadeado e etiqueta)
--
-- O que muda:
--   1. Fotos em evidencias/<empresa>/apr/<apr>/…: quem vê a APR (equipe, autor ou quem assina) vê a foto.
--   2. Só quem edita a APR (autor em rascunho, gestor, administrador) sobe foto nessa pasta.
--   3. Os caminhos das fotos ficam em blocos.energias.fotos (nenhuma tabela nova).
--
-- Precisa do 0043 rodado antes. Para desfazer: 0044_reverter.sql. Pode rodar mais de uma vez.

do $migracao$
begin
  if to_regprocedure('public.deliver_apr(uuid, boolean, boolean, text)') is null then
    raise exception 'Rode antes o 0043_apr_nova_versao.sql (e o 0042 antes dele).';
  end if;

  execute $sql$
    create or replace function public.can_read_evidence(p_name text)
    returns boolean language plpgsql stable security definer set search_path = public as $f$
    declare p text[]; org uuid; alvo uuid;
    begin
      p := storage.foldername(p_name);
      if coalesce(array_length(p, 1), 0) < 2 or p[1] !~* '^[0-9a-f-]{36}$' then return false; end if;
      org := p[1]::uuid;
      if not public.is_member(org) then return false; end if;
      if p[2] = 'recusas' then
        if coalesce(p[3], '') !~* '^[0-9a-f-]{36}$' then return false; end if;
        alvo := p[3]::uuid;
        return exists (select 1 from public.risk_refusals r where r.id = alvo and r.organization_id = org
                       and (r.reported_by = auth.uid() or public.can_treat_refusal(org, r.unit_id)));
      end if;
      if p[2] = 'apr' then
        if coalesce(p[3], '') !~* '^[0-9a-f-]{36}$' then return false; end if;
        alvo := p[3]::uuid;
        return exists (select 1 from public.aprs a where a.id = alvo and a.organization_id = org)
               and public.can_see_task(alvo, null);
      end if;
      if public.is_staff(org) then return true; end if;
      if p[2] = 'eventos' and coalesce(p[3], '') ~* '^[0-9a-f-]{36}$' then
        alvo := p[3]::uuid;
        return exists (select 1 from public.events e where e.id = alvo and e.organization_id = org
                       and e.reported_by = auth.uid());
      elsif p[2] = 'inspecoes' and coalesce(p[3], '') ~* '^[0-9a-f-]{36}$' then
        alvo := p[3]::uuid;
        return exists (select 1 from public.inspections i where i.id = alvo and i.organization_id = org)
               and public.can_see_inspection(alvo);
      elsif p[2] ~* '^[0-9a-f-]{36}$' then
        alvo := p[2]::uuid;
        return exists (select 1 from public.actions a where a.id = alvo and a.organization_id = org
                       and (public.owns_worker(a.responsible_id) or a.created_by = auth.uid()));
      end if;
      return false;
    end;
    $f$;

    create or replace function public.can_write_evidence(p_name text)
    returns boolean language plpgsql stable security definer set search_path = public as $f$
    declare p text[];
    begin
      p := storage.foldername(p_name);
      if coalesce(array_length(p, 1), 0) < 1 or p[1] !~* '^[0-9a-f-]{36}$' then return false; end if;
      if not public.is_member(p[1]::uuid) then return false; end if;
      if p[2] = 'apr' then
        if coalesce(p[3], '') !~* '^[0-9a-f-]{36}$' then return false; end if;
        return public.can_edit_apr(p[3]::uuid)
               and exists (select 1 from public.aprs a where a.id = p[3]::uuid and a.organization_id = p[1]::uuid);
      end if;
      return true;
    end;
    $f$;

    drop policy if exists evidencias_write on storage.objects;
    create policy evidencias_write on storage.objects for insert to authenticated
      with check (bucket_id = 'evidencias' and public.can_write_evidence(name));

    revoke all on function public.can_read_evidence(text), public.can_write_evidence(text) from public, anon;
    grant execute on function public.can_read_evidence(text), public.can_write_evidence(text) to authenticated;
  $sql$;
end $migracao$;

select '0044: pronto no banco' as resultado where to_regprocedure('public.can_write_evidence(text)') is not null;
