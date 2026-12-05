-- EHS One · 0049 · PT: liberar e encerrar só pelo servidor (Passo 5)
--
-- O que muda:
--   1. issue_permit(pt): a única forma de liberar (emitir) uma PT. O servidor confere tudo na hora,
--      com o relógio dele:
--        • a PT está solicitada e o fim ainda não passou;
--        • checklist todo respondido e nenhum "Não";
--        • pelo menos um participante e todos assinaram;
--        • se a PT está ligada a uma APR, a APR está finalizada (e guarda qual versão dela valeu);
--        • quem libera: proprietário, administrador EHS ou quem tem a permissão "Emitir e liberar PT"
--          (na unidade do setor da PT ou em todas). Gestor sem essa permissão não libera mais.
--   2. close_permit(pt, cancelar, notas): encerra (PT liberada) ou cancela (solicitada ou liberada).
--      Pode quem já podia: proprietário, administrador EHS, gestor, quem liberou, ou quem pediu enquanto
--      a PT ainda está solicitada.
--   3. Trava no banco: situação, quem liberou, hora da liberação, hora do encerramento e versão da APR
--      não mudam por escrita direta, só pelas funções. PT liberada, encerrada ou cancelada não muda mais
--      (serviço, datas, local, checklist, equipe) e não pode ser apagada; para mudar, "Criar nova versão".
--   4. can_issue_permit(pt): diz à tela se a pessoa pode liberar.
--
-- Precisa do 0046 e do 0047 rodados antes. Para desfazer: 0049_reverter.sql. Pode rodar mais de uma vez.

