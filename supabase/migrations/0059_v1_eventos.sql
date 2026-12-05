-- EHS One · 0059 · V1 comercial, Etapa 10: Eventos e desvios
-- 1. Classificação na matriz da empresa (3x3, 4x4 ou 5x5), gravada no evento.
-- 2. Situação muda só pelos botões: em análise, em investigação, concluído, cancelado (motivo) e reaberto (motivo).
--    Acidente e incidente só concluem com investigação concluída, causa raiz e todas as ações concluídas.
--    Concluído ou cancelado fica travado.
-- 3. Prazo de investigação conforme o tipo e a gravidade.
-- 4. Ligação com PT, APR e risco do PGR.
-- 5. LGPD básico: sem dados médicos e sem CAT (natureza da lesão, parte do corpo e CAT deixam de ser lidos e gravados);
--    quem relatou não aparece para a gestão (nem no histórico) quando pediu sigilo.
-- Não apaga dados. Pode rodar mais de uma vez. Precisa do 0058 rodado antes.
begin;
set local client_min_messages = warning;
do $guarda$
begin
  if to_regprocedure('public.encerrar_pt(uuid, jsonb, text, text)') is null then raise exception 'Rode antes o 0058_v1_pt.sql.'; end if;
end
$guarda$;

alter table public.events
  add column if not exists matrix_size smallint,
  add column if not exists permit_id uuid references public.work_permits(id) on delete set null,
  add column if not exists apr_id uuid references public.aprs(id) on delete set null,
  add column if not exists risk_id uuid references public.risks(id) on delete set null,
  add column if not exists investigation_due date,
  add column if not exists concluded_by uuid references auth.users(id) on delete set null,
  add column if not exists closing_notes text,
  add column if not exists cancel_reason text,
  add column if not exists reopened_at timestamptz,
  add column if not exists reopened_by uuid references auth.users(id) on delete set null,
  add column if not exists reopen_reason text;

create or replace function public.evento_rpc_ativo() returns boolean language sql stable as $$
  select coalesce(current_setting('ehs.evento_rpc', true), '') = '1';
$$;

-- Prazo de investigação (dias): acidente com afastamento ou gravidade máxima 7; acidentes, incidente e ambiental 15; demais 30
create or replace function public.evento_prazo_dias(p_kind text, p_sev integer, p_size integer) returns integer
language sql immutable as $$
  select case when p_kind = 'acidente_com_afastamento' or (p_sev is not null and p_sev >= coalesce(p_size, 5)) then 7
              when p_kind in ('acidente_sem_afastamento', 'primeiros_socorros', 'incidente', 'ambiental') then 15
              else 30 end;
$$;

-- Tipos que exigem investigação, causa raiz e ações concluídas
create or replace function public.evento_investiga(p_kind text) returns boolean language sql immutable as $$
  select p_kind in ('acidente_com_afastamento', 'acidente_sem_afastamento', 'primeiros_socorros', 'incidente');
$$;

update public.events set matrix_size = 5 where matrix_size is null;
update public.events set investigation_due = (received_at at time zone 'America/Sao_Paulo')::date
    + public.evento_prazo_dias(kind::text, severity, matrix_size)
  where investigation_due is null;

-- Regras do evento (gravadas pelo banco)
create or replace function public.events_fluxo_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare o uuid; tam smallint;
begin
  if tg_op = 'INSERT' then
    select size into tam from public.risk_matrices where organization_id = new.organization_id;
    new.matrix_size := coalesce(tam, 5);
    new.status := 'relatado'; new.closed_at := null; new.concluded_by := null; new.closing_notes := null;
    new.cancel_reason := null; new.reopened_at := null; new.reopened_by := null; new.reopen_reason := null;
  elsif not public.evento_rpc_ativo() then
    if old.status::text in ('concluido', 'cancelado') and auth.uid() is not null then
      raise exception 'Evento concluído ou cancelado não muda. Para mudar, reabra o evento.';
    end if;
    if (new.status, new.closed_at, new.concluded_by, new.closing_notes, new.cancel_reason, new.reopened_at, new.reopened_by,
        new.reopen_reason, new.matrix_size)
       is distinct from (old.status, old.closed_at, old.concluded_by, old.closing_notes, old.cancel_reason, old.reopened_at,
        old.reopened_by, old.reopen_reason, old.matrix_size) and auth.uid() is not null then
      raise exception 'A situação do evento muda pelos botões da tela (analisar, investigar, concluir, cancelar ou reabrir).';
    end if;
  end if;
  -- sem dados médicos e sem CAT
  if tg_op = 'INSERT' then
    new.injury_nature := null; new.body_part := null; new.cat_number := null;
  elsif auth.uid() is not null then
    new.injury_nature := old.injury_nature; new.body_part := old.body_part; new.cat_number := old.cat_number;
  end if;
  if new.severity > new.matrix_size or new.probability > new.matrix_size then
    raise exception 'A matriz deste evento vai até %: escolha severidade e probabilidade de 1 a %.', new.matrix_size, new.matrix_size;
  end if;
  if new.permit_id is not null then
    select organization_id into o from public.work_permits where id = new.permit_id;
    if o is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
  end if;
  if new.apr_id is not null then
    select organization_id into o from public.aprs where id = new.apr_id;
    if o is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
  end if;
  if new.risk_id is not null then
    select organization_id into o from public.risks where id = new.risk_id;
    if o is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
  end if;
  if new.status::text not in ('concluido', 'cancelado') then
    new.investigation_due := (coalesce(new.received_at, now()) at time zone 'America/Sao_Paulo')::date
      + public.evento_prazo_dias(new.kind::text, new.severity, new.matrix_size);
  end if;
  return new;
