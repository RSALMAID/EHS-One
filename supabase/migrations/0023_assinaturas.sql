-- EHS One · 0023 · Assinatura digital em APR, PT, entrega de EPI e lista de presença
-- Mesmo padrão das inspeções (0020): assinatura desenhada (PNG), data e hora do servidor,
-- IP, aparelho e hash SHA-256 do que foi assinado. Depois de gravada, não muda mais.
-- Duas formas: o próprio trabalhador no celular (Meu EHS) ou no aparelho da equipe (presencial).
--
-- Pode rodar mais de uma vez: se já foi rodado neste banco, não faz nada.

do $migracao$
begin
  if to_regclass('public.record_signatures') is not null then
    raise notice 'Já rodado antes: nada a fazer.';
    return;
  end if;
  execute $sql$

create table public.record_signatures (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid not null references public.organizations(id) on delete cascade,
  kind             text not null check (kind in ('tarefa', 'epi', 'treinamento')),
  target_id        uuid not null,   -- task_signatures, ppe_deliveries ou training_attendances
  worker_id        uuid not null references public.workers(id) on delete restrict,
  signer_name      text not null,
  mode             text not null check (mode in ('proprio', 'presencial')),
  content          text not null,   -- resumo do que foi assinado, guardado como evidência
  image            text not null check (image like 'data:image/png;base64,%' and length(image) < 300000),
  signed_at        timestamptz not null default now(),
  ip               text,
  device           text,
  hash             text not null,
  user_id          uuid references auth.users(id) default auth.uid(),
  unique (kind, target_id)
);
create index record_signatures_worker_idx on public.record_signatures(organization_id, worker_id);

alter table public.record_signatures enable row level security;
grant select on public.record_signatures to authenticated;
-- Leitura: a equipe da empresa ou o próprio trabalhador. Gravação só pela função sign_record.
create policy record_signatures_select on public.record_signatures for select
  using (public.is_staff(organization_id) or public.owns_worker(worker_id));

create trigger record_signatures_audit after insert on public.record_signatures
  for each row execute function public.audit_row();

-- Assina um registro. O próprio trabalhador assina o que é dele; a equipe colhe a assinatura
-- presencial no aparelho dela. Devolve o id da assinatura.
create or replace function public.sign_record(p_kind text, p_target uuid, p_image text, p_ip text default null, p_device text default null)
returns uuid language plpgsql security definer set search_path = public as $f$
declare
  org uuid; trab uuid; resumo text; modo text; nome text; agora timestamptz := now(); novo uuid;
