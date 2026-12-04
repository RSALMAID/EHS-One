-- EHS One · 0046 · PT: nova versão com assinaturas refeitas
--
-- O que muda:
--   1. Uma PT liberada ou encerrada pode ganhar nova versão (botão "Criar nova versão desta PT").
--      A nova versão é uma PT nova, com número próprio, ligada à anterior (previous_id) e com o
--      número da versão (version = 2, 3, …) e o motivo.
--   2. A nova versão copia o serviço, o tipo, a APR, o setor e o local. Começa como "solicitada",
--      com o checklist SEM respostas e a mesma equipe SEM assinaturas: todos assinam de novo e a
--      equipe de segurança libera de novo, como em qualquer PT.
--   3. A versão anterior fica guardada como estava, com as assinaturas dela. Se ainda estava liberada,
--      ela é encerrada com a observação "Substituída pela versão N".
--   4. Só a equipe de segurança (proprietário, administrador EHS, gestor) ou quem pediu a PT cria nova versão.
--   (A liberação continua como hoje: isto não é o "Passo 5".)
--
-- Precisa do 0045 rodado antes. Para desfazer: 0046_reverter.sql. Pode rodar mais de uma vez.

do $migracao$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'task_signatures' and column_name = 'superseded_apr_id') then
    raise exception 'Rode antes o 0045_apr_assinaturas_por_versao.sql.';
  end if;

  execute $sql$
    alter table public.work_permits
      add column if not exists previous_id uuid references public.work_permits(id) on delete set null,
      add column if not exists version integer not null default 1,
      add column if not exists version_reason text;
    create unique index if not exists work_permits_previous_idx on public.work_permits(previous_id)
      where previous_id is not null;

    create or replace function public.new_permit_version(p_id uuid, p_reason text, p_from timestamptz, p_until timestamptz)
    returns uuid language plpgsql security definer set search_path = public as $f$
    declare
      w public.work_permits;
      novo uuid;
      num integer;
    begin
      select * into w from public.work_permits where id = p_id for update;
      if not found then raise exception 'PT não encontrada.'; end if;
      if not (public.has_role(w.organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[])
              or w.requested_by = auth.uid()) then
        raise exception 'Sem permissão para criar nova versão desta PT.';
      end if;
      if w.status not in ('liberada', 'encerrada') then
        raise exception 'Só PT liberada ou encerrada ganha nova versão. Uma PT solicitada ainda pode ser ajustada.';
      end if;
      if exists (select 1 from public.work_permits x where x.previous_id = p_id) then
        raise exception 'Esta PT já tem uma versão mais nova.';
      end if;
      if length(trim(coalesce(p_reason, ''))) = 0 then raise exception 'Informe o motivo da nova versão.'; end if;
      if p_from is null or p_until is null or p_until <= p_from then
        raise exception 'Informe o início e o fim da nova versão (o fim depois do início).';
      end if;

      perform set_config('ehs.pt_rpc', '1', true);
      insert into public.work_permits (organization_id, kind, apr_id, sector_id, location, description,
                                       valid_from, valid_until, status, requested_by, front_id, form_version_id, extra,
                                       previous_id, version, version_reason)
      values (w.organization_id, w.kind, w.apr_id, w.sector_id, w.location, w.description,
              p_from, p_until, 'solicitada', auth.uid(), w.front_id, w.form_version_id, w.extra,
              p_id, w.version + 1, trim(p_reason))
      returning id, number into novo, num;

      -- Checklist sem respostas: as condições são conferidas de novo.
      insert into public.permit_checks (organization_id, permit_id, position, question)
      select organization_id, novo, position, question from public.permit_checks where permit_id = p_id;

      -- Mesma equipe, sem assinaturas: todos assinam a nova versão.
      insert into public.task_signatures (organization_id, permit_id, worker_id, role)
      select organization_id, novo, worker_id, role from public.task_signatures where permit_id = p_id
      on conflict do nothing;

      if w.status = 'liberada' then
        update public.work_permits
          set status = 'encerrada', closed_at = now(),
              closing_notes = concat_ws(' · ', nullif(trim(closing_notes), ''),
                                        'Substituída pela versão ' || (w.version + 1) || ' (PT-' || lpad(num::text, 4, '0') || ')')
          where id = p_id;
      end if;
      perform set_config('ehs.pt_rpc', '', true);
      return novo;
    end;
    $f$;
    -- Versão e ligação com a anterior só mudam pela função acima.
    create or replace function public.permit_version_guard()
    returns trigger language plpgsql security definer set search_path = public as $f$
    begin
      if coalesce(current_setting('ehs.pt_rpc', true), '') = '1' then return new; end if;
      if tg_op = 'INSERT' then
        new.previous_id := null; new.version := 1; new.version_reason := null;
      elsif (new.previous_id, new.version, new.version_reason) is distinct from (old.previous_id, old.version, old.version_reason) then
        raise exception 'A versão da PT só muda pelo botão "Criar nova versão".';
      end if;
      return new;
    end;
    $f$;
    drop trigger if exists work_permits_version_guard on public.work_permits;
    create trigger work_permits_version_guard before insert or update on public.work_permits
      for each row execute function public.permit_version_guard();
    revoke all on function public.permit_version_guard() from public, anon;

    revoke all on function public.new_permit_version(uuid, text, timestamptz, timestamptz) from public, anon;
    grant execute on function public.new_permit_version(uuid, text, timestamptz, timestamptz) to authenticated;
  $sql$;
end $migracao$;

select '0046: pronto no banco' as resultado
where to_regprocedure('public.new_permit_version(uuid, text, timestamptz, timestamptz)') is not null;
