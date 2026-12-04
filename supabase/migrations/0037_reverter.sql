-- EHS One · 0037 · DESFAZER (só se precisar voltar atrás)
--
-- Remove o que o 0037_recusa.sql criou. ATENÇÃO: apaga as recusas registradas, o histórico delas,
-- a lista de fotos (os arquivos no bucket ficam) e o texto de emergência da empresa.
-- Ordem segura: primeiro voltar o código (Vercel ou "Revert" no GitHub), depois rodar isto.
-- Pode rodar mais de uma vez.

drop table if exists public.risk_refusal_history;
drop table if exists public.risk_refusal_files;
drop table if exists public.risk_refusals;
drop function if exists public.refusal_action(uuid, text, jsonb);
drop function if exists public.refusal_reporter(uuid);
drop function if exists public.my_refusals(uuid);
drop function if exists public.submit_refusal(jsonb);
drop function if exists public.set_emergency_contact(uuid, text, text);
drop function if exists public.can_attach_refusal_file(uuid, text);
drop function if exists public.can_see_refusal(uuid, boolean);
drop function if exists public.can_treat_refusal(uuid, uuid);
drop function if exists public.risk_refusal_guard();
drop function if exists public.risk_refusal_registered();
drop function if exists public.risk_refusal_file_check();
alter table public.organizations drop column if exists emergency_notice, drop column if exists emergency_phone;

-- Leitura de fotos como era no 0035.
CREATE OR REPLACE FUNCTION public.can_read_evidence(p_name text)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare p text[]; org uuid; alvo uuid;
begin
  p := storage.foldername(p_name);
  if coalesce(array_length(p, 1), 0) < 2 or p[1] !~* '^[0-9a-f-]{36}$' then return false; end if;
  org := p[1]::uuid;
  if not public.is_member(org) then return false; end if;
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
$function$

;

select '0037 desfeito' as resultado where to_regclass('public.risk_refusals') is null;