begin
  if auth.uid() is null then raise exception 'Entre no sistema para assinar.'; end if;
  if p_image is null or p_image not like 'data:image/png;base64,%' then
    raise exception 'Desenhe a assinatura no quadro.';
  end if;

  if p_kind = 'tarefa' then
    select s.organization_id, s.worker_id,
      case when s.apr_id is not null then
        (select 'APR ' || a.number || ' · ' || a.title || ' · ' || a.planned_on || ' · papel ' || s.role || ' · etapas: ' ||
           coalesce((select string_agg(e.position || ') ' || e.step || ' / ' || e.hazard || ' / ' || e.controls, '; ' order by e.position)
                     from public.apr_steps e where e.apr_id = a.id), '')
         from public.aprs a where a.id = s.apr_id)
      else
        (select 'PT ' || w.number || ' · ' || w.kind || ' · ' || w.description || ' · ' || w.valid_from || ' a ' || w.valid_until ||
           ' · papel ' || s.role || ' · checklist: ' ||
           coalesce((select string_agg(c.position || ') ' || c.question || '=' || coalesce(c.answer, ''), '; ' order by c.position)
                     from public.permit_checks c where c.permit_id = w.id), '')
         from public.work_permits w where w.id = s.permit_id)
      end
    into org, trab, resumo
    from public.task_signatures s where s.id = p_target;
  elsif p_kind = 'epi' then
    select d.organization_id, d.worker_id,
      'EPI ' || i.name || ' · CA ' || coalesce(d.ca_number, '—') || ' · quantidade ' || d.quantity ||
      ' · entregue em ' || d.delivered_on || ' · motivo ' || d.reason
    into org, trab, resumo
    from public.ppe_deliveries d join public.ppe_items i on i.id = d.ppe_item_id
    where d.id = p_target;
  elsif p_kind = 'treinamento' then
    select a.organization_id, a.worker_id,
      'Treinamento ' || t.name || coalesce(' (' || t.norm_reference || ')', '') || ' · ' || s.held_on ||
      coalesce(' · instrutor ' || s.instructor, '') || coalesce(' · ' || t.workload_hours || ' h', '')
    into org, trab, resumo
    from public.training_attendances a
    join public.training_sessions s on s.id = a.session_id
    join public.trainings t on t.id = s.training_id
    where a.id = p_target;
  else
    raise exception 'Tipo de assinatura inválido.';
  end if;

  if org is null then raise exception 'Registro não encontrado.'; end if;
  if public.owns_worker(trab) then
    modo := 'proprio';
  elsif public.is_staff(org) then
    modo := 'presencial';
  else
    raise exception 'Sem permissão para assinar este registro.';
  end if;
  if exists (select 1 from public.record_signatures r where r.kind = p_kind and r.target_id = p_target) then
    raise exception 'Este registro já foi assinado.';
  end if;
  select full_name into nome from public.workers where id = trab;

  -- Campos antigos de confirmação, para as telas que já os usam.
  if p_kind = 'tarefa' then
    update public.task_signatures set signed_at = agora, signed_device = left(p_device, 300)
    where id = p_target and signed_at is null;
  elsif p_kind = 'epi' then
    update public.ppe_deliveries set confirmed_at = agora, confirmed_by = auth.uid(), confirmed_device = left(p_device, 300)
    where id = p_target and confirmed_at is null;
  end if;

  insert into public.record_signatures
    (organization_id, kind, target_id, worker_id, signer_name, mode, content, image, signed_at, ip, device, hash, user_id)
  values
    (org, p_kind, p_target, trab, nome, modo, resumo, p_image, agora, left(p_ip, 100), left(p_device, 300),
     encode(sha256(convert_to(concat_ws('#', p_kind, p_target, trab, nome, modo, resumo, agora, left(p_ip, 100),
       left(p_device, 300), auth.uid(), p_image), 'UTF8')), 'hex'),
     auth.uid())
  returning id into novo;
  return novo;
end;
$f$;
revoke all on function public.sign_record(text, uuid, text, text, text) from public, anon;
grant execute on function public.sign_record(text, uuid, text, text, text) to authenticated;

-- Assinado não se apaga: nem a assinatura, nem o registro assinado.
-- Só a exclusão da empresa inteira apaga.
create or replace function public.record_signed_lock()
returns trigger language plpgsql security definer set search_path = public as $f$
declare tipo text;
begin
  if not exists (select 1 from public.organizations where id = old.organization_id) then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_table_name = 'record_signatures' then
    raise exception 'Assinatura registrada: não pode ser alterada nem excluída.';
  end if;
  tipo := case tg_table_name when 'task_signatures' then 'tarefa' when 'ppe_deliveries' then 'epi' else 'treinamento' end;
  if exists (select 1 from public.record_signatures r where r.kind = tipo and r.target_id = old.id) then
    raise exception 'Registro assinado: não pode ser excluído.';
  end if;
  return old;
end;
$f$;
create trigger record_signatures_lock before update or delete on public.record_signatures
  for each row execute function public.record_signed_lock();
create trigger task_signatures_signed_lock before delete on public.task_signatures
  for each row execute function public.record_signed_lock();
create trigger ppe_deliveries_signed_lock before delete on public.ppe_deliveries
  for each row execute function public.record_signed_lock();
create trigger training_attendances_signed_lock before delete on public.training_attendances
  for each row execute function public.record_signed_lock();
revoke all on function public.record_signed_lock() from public, anon;

  $sql$;
end $migracao$;

select '0023: pronto no banco' as resultado where to_regclass('public.record_signatures') is not null;
