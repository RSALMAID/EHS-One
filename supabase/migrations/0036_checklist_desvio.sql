-- EHS One · 0036 · Checklist com desvio vinculado (Passo 2)
--
-- O que muda:
--   1. Itens do checklist ganham três marcas: aceita "Não se aplica" (allow_na), item crítico
--      (critical) e foto obrigatória no "Não" (photo_required). A resposta guarda uma cópia
--      dessas marcas, para o histórico não mudar se o modelo mudar.
--   2. "Não se aplica" exige justificativa (na_reason) e só vale em item que aceita.
--   3. Ao concluir, cada "Não" gera UM desvio de segurança ligado ao item (event_id). Reenviar
--      ou concluir de novo não cria outro. A ação corretiva nasce no tratamento do desvio
--      (tela do evento), não mais direto da inspeção. Inspeções antigas não mudam.
--   4. Resultado calculado no banco (inspection_result): percentual = Sim ÷ (Sim + Não),
--      "Sem itens aplicáveis" quando tudo é N/A, e falha crítica à parte.
--   5. Evento: o relato original fica guardado e não muda (reported_kind, reported_description,
--      reported_risk_type); a classificação da equipe fica em validated_*, com autor, data e,
--      se o tipo mudar, motivo.
--   6. Envio único do celular (submit_inspection): cria a inspeção, as respostas e, se pedido,
--      conclui, tudo ou nada. O id vem do aparelho: reenviar devolve a mesma inspeção.
--
--   7. Corrige a numeração automática (I-, E-, APR-, PT-...) quando quem cria não vê os registros dos
--      outros (trabalhador, terceiro): antes podia repetir número e falhar.
--
-- Precisa do 0035 rodado antes. Só acrescenta colunas e troca a função conclude_inspection.
-- Para desfazer: 0036_reverter.sql. Pode rodar mais de uma vez.

do $migracao$
begin
  if to_regclass('public.work_fronts') is null then
    raise exception 'Rode antes o 0035_frentes_modelos.sql.';
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'events' and column_name = 'reported_kind') then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;
  execute $sql$

/* ======================= 1 e 2. Itens e respostas ======================= */

alter table public.checklist_items
  add column allow_na boolean not null default true,
  add column critical boolean not null default false,
  add column photo_required boolean not null default false;

alter table public.inspection_answers
  add column allow_na boolean not null default true,
  add column critical boolean not null default false,
  add column photo_required boolean not null default false,
  add column na_reason text,
  add column event_id uuid references public.events(id) on delete set null;
create unique index inspection_answers_event_idx on public.inspection_answers(event_id) where event_id is not null;

-- Ao criar a resposta, copia as marcas do item do modelo.
create or replace function public.inspection_answer_copy_item()
returns trigger language plpgsql security definer set search_path = public as $f$
declare it record;
begin
  if new.item_id is not null then
    select allow_na, critical, photo_required into it from public.checklist_items where id = new.item_id;
    if found then
      new.allow_na := it.allow_na; new.critical := it.critical; new.photo_required := it.photo_required;
    end if;
  end if;
  return new;
end;
$f$;
create trigger inspection_answers_copy_item before insert on public.inspection_answers
  for each row execute function public.inspection_answer_copy_item();

-- As marcas copiadas não mudam depois (só o modelo muda).
create or replace function public.inspection_answer_flags_lock()
returns trigger language plpgsql security definer set search_path = public as $f$
begin
  new.allow_na := old.allow_na; new.critical := old.critical; new.photo_required := old.photo_required;
  if new.answer is distinct from 'na' then new.na_reason := null; end if;
  if old.event_id is not null and new.event_id is distinct from old.event_id then
    raise exception 'O desvio ligado a este item não muda.';
  end if;
  return new;
end;
$f$;
create trigger inspection_answers_flags_lock before update on public.inspection_answers
  for each row execute function public.inspection_answer_flags_lock();

