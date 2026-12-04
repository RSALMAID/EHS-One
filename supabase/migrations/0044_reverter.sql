-- EHS One · 0044 · DESFAZER (só se precisar voltar atrás)
--
-- Volta a leitura de fotos como no 0037 e a gravação como no 0008 (qualquer membro grava na pasta da
-- empresa). As fotos já enviadas continuam no bucket. Pode rodar mais de uma vez.

drop policy if exists evidencias_write on storage.objects;
create policy evidencias_write on storage.objects for insert to authenticated
  with check (bucket_id = 'evidencias' and public.is_member(((storage.foldername(name))[1])::uuid));
drop function if exists public.can_write_evidence(text);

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

select '0044 desfeito' as resultado where to_regprocedure('public.can_write_evidence(text)') is null;