end $$;
drop trigger if exists events_fluxo_guard on public.events;
create trigger events_fluxo_guard before insert or update on public.events for each row execute function public.events_fluxo_guard();

-- Investigação, causas e fotos travam com o evento concluído ou cancelado
create or replace function public.event_child_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare st text;
begin
  if public.evento_rpc_ativo() or auth.uid() is null then return case when tg_op = 'DELETE' then old else new end; end if;
  select status::text into st from public.events where id = case when tg_op = 'DELETE' then old.event_id else new.event_id end;
  if st in ('concluido', 'cancelado') then
    raise exception 'Evento concluído ou cancelado não muda. Para mudar, reabra o evento.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
do $t$
declare t text;
begin
  foreach t in array array['event_investigations', 'event_causes', 'event_files'] loop
    execute format('drop trigger if exists %1$s_fluxo on public.%1$s', t);
    execute format('create trigger %1$s_fluxo before insert or update or delete on public.%1$s for each row execute function public.event_child_guard()', t);
  end loop;
end
$t$;

-- Gestão do evento: proprietário, Profissional EHS e gestor
create or replace function public.evento_gestao(p_org uuid) returns boolean language sql stable security definer set search_path = public as $$
  select public.has_role(p_org, array['proprietario', 'admin_ehs', 'gestor']::public.member_role[]);
$$;

create or replace function public.evento_mudar(p_id uuid, p_de text[], p_para text) returns public.events
language plpgsql security definer set search_path = public as $$
declare e public.events;
begin
  select * into e from public.events where id = p_id for update;
  if not found or not public.evento_gestao(e.organization_id) then raise exception 'Sem permissão para mudar este evento.'; end if;
  if not (e.status::text = any (p_de)) then raise exception 'Este evento não pode ir para essa situação agora.'; end if;
  return e;
end $$;