-- O bloqueio de inspeção assinada (0020) passa a considerar também a justificativa do N/A.
create or replace function public.inspection_signed_lock()
returns trigger language plpgsql security definer set search_path = public as $f$
declare insp uuid; org uuid;
begin
  if tg_table_name = 'inspections' then insp := old.id; org := old.organization_id;
  else insp := old.inspection_id; org := old.organization_id; end if;
  if not exists (select 1 from public.organizations where id = org) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_table_name = 'inspection_answers' and tg_op = 'UPDATE' then
    if (new.answer, new.comment, new.photo_path, new.question, new.na_reason)
       is not distinct from (old.answer, old.comment, old.photo_path, old.question, old.na_reason) then
      return new; -- só o vínculo com ação ou desvio mudou
    end if;
  end if;
  if exists (select 1 from public.inspection_signatures s where s.inspection_id = insp) then
    raise exception 'Inspeção assinada: não pode mais ser alterada nem excluída.';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$f$;

/* ======================= Correção: numeração ======================= */
-- Defeito que já existia: o número (I-0001, APR-0001...) era calculado com a visão de quem
-- cria. Um trabalhador ou terceiro, que só vê os próprios registros, recebia um número já
-- usado por outra pessoa e o cadastro falhava. A função passa a enxergar a empresa inteira
-- (só lê o maior número; não expõe nenhum dado).
create or replace function public.next_doc_number()
returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if new.number is null then
    perform pg_advisory_xact_lock(hashtext(tg_table_name || new.organization_id::text));
    execute format('select coalesce(max(number), 0) + 1 from public.%I where organization_id = $1', tg_table_name)
      into new.number using new.organization_id;
  end if;
  return new;
end;
$f$;

create or replace function public.next_event_number()
returns trigger language plpgsql security definer set search_path = public as $f$
begin
  if new.number is null then
    perform pg_advisory_xact_lock(hashtext('event' || new.organization_id::text));
    select coalesce(max(number), 0) + 1 into new.number
    from public.events where organization_id = new.organization_id;
  end if;
  return new;
end;
$f$;
revoke all on function public.next_doc_number(), public.next_event_number() from public, anon;

/* ======================= 5. Evento: relato x validação ======================= */

alter table public.events
  add column reported_kind public.event_kind,
  add column reported_description text,
  add column reported_risk_type public.risk_type,
  add column origin text not null default 'campo' check (origin in ('campo', 'checklist', 'recusa')),
  add column inspection_id uuid references public.inspections(id) on delete set null,
  add column inspection_answer_id uuid references public.inspection_answers(id) on delete set null,
  add column equipment_tag text,
  add column reporter_contractor_id uuid references public.contractors(id) on delete set null,
  add column executor_contractor_id uuid references public.contractors(id) on delete set null,
  add column validated_kind public.event_kind,
  add column validated_risk_type public.risk_type,
  add column validated_severity smallint check (validated_severity between 1 and 5),
  add column validated_probability smallint check (validated_probability between 1 and 5),
  add column validation_reason text,
  add column validated_by uuid references auth.users(id),
  add column validated_at timestamptz;
create unique index events_inspection_answer_idx on public.events(inspection_answer_id) where inspection_answer_id is not null;
create index events_inspection_idx on public.events(inspection_id) where inspection_id is not null;

-- Eventos que já existiam: o relato guardado é o texto atual (o original pode estar só no audit_log).
update public.events
   set reported_kind = kind, reported_description = description, reported_risk_type = risk_type;
alter table public.events alter column reported_kind set not null, alter column reported_description set not null;

