-- EHS One · 0048 · APR: consulta pública pelo QR, sem login
--
-- O que muda:
--   1. Tabela apr_public_links: cada APR ganha um código de consulta aleatório (não dá para adivinhar)
--      e uma chave liga/desliga. O código só é criado quando alguém da empresa abre a folha de impressão.
--   2. apr_public_link(apr): devolve o código e se está ligado (cria na primeira vez, já ligado).
--   3. set_apr_public(apr, ligado): liga ou desliga a consulta. Pode quem edita a APR ou quem pode
--      finalizá-la (Emissor/Responsável que assinaram, administrador ou permissão "Aprovar e finalizar APR").
--   4. apr_public_view(código): o que a consulta pública mostra, sem login. Só a última versão FINALIZADA
--      (retrato congelado), e só o mínimo: empresa, número, tarefa, setor, local, versão, código de
--      verificação, perigos com riscos e controles, EPIs, bloqueio de energia e quem assinou com o nome
--      abreviado (ex.: "Carlos S."). Não mostra CPF, telefone, e-mail, fotos nem matrícula.
--      Consulta desligada, código errado ou APR sem versão finalizada: devolve vazio.
--
-- Precisa do 0047 rodado antes. Para desfazer: 0048_reverter.sql. Pode rodar mais de uma vez.