do $migracao$
begin
  if to_regprocedure('public.new_permit_version(uuid, text, timestamptz, timestamptz)') is null then
    raise exception 'Rode antes o 0046_pt_nova_versao.sql.';
  end if;
  if to_regprocedure('public.can_finalize_apr(uuid)') is null then
    raise exception 'Rode antes o 0047_permissao_aprovar_apr.sql.';
  end if;

  execute $sql$
    alter table public.work_permits add column if not exists apr_revision integer;

    create or replace function public.pt_rpc_ativo()
    returns boolean language sql stable set search_path = public as $f$
      select coalesce(current_setting('ehs.pt_rpc', true), '') = '1';
    $f$;

    -- Quem pode liberar esta PT.
    create or replace function public.can_issue_permit(p_id uuid)
    returns boolean language sql stable security definer set search_path = public as $f$
      select exists (
        select 1 from public.work_permits w
        left join public.sectors s on s.id = w.sector_id
        where w.id = p_id and (
          public.has_role(w.organization_id, array['proprietario', 'admin_ehs']::public.member_role[])
          or public.has_capability(w.organization_id, 'emitir_pt', s.unit_id)));
    $f$;

    create or replace function public.issue_permit(p_id uuid)
    returns void language plpgsql security definer set search_path = public as $f$
    declare
      w public.work_permits;
      apr public.aprs;
    begin
      select * into w from public.work_permits where id = p_id for update;
      if not found or not public.is_member(w.organization_id) then raise exception 'PT não encontrada.'; end if;
      if not public.can_issue_permit(p_id) then
        raise exception 'Sem permissão para liberar PT. Quem libera: proprietário, administrador EHS ou quem tem a permissão "Emitir e liberar PT" (Administração › Permissões).';
      end if;
      if w.status <> 'solicitada' then raise exception 'Só PT solicitada pode ser liberada.'; end if;
      if w.valid_until <= now() then
        raise exception 'O fim desta PT já passou. Crie uma PT nova ou ajuste o fim antes de liberar.';
      end if;
      if exists (select 1 from public.permit_checks where permit_id = p_id and answer is null) then
        raise exception 'Responda todo o checklist antes de liberar.';
      end if;
      if exists (select 1 from public.permit_checks where permit_id = p_id and answer = 'nao') then
        raise exception 'Há itens do checklist com "Não". Corrija a condição antes de liberar.';
      end if;
      if not exists (select 1 from public.task_signatures where permit_id = p_id) then
        raise exception 'Inclua quem vai executar o serviço.';
      end if;
      if exists (select 1 from public.task_signatures where permit_id = p_id and signed_at is null) then
        raise exception 'Todos os participantes precisam assinar antes da liberação.';
      end if;
      if w.apr_id is not null then
        select * into apr from public.aprs where id = w.apr_id;
        if apr.id is null or apr.status <> 'aprovada' then
          raise exception 'A APR ligada a esta PT precisa estar finalizada (e não encerrada) para liberar.';
        end if;
      end if;

      perform set_config('ehs.pt_rpc', '1', true);
      update public.work_permits
        set status = 'liberada', issued_by = auth.uid(), issued_at = now(), apr_revision = apr.revision
        where id = p_id;
      perform set_config('ehs.pt_rpc', '', true);
    end $f$;

    create or replace function public.close_permit(p_id uuid, p_cancel boolean, p_notes text)
    returns void language plpgsql security definer set search_path = public as $f$
    declare
      w public.work_permits;
      pode boolean;
    begin
      select * into w from public.work_permits where id = p_id for update;
      if not found or not public.is_member(w.organization_id) then raise exception 'PT não encontrada.'; end if;
      pode := public.has_role(w.organization_id, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[])
              or public.can_issue_permit(p_id)
              or w.issued_by = auth.uid()
              or (w.requested_by = auth.uid() and w.status = 'solicitada');
      if not pode then raise exception 'Sem permissão para encerrar ou cancelar esta PT.'; end if;
      if coalesce(p_cancel, false) then
        if w.status not in ('solicitada', 'liberada') then raise exception 'Só PT solicitada ou liberada pode ser cancelada.'; end if;
      else
        if w.status <> 'liberada' then
          raise exception 'Só PT liberada pode ser encerrada. Uma PT ainda solicitada é cancelada.';
        end if;
      end if;
      perform set_config('ehs.pt_rpc', '1', true);
      update public.work_permits
        set status = case when coalesce(p_cancel, false) then 'cancelada'::public.permit_status else 'encerrada'::public.permit_status end,
            closed_at = now(), closing_notes = nullif(trim(coalesce(p_notes, '')), '')
        where id = p_id;
      perform set_config('ehs.pt_rpc', '', true);
    end $f$;

    -- Trava: situação e liberação só pelas funções; PT fora de "solicitada" não muda nem é apagada.
    create or replace function public.permit_status_guard()
    returns trigger language plpgsql security definer set search_path = public as $f$
    begin
      if public.pt_rpc_ativo() then
        return case when tg_op = 'DELETE' then old else new end;
      end if;
      if tg_op = 'INSERT' then
        new.status := 'solicitada'; new.issued_by := null; new.issued_at := null;
        new.closed_at := null; new.apr_revision := null;
        return new;
      end if;
      if tg_op = 'DELETE' then
        -- Sem usuário logado (manutenção no SQL Editor, empresa apagada): deixa passar.
        if auth.uid() is not null and old.status <> 'solicitada' then
          raise exception 'PT liberada, encerrada ou cancelada não pode ser apagada: ela é registro.';
        end if;
        return old;
      end if;
      if (new.status, new.issued_by, new.issued_at, new.closed_at, new.apr_revision)
         is distinct from (old.status, old.issued_by, old.issued_at, old.closed_at, old.apr_revision) then
        raise exception 'Liberar, encerrar ou cancelar a PT é feito pelos botões da tela.';
      end if;
      if old.status <> 'solicitada' then
        raise exception 'PT liberada, encerrada ou cancelada não muda. Para mudar, use "Criar nova versão".';
      end if;
      return new;
    end $f$;
    drop trigger if exists work_permits_status_guard on public.work_permits;
    create trigger work_permits_status_guard before insert or update or delete on public.work_permits
      for each row execute function public.permit_status_guard();

    -- Checklist e equipe só mudam enquanto a PT está solicitada (assinar continua pelo sign_task).
    create or replace function public.permit_child_guard()
    returns trigger language plpgsql security definer set search_path = public as $f$
    declare
      pid uuid;
      st public.permit_status;
    begin
      if public.pt_rpc_ativo() then
        return case when tg_op = 'DELETE' then old else new end;
      end if;
      if tg_op = 'DELETE' and auth.uid() is null then return old; end if;   -- manutenção sem usuário logado
      pid := case when tg_op = 'DELETE' then old.permit_id else new.permit_id end;
      if pid is null then return case when tg_op = 'DELETE' then old else new end; end if;
      select status into st from public.work_permits where id = pid;
      if st is not null and st <> 'solicitada' then
        if tg_table_name = 'task_signatures' and tg_op = 'UPDATE' then
          if old.signed_at is null and new.signed_at is not null
             and (new.permit_id, new.worker_id, new.role) is not distinct from (old.permit_id, old.worker_id, old.role) then
            return new;   -- assinatura atrasada de quem já estava na equipe
          end if;
        end if;
        raise exception 'PT liberada, encerrada ou cancelada não muda. Para mudar, use "Criar nova versão".';
      end if;
      return case when tg_op = 'DELETE' then old else new end;
    end $f$;
    drop trigger if exists permit_checks_status_guard on public.permit_checks;
    create trigger permit_checks_status_guard before insert or update or delete on public.permit_checks
      for each row execute function public.permit_child_guard();
    drop trigger if exists task_signatures_permit_guard on public.task_signatures;
    create trigger task_signatures_permit_guard before insert or update or delete on public.task_signatures
      for each row execute function public.permit_child_guard();

    -- A permissão "Emitir e liberar PT" já existe na tabela de permissões (0035): só passa a valer agora.
    revoke all on function public.pt_rpc_ativo(), public.permit_status_guard(), public.permit_child_guard() from public, anon;
    revoke all on function public.can_issue_permit(uuid), public.issue_permit(uuid), public.close_permit(uuid, boolean, text)
      from public, anon;
    grant execute on function public.pt_rpc_ativo(), public.can_issue_permit(uuid), public.issue_permit(uuid),
      public.close_permit(uuid, boolean, text) to authenticated;
  $sql$;
end $migracao$;

select '0049: pronto no banco' as resultado where to_regprocedure('public.issue_permit(uuid)') is not null;