create or replace function public.events_relato_guard()
returns trigger language plpgsql security definer set search_path = public as $f$
declare o uuid;
begin
  if tg_op = 'INSERT' then
    new.reported_kind := new.kind;
    new.reported_description := new.description;
    new.reported_risk_type := new.risk_type;
    new.validated_kind := null; new.validated_risk_type := null; new.validated_severity := null;
    new.validated_probability := null; new.validated_by := null; new.validated_at := null; new.validation_reason := null;
    if new.reporter_contractor_id is null and new.reported_by is not null then
      select contractor_id into new.reporter_contractor_id from public.memberships
       where organization_id = new.organization_id and user_id = new.reported_by;
      if new.reporter_contractor_id is null then
        select contractor_id into new.reporter_contractor_id from public.workers
         where organization_id = new.organization_id and user_id = new.reported_by and contractor_id is not null limit 1;
      end if;
    end if;
    if new.executor_contractor_id is null and new.front_id is not null then
      select contractor_id into new.executor_contractor_id from public.work_fronts where id = new.front_id;
    end if;
  else
    -- O relato não muda.
    new.reported_kind := old.reported_kind; new.reported_description := old.reported_description;
    new.reported_risk_type := old.reported_risk_type; new.reported_by := old.reported_by;
    new.origin := old.origin; new.inspection_id := old.inspection_id; new.inspection_answer_id := old.inspection_answer_id;
    new.reporter_contractor_id := old.reporter_contractor_id; new.client_op_id := old.client_op_id;
    -- Classificação mexida pela equipe = validação registrada (quem, quando e, se mudou o tipo, por quê).
    if auth.uid() is not null and public.is_staff(new.organization_id) and (
         (new.kind, new.risk_type, new.severity, new.probability)
           is distinct from (old.kind, old.risk_type, old.severity, old.probability)
         or (new.status = 'concluido' and old.status <> 'concluido')
         or new.validation_reason is distinct from old.validation_reason) then
      if new.kind <> new.reported_kind and length(trim(coalesce(new.validation_reason, ''))) = 0 then
        raise exception 'O tipo validado é diferente do informado no relato: escreva o motivo da alteração.';
      end if;
      new.validated_kind := new.kind; new.validated_risk_type := new.risk_type;
      new.validated_severity := new.severity; new.validated_probability := new.probability;
      new.validated_by := auth.uid(); new.validated_at := now();
    else
      new.validated_kind := old.validated_kind; new.validated_risk_type := old.validated_risk_type;
      new.validated_severity := old.validated_severity; new.validated_probability := old.validated_probability;
      new.validated_by := old.validated_by; new.validated_at := old.validated_at;
    end if;
  end if;
  if new.executor_contractor_id is not null then
    select organization_id into o from public.contractors where id = new.executor_contractor_id;
    if o is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
  end if;
  if new.inspection_id is not null and tg_op = 'INSERT' then
    select organization_id into o from public.inspections where id = new.inspection_id;
    if o is distinct from new.organization_id then raise exception 'registro de outra empresa'; end if;
  end if;
  return new;
end;
$f$;
create trigger events_relato_guard before insert or update on public.events
  for each row execute function public.events_relato_guard();

/* ======================= 3 e 4. Conclusão e resultado ======================= */

create or replace function public.conclude_inspection(p_id uuid)
returns integer language plpgsql security definer set search_path = public as $f$
declare
  insp record;
  faltam integer;
  lista text;
  r record;
  ev uuid;
  n integer := 0;