do $migracao$
begin
  if to_regprocedure('public.can_finalize_apr(uuid)') is null then
    raise exception 'Rode antes o 0047_permissao_aprovar_apr.sql.';
  end if;

  execute $sql$
    create table if not exists public.apr_public_links (
      apr_id           uuid primary key references public.aprs(id) on delete cascade,
      organization_id  uuid not null references public.organizations(id) on delete cascade,
      token            uuid not null unique default gen_random_uuid(),
      enabled          boolean not null default true,
      created_by       uuid references auth.users(id) default auth.uid(),
      created_at       timestamptz not null default now(),
      changed_by       uuid references auth.users(id),
      changed_at       timestamptz
    );
    alter table public.apr_public_links enable row level security;
    -- Ninguém lê nem grava direto: tudo passa pelas funções abaixo.
    revoke all on public.apr_public_links from public, anon, authenticated;

    -- Nome abreviado para a consulta pública: primeiro nome + inicial do último sobrenome.
    create or replace function public.nome_curto(p_nome text)
    returns text language sql immutable set search_path = public as $f$
      select case
        when p_nome is null or length(trim(p_nome)) = 0 then null
        when array_length(regexp_split_to_array(trim(p_nome), '\s+'), 1) = 1 then trim(p_nome)
        else split_part(trim(p_nome), ' ', 1) || ' ' ||
             upper(left((regexp_split_to_array(trim(p_nome), '\s+'))[array_length(regexp_split_to_array(trim(p_nome), '\s+'), 1)], 1)) || '.'
      end;
    $f$;

    create or replace function public.apr_public_link(p_id uuid)
    returns table (token uuid, enabled boolean)
    language plpgsql security definer set search_path = public as $f$
    declare
      org uuid;
    begin
      select a.organization_id into org from public.aprs a where a.id = p_id;
      if org is null or not public.is_member(org) then
        raise exception 'APR não encontrada.';
      end if;
      insert into public.apr_public_links (apr_id, organization_id) values (p_id, org)
      on conflict (apr_id) do nothing;
      return query select l.token, l.enabled from public.apr_public_links l where l.apr_id = p_id;
    end $f$;

    create or replace function public.set_apr_public(p_id uuid, p_enabled boolean)
    returns void language plpgsql security definer set search_path = public as $f$
    declare
      org uuid;
    begin
      select a.organization_id into org from public.aprs a where a.id = p_id;
      if org is null or not public.is_member(org) then raise exception 'APR não encontrada.'; end if;
      if not (public.can_edit_apr(p_id) or public.can_finalize_apr(p_id)) then
        raise exception 'Sem permissão para ligar ou desligar a consulta pública desta APR.';
      end if;
      insert into public.apr_public_links (apr_id, organization_id, enabled) values (p_id, org, coalesce(p_enabled, false))
      on conflict (apr_id) do update set enabled = coalesce(p_enabled, false), changed_by = auth.uid(), changed_at = now();
    end $f$;

    create or replace function public.apr_public_view(p_token uuid)
    returns jsonb language plpgsql stable security definer set search_path = public as $f$
    declare
      l public.apr_public_links;
      a public.aprs;
      r public.apr_revisions;
      b jsonb;
      situacao text;
    begin
      select * into l from public.apr_public_links where token = p_token and enabled;
      if not found then return null; end if;
      select * into a from public.aprs where id = l.apr_id;
      select * into r from public.apr_revisions where apr_id = l.apr_id order by revision desc limit 1;
      if r.apr_id is null then return null; end if;
      b := coalesce(r.snapshot -> 'blocos', '{}'::jsonb);
      situacao := case
        when a.status = 'encerrada' then 'encerrada'
        when a.status = 'aprovada' and a.revision = r.revision then 'vigente'
        else 'nova_versao' end;
      return jsonb_build_object(
        'empresa', (select o.name from public.organizations o where o.id = a.organization_id),
        'numero', a.number,
        'tarefa', r.snapshot #>> '{cabecalho,title}',
        'operacao', r.snapshot #>> '{cabecalho,description}',
        'setor', r.snapshot #>> '{cabecalho,sector}',
        'local', r.snapshot #>> '{cabecalho,location}',
        'equipamento', r.snapshot #>> '{cabecalho,equipment_tag}',
        'inicio', r.snapshot #>> '{cabecalho,window_start}',
        'versao', r.revision,
        'finalizada_em', r.approved_at,
        'codigo', left(r.hash, 16),
        'situacao', situacao,
        'entregue_em', case when a.status = 'encerrada' then a.blocos #>> '{entrega,em}' end,
        'posto_emergencia', b #>> '{geral,posto_emergencia}',
        'perigos', coalesce((select jsonb_object_agg(k, jsonb_build_object(
              'riscos', coalesce(v -> 'riscos', '[]'::jsonb), 'outro_risco', v ->> 'outro_risco',
              'controles', coalesce(v -> 'controles', '[]'::jsonb), 'outro_controle', v ->> 'outro_controle',
              'descricao', v ->> 'descricao', 'risco_texto', v ->> 'risco_texto', 'controle_texto', v ->> 'controle_texto'))
            from jsonb_each(coalesce(b -> 'perigos', '{}'::jsonb)) as p(k, v)
            where jsonb_typeof(v) = 'object' and v ->> 'presente' = 'true'), '{}'::jsonb),
        'epis', jsonb_build_object('nenhum', coalesce((b #>> '{epis,nenhum}') = 'true', false),
              'selecionados', coalesce(b #> '{epis,selecionados}', '[]'::jsonb), 'outros', b #>> '{epis,outros}'),
        'bloqueio', jsonb_build_object('precisa', (b #>> '{energias,precisa}') = 'true',
              'fonte', b #>> '{energias,fonte}', 'executado', (b #>> '{energias,executado}') = 'true'),
        'assinaturas', coalesce((select jsonb_agg(jsonb_build_object(
              'nome', public.nome_curto(s ->> 'nome'), 'papel', s ->> 'papel', 'assinada_em', s ->> 'assinada_em'))
            from jsonb_array_elements(coalesce(r.snapshot -> 'assinaturas', '[]'::jsonb)) s
            where s ->> 'assinada_em' is not null), '[]'::jsonb));
    end $f$;

    revoke all on function public.apr_public_link(uuid), public.set_apr_public(uuid, boolean),
      public.apr_public_view(uuid), public.nome_curto(text) from public;
    grant execute on function public.apr_public_link(uuid), public.set_apr_public(uuid, boolean) to authenticated;
    grant execute on function public.apr_public_view(uuid), public.nome_curto(text) to anon, authenticated;
  $sql$;
end $migracao$;

select '0048: pronto no banco' as resultado where to_regprocedure('public.apr_public_view(uuid)') is not null;