create or replace function public.analisar_evento(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.evento_mudar(p_id, array['relatado'], 'em_analise');
  perform set_config('ehs.evento_rpc', '1', true);
  update public.events set status = 'em_analise' where id = p_id;
  perform set_config('ehs.evento_rpc', '', true);
end $$;

create or replace function public.investigar_evento(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e public.events;
begin
  e := public.evento_mudar(p_id, array['relatado', 'em_analise'], 'em_investigacao');
  perform set_config('ehs.evento_rpc', '1', true);
  update public.events set status = 'em_investigacao' where id = p_id;
  insert into public.event_investigations (event_id, organization_id) values (p_id, e.organization_id) on conflict (event_id) do nothing;
  perform set_config('ehs.evento_rpc', '', true);
end $$;

-- O que falta para concluir (texto vazio = pode)
create or replace function public.evento_falta_concluir(p_id uuid, p_notes text default null) returns text
language plpgsql stable security definer set search_path = public as $$
declare e public.events;
begin
  select * into e from public.events where id = p_id;
  if e.severity is null or e.probability is null then
    return 'Classifique o evento na matriz (severidade e probabilidade) antes de concluir.';
  end if;
  if public.evento_investiga(e.kind::text) then
    if not exists (select 1 from public.event_investigations where event_id = p_id and concluded_at is not null) then
      return 'Conclua a investigação antes de concluir o evento.';
    end if;
    if not exists (select 1 from public.event_causes where event_id = p_id and is_root) then
      return 'Marque pelo menos uma causa raiz na investigação.';
    end if;
    if e.kind::text <> 'incidente' and e.injured_worker_id is null then return 'Informe o acidentado.'; end if;
    if not exists (select 1 from public.actions where origin = 'ocorrencia' and origin_ref = p_id and status::text <> 'cancelada') then
      return 'Crie pelo menos uma ação para tratar a causa raiz.';
    end if;
    if exists (select 1 from public.actions where origin = 'ocorrencia' and origin_ref = p_id
               and status::text not in ('concluida', 'cancelada')) then
      return 'Ainda há ações abertas: acidente e incidente só são concluídos com todas as ações concluídas.';
    end if;
  elsif length(trim(coalesce(p_notes, e.immediate_action, ''))) < 3 then
    return 'Escreva como foi tratado (ação imediata ou observação de conclusão).';
  end if;
  return '';
end $$;

create or replace function public.concluir_evento(p_id uuid, p_notes text default null) returns void
language plpgsql security definer set search_path = public as $$
declare falta text;
begin
  perform public.evento_mudar(p_id, array['relatado', 'em_analise', 'em_investigacao'], 'concluido');
  falta := public.evento_falta_concluir(p_id, p_notes);
  if falta <> '' then raise exception '%', falta; end if;
  perform set_config('ehs.evento_rpc', '1', true);
  update public.events set status = 'concluido', closed_at = now(), concluded_by = auth.uid(),
    closing_notes = nullif(trim(coalesce(p_notes, '')), '') where id = p_id;
  perform set_config('ehs.evento_rpc', '', true);
end $$;

create or replace function public.cancelar_evento(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.evento_mudar(p_id, array['relatado', 'em_analise', 'em_investigacao'], 'cancelado');
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo do cancelamento.'; end if;
  perform set_config('ehs.evento_rpc', '1', true);
  update public.events set status = 'cancelado', closed_at = now(), concluded_by = auth.uid(), cancel_reason = trim(p_motivo)
  where id = p_id;
  perform set_config('ehs.evento_rpc', '', true);
end $$;

-- Reabrir: só proprietário e Profissional EHS, com motivo
create or replace function public.reabrir_evento(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare e public.events;
begin
  select * into e from public.events where id = p_id for update;
  if not found or not public.has_role(e.organization_id, array['proprietario', 'admin_ehs']::public.member_role[]) then
    raise exception 'Sem permissão para reabrir. Quem reabre: proprietário ou Profissional EHS.';
  end if;
  if e.status::text not in ('concluido', 'cancelado') then raise exception 'Só evento concluído ou cancelado pode ser reaberto.'; end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo da reabertura.'; end if;
  perform set_config('ehs.evento_rpc', '1', true);
  update public.events set
    status = case when exists (select 1 from public.event_investigations where event_id = p_id) then 'em_investigacao' else 'em_analise' end::public.event_status,
    closed_at = null, concluded_by = null, cancel_reason = null,
    reopened_at = now(), reopened_by = auth.uid(), reopen_reason = trim(p_motivo)
  where id = p_id;
  update public.event_investigations set concluded_at = null where event_id = p_id;
  perform set_config('ehs.evento_rpc', '', true);
end $$;

-- Quem relatou: a gestão vê o nome só quando a pessoa não pediu sigilo
create or replace function public.evento_relator(p_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select case when e.reported_by = auth.uid() then 'Você'
              when e.hide_reporter then 'Não identificado (pediu sigilo)'
              when not public.is_staff(e.organization_id) then null
              else coalesce((select w.full_name from public.workers w where w.organization_id = e.organization_id and w.user_id = e.reported_by limit 1),
                            'Usuário do sistema') end
  from public.events e where e.id = p_id and (public.is_staff(e.organization_id) or e.reported_by = auth.uid());
$$;

-- Meus relatos (Meu EHS), sem expor a coluna de quem relatou
create or replace function public.meus_relatos(p_org uuid)
returns table (id uuid, number integer, kind text, status text, occurred_at timestamptz)
language sql stable security definer set search_path = public as $$
  select e.id, e.number, e.kind::text, e.status::text, e.occurred_at from public.events e
  where e.organization_id = p_org and e.reported_by = auth.uid() and public.is_member(p_org)
  order by e.occurred_at desc limit 50;
$$;

-- Quem relatou pode anexar foto ao próprio relato (consulta pelo banco, sem ler a coluna de quem relatou)
create or replace function public.evento_meu(p_id uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.events where id = p_id and reported_by = auth.uid());
$$;
drop policy if exists event_files_insert on public.event_files;
create policy event_files_insert on public.event_files for insert
  with check (public.is_staff(organization_id) or public.evento_meu(event_id));

-- Colunas: quem relatou, lesão e CAT não são lidos pela API; a situação só muda pelas funções acima
do $g$
declare l text; li text; lu text;
begin
  revoke select, insert, update on public.events from authenticated;
  select string_agg(quote_ident(column_name), ', ') into l from information_schema.columns
    where table_schema = 'public' and table_name = 'events' and column_name not in ('reported_by', 'injury_nature', 'body_part', 'cat_number');
  select string_agg(quote_ident(column_name), ', ') into li from information_schema.columns
    where table_schema = 'public' and table_name = 'events' and is_generated = 'NEVER'
      and column_name not in ('injury_nature', 'body_part', 'cat_number');
  select string_agg(quote_ident(column_name), ', ') into lu from information_schema.columns
    where table_schema = 'public' and table_name = 'events' and is_generated = 'NEVER'
      and column_name not in ('id', 'organization_id', 'number', 'reported_by', 'injury_nature', 'body_part', 'cat_number');
  execute format('grant select (%s) on public.events to authenticated', l);
  execute format('grant insert (%s) on public.events to authenticated', li);
  execute format('grant update (%s) on public.events to authenticated', lu);
  revoke select on public.event_files from authenticated;
  select string_agg(quote_ident(column_name), ', ') into l from information_schema.columns
    where table_schema = 'public' and table_name = 'event_files' and column_name <> 'created_by';
  execute format('grant select (%s) on public.event_files to authenticated', l);
end
$g$;

-- Histórico: sem quem relatou (quando pediu sigilo) e sem dados de lesão/CAT
create or replace function public.audit_row() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  rec jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  velho jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  novo jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  chave text := coalesce(tg_argv[0], 'id');
  org uuid; rid uuid; quem uuid := auth.uid(); sigilo boolean := false;
begin
  org := coalesce((rec->>'organization_id')::uuid, case when tg_table_name = 'organizations' then (rec->>'id')::uuid end);
  if org is null then return null; end if;
  if position(',' in chave) > 0 then
    rid := md5(tg_table_name || ':' || (select string_agg(coalesce(rec->>k, ''), '|') from unnest(string_to_array(chave, ',')) k))::uuid;
  else
    rid := coalesce((rec->>chave)::uuid, md5(rec::text)::uuid);
  end if;
  if tg_table_name = 'workers' then
    if velho ? 'cpf' then velho := jsonb_set(velho, '{cpf}', to_jsonb(public.mascarar_cpf(velho->>'cpf'))); end if;
    if novo ? 'cpf' then novo := jsonb_set(novo, '{cpf}', to_jsonb(public.mascarar_cpf(novo->>'cpf'))); end if;
  elsif tg_table_name = 'events' then
    sigilo := coalesce((rec->>'hide_reporter')::boolean, false);
    velho := velho - 'injury_nature' - 'body_part' - 'cat_number';
    novo := novo - 'injury_nature' - 'body_part' - 'cat_number';
    if sigilo then
      velho := velho - 'reported_by'; novo := novo - 'reported_by';
      if quem = (rec->>'reported_by')::uuid then quem := null; end if;
    end if;
  elsif tg_table_name = 'event_files' then
    select hide_reporter and reported_by = (rec->>'created_by')::uuid into sigilo from public.events where id = (rec->>'event_id')::uuid;
    if coalesce(sigilo, false) then
      velho := velho - 'created_by'; novo := novo - 'created_by';
      if quem = (rec->>'created_by')::uuid then quem := null; end if;
    end if;
  end if;
  insert into public.audit_log (organization_id, table_name, record_id, operation, old_data, new_data, justification, changed_by)
  values (org, tg_table_name, rid, tg_op, velho, novo, nullif(current_setting('ehs.justification', true), ''), quem);
  return null;
end $$;

revoke all on function public.evento_mudar(uuid, text[], text) from public, anon, authenticated;
revoke all on function public.analisar_evento(uuid), public.investigar_evento(uuid), public.evento_falta_concluir(uuid, text),
  public.concluir_evento(uuid, text), public.cancelar_evento(uuid, text), public.reabrir_evento(uuid, text),
  public.evento_relator(uuid), public.meus_relatos(uuid), public.evento_gestao(uuid), public.evento_meu(uuid) from public, anon;
grant execute on function public.analisar_evento(uuid), public.investigar_evento(uuid), public.evento_falta_concluir(uuid, text),
  public.concluir_evento(uuid, text), public.cancelar_evento(uuid, text), public.reabrir_evento(uuid, text),
  public.evento_relator(uuid), public.meus_relatos(uuid), public.evento_gestao(uuid), public.evento_meu(uuid), public.evento_rpc_ativo(),
  public.evento_prazo_dias(text, integer, integer), public.evento_investiga(text) to authenticated;

notify pgrst, 'reload schema';
commit;