begin
  -- Já concluída (reenvio do celular ou duplo clique): nada a fazer, para quem pode ver.
  if public.can_see_inspection(p_id)
     and exists (select 1 from public.inspections where id = p_id and status = 'concluida') then
    return 0;
  end if;
  if not public.can_edit_inspection(p_id) then
    raise exception 'Sem permissão para concluir esta inspeção.';
  end if;
  select i.*, t.name as modelo into insp
  from public.inspections i join public.checklist_templates t on t.id = i.template_id
  where i.id = p_id for update of i;
  if insp.status = 'concluida' then return 0; end if;

  select count(*) into faltam from public.inspection_answers where inspection_id = p_id and answer is null;
  if faltam > 0 then
    raise exception 'Responda todas as perguntas antes de concluir (faltam %).', faltam;
  end if;
  select string_agg((position)::text, ', ' order by position) into lista from public.inspection_answers
   where inspection_id = p_id and answer = 'na' and not allow_na;
  if lista is not null then
    raise exception 'O(s) item(ns) % não aceita(m) "Não se aplica".', lista;
  end if;
  select string_agg((position)::text, ', ' order by position) into lista from public.inspection_answers
   where inspection_id = p_id and answer = 'na' and coalesce(trim(na_reason), '') = '';
  if lista is not null then
    raise exception 'Justifique o "Não se aplica" do(s) item(ns) %.', lista;
  end if;
  select string_agg((position)::text, ', ' order by position) into lista from public.inspection_answers
   where inspection_id = p_id and answer = 'nao_conforme' and coalesce(trim(comment), '') = '';
  if lista is not null then
    raise exception 'Descreva a condição observada em cada "Não" (item(ns) %).', lista;
  end if;
  select string_agg((position)::text, ', ' order by position) into lista from public.inspection_answers
   where inspection_id = p_id and answer = 'nao_conforme' and photo_required and photo_path is null;
  if lista is not null then
    raise exception 'O(s) item(ns) % exige(m) foto quando a resposta é "Não".', lista;
  end if;

  -- Um desvio por "Não" ainda sem desvio. O índice único em events.inspection_answer_id impede o segundo.
  -- "Não" de antes do 0036 que já virou ação (action_id) não gera desvio ao reconcluir.
  for r in
    select a.* from public.inspection_answers a
    where a.inspection_id = p_id and a.answer = 'nao_conforme' and a.event_id is null and a.action_id is null
    order by a.position
  loop
    insert into public.events (organization_id, kind, status, occurred_at, sector_id, location, description,
                               reported_by, origin, inspection_id, inspection_answer_id, equipment_tag, front_id)
    values (insp.organization_id, 'desvio_seguranca', 'relatado',
            (insp.inspected_on + coalesce(insp.inspected_at, time '12:00')) at time zone 'America/Sao_Paulo',
            insp.sector_id, insp.location,
            format('Checklist %s · %s, item %s: %s · Condição observada: %s',
                   'I-' || lpad(insp.number::text, 4, '0'), insp.modelo, r.position, r.question, r.comment),
            insp.created_by, 'checklist', p_id, r.id, insp.equipment_tag, insp.front_id)
    on conflict (inspection_answer_id) where inspection_answer_id is not null do nothing
    returning id into ev;
    if ev is null then
      select id into ev from public.events where inspection_answer_id = r.id;
    end if;
    if r.photo_path is not null and not exists (select 1 from public.event_files where event_id = ev and file_path = r.photo_path) then
      insert into public.event_files (organization_id, event_id, file_path, file_name, created_by)
      values (insp.organization_id, ev, r.photo_path, r.photo_name, insp.created_by);
    end if;
    update public.inspection_answers set event_id = ev where id = r.id;
    n := n + 1;
  end loop;

  update public.inspections set status = 'concluida', concluded_at = now() where id = p_id;
  return n;
end;
$f$;

-- Resultado: percentual só com a inspeção concluída; tudo N/A = "Sem itens aplicáveis";
-- falha crítica à parte (um percentual alto não esconde um item crítico com "Não").
create or replace function public.inspection_result(p_id uuid)
returns jsonb language sql stable security definer set search_path = public as $f$
  with a as (
    select count(*) filter (where answer = 'conforme') as sim,
           count(*) filter (where answer = 'nao_conforme') as nao,
           count(*) filter (where answer = 'na') as na,
           count(*) filter (where answer is null) as sem_resposta,
           count(*) filter (where answer = 'nao_conforme' and critical) as criticos
    from public.inspection_answers where inspection_id = p_id
  ), i as (select status from public.inspections where id = p_id)
  select case when not public.can_see_inspection(p_id) then null else jsonb_build_object(
    'sim', a.sim, 'nao', a.nao, 'na', a.na, 'sem_resposta', a.sem_resposta,
    'aplicaveis', a.sim + a.nao,
    'percentual', case when i.status = 'concluida' and a.sim + a.nao > 0
                       then floor(100.0 * a.sim / (a.sim + a.nao)) end,
    'rotulo', case when i.status <> 'concluida' then 'Em andamento'
                   when a.sim + a.nao = 0 then 'Sem itens aplicáveis'
                   else floor(100.0 * a.sim / (a.sim + a.nao))::text || '%' end,
    'falha_critica', a.criticos > 0,
    'itens_criticos_com_nao', a.criticos) end
  from a, i;
$f$;

/* ======================= 6. Envio único do celular ======================= */
-- p: {id, template_id, sector_id, location, equipment_tag, front_id, inspected_on, inspected_at,
--     inspector, inspector_document, company_name, notes, concluir,
--     answers: [{item_id, answer, comment, na_reason, photo_path, photo_name}]}
-- O id vem do aparelho. Se já existe (reenvio), devolve a mesma inspeção sem criar nada.
-- Roda com as permissões de quem envia (RLS vale); concluir usa conclude_inspection.
create or replace function public.submit_inspection(p jsonb)
returns jsonb language plpgsql security invoker set search_path = public as $f$
declare
  v_id uuid := (p->>'id')::uuid;
  v_tpl uuid := (p->>'template_id')::uuid;
  org uuid;
  existe record;
  it record;
  ans jsonb;
  resp text;
  n integer := 0;
begin
  if auth.uid() is null then raise exception 'não autenticado'; end if;
  if v_id is null or v_tpl is null then raise exception 'Envio incompleto (sem identificador ou modelo).'; end if;
  select id, status, created_by into existe from public.inspections where id = v_id;
  if found then
    if existe.created_by is distinct from auth.uid() then raise exception 'Identificador de envio já usado.'; end if;
    return jsonb_build_object('id', v_id, 'repetido', true, 'status', existe.status);
  end if;
  select organization_id into org from public.checklist_templates where id = v_tpl and active;
  if org is null or not public.is_member(org) then raise exception 'Modelo de checklist não encontrado ou inativo.'; end if;
  if exists (select 1 from public.checklist_templates where id = v_tpl and equipment is not null)
     and coalesce(trim(p->>'equipment_tag'), '') = '' then
    raise exception 'Informe a TAG do equipamento.';
  end if;

  insert into public.inspections (id, organization_id, template_id, sector_id, location, equipment_tag, front_id,
                                  inspected_on, inspected_at, inspector, inspector_document, company_name, notes,
                                  client_op_id, created_by)
  values (v_id, org, v_tpl, nullif(p->>'sector_id', '')::uuid, nullif(trim(p->>'location'), ''),
          nullif(trim(p->>'equipment_tag'), ''), nullif(p->>'front_id', '')::uuid,
          coalesce(nullif(p->>'inspected_on', '')::date, current_date), nullif(p->>'inspected_at', '')::time,
          nullif(trim(p->>'inspector'), ''), nullif(trim(p->>'inspector_document'), ''),
          nullif(trim(p->>'company_name'), ''), nullif(trim(p->>'notes'), ''), v_id, auth.uid());

  for it in select id, position, question from public.checklist_items where template_id = v_tpl order by position loop
    select x into ans from jsonb_array_elements(coalesce(p->'answers', '[]'::jsonb)) x
     where x->>'item_id' = it.id::text limit 1;
    resp := case ans->>'answer' when 'sim' then 'conforme' when 'nao' then 'nao_conforme' when 'na' then 'na'
                                when 'conforme' then 'conforme' when 'nao_conforme' then 'nao_conforme' end;
    if ans->>'photo_path' is not null and ans->>'photo_path' not like org::text || '/inspecoes/' || v_id::text || '/%' then
      raise exception 'Caminho de foto inválido.';
    end if;
    insert into public.inspection_answers (organization_id, inspection_id, item_id, position, question, answer,
                                           comment, na_reason, photo_path, photo_name)
    values (org, v_id, it.id, it.position, it.question, resp, nullif(trim(ans->>'comment'), ''),
            nullif(trim(ans->>'na_reason'), ''), ans->>'photo_path', ans->>'photo_name');
  end loop;

  if coalesce((p->>'concluir')::boolean, false) then
    n := public.conclude_inspection(v_id);
  end if;
  return jsonb_build_object('id', v_id, 'repetido', false, 'desvios', n,
                            'status', (select status from public.inspections where id = v_id));
end;
$f$;

revoke all on function public.inspection_result(uuid), public.submit_inspection(jsonb) from public, anon;
grant execute on function public.inspection_result(uuid), public.submit_inspection(jsonb) to authenticated;
revoke all on function public.inspection_answer_copy_item(), public.inspection_answer_flags_lock(),
  public.events_relato_guard() from public, anon;

  $sql$;
end $migracao$;

select '0036: pronto no banco' as resultado
where exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'events' and column_name = 'reported_kind');
