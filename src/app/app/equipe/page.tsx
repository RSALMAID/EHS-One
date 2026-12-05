import { Search, Users } from "lucide-react";
import Link from "next/link";
import { Erro } from "@/components/Erro";
import { VazioLista } from "@/components/EstadoVazio";
import { ehAdministrador } from "@/lib/nav";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { anonimizar, editar, incluir, mudarSituacao } from "./actions";

type Props = { searchParams: Promise<{ erro?: string; ok?: string; q?: string; ver?: string; novo?: string }> };

/**
 * Trabalhadores, na versão do dia a dia: o gestor inclui, edita e desliga pessoas.
 * Empresa, unidades, setores e cargos são implantados pelo administrador (Administração › Cadastros);
 * aqui só se escolhe entre o que já existe. Não há exclusão: desligar guarda o histórico.
 */
export default async function EquipePage({ searchParams }: Props) {
  const { erro, ok, q = "", ver, novo } = await searchParams;
  const desligados = ver === "desligados";
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ data: pessoas }, { data: setores }, { data: unidades }, { data: cargos }] = await Promise.all([
    supabase
      .from("workers")
      .select("id, full_name, email, is_contractor, active, sector_id, job_role_id, leader_id")
      .eq("organization_id", org.id)
      .order("full_name"),
    supabase.from("sectors").select("id, name, unit_id").eq("organization_id", org.id).order("name"),
    supabase.from("units").select("id, name").eq("organization_id", org.id),
    supabase.from("job_roles").select("id, name").eq("organization_id", org.id).order("name"),
  ]);
  // Anonimizados (0054). Sem o SQL a coluna não existe: a consulta falha e ninguém aparece como anonimizado.
  const { data: anon } = await supabase.from("workers").select("id, anonymized_at").eq("organization_id", org.id).not("anonymized_at", "is", null);
  const anonimizados = new Set((anon ?? []).map((x) => x.id as string));

  const todos = pessoas ?? [];
  const ativos = todos.filter((p) => p.active);
  const busca = q.trim().toLowerCase();
  const lista = todos
    .filter((p) => p.active !== desligados)
    .filter((p) => !busca || p.full_name.toLowerCase().includes(busca) || (p.email ?? "").toLowerCase().includes(busca));

  const variasUnidades = (unidades?.length ?? 0) > 1;
  const nomeUnidade = (id: string) => unidades?.find((u) => u.id === id)?.name ?? "";
  const nomeSetor = (id?: string | null) => {
    const s = setores?.find((x) => x.id === id);
    return s ? (variasUnidades ? `${s.name} (${nomeUnidade(s.unit_id)})` : s.name) : null;
  };
  const nomeCargo = (id?: string | null) => cargos?.find((c) => c.id === id)?.name ?? null;
  const nomePessoa = (id?: string | null) => todos.find((p) => p.id === id)?.full_name ?? null;
  const semBase = !setores?.length || !cargos?.length;
  const admin = ehAdministrador(org.role);

  const Campos = ({ p }: { p?: (typeof todos)[number] }) => (
    <>
      <label className="text-sm sm:col-span-2">
        Nome completo
        <input name="nome" required defaultValue={p?.full_name ?? ""} className="input mt-1" />
      </label>
      <label className="text-sm">
        E-mail (opcional, para o Meu EHS)
        <input name="email" type="email" defaultValue={p?.email ?? ""} className="input mt-1" />
      </label>
      <label className="text-sm">
        Setor
        <select name="setor" defaultValue={p?.sector_id ?? ""} className="input mt-1">
          <option value="">— escolha —</option>
          {(setores ?? []).map((s) => (
            <option key={s.id} value={s.id}>{nomeSetor(s.id)}</option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Cargo
        <select name="cargo" defaultValue={p?.job_role_id ?? ""} className="input mt-1">
          <option value="">— escolha —</option>
          {(cargos ?? []).map((c) => (
            <option key={c.id} value={c.id}>{c.name}</option>
          ))}
        </select>
      </label>
      <label className="text-sm" title="O líder acompanha a situação desta pessoa no Meu EHS">
        Líder da equipe (opcional)
        <select name="lider" defaultValue={p?.leader_id ?? ""} className="input mt-1">
          <option value="">— sem líder —</option>
          {ativos
            .filter((l) => l.id !== p?.id)
            .map((l) => (
              <option key={l.id} value={l.id}>{l.full_name}</option>
            ))}
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input name="terceiro" type="checkbox" defaultChecked={p?.is_contractor ?? false} /> É terceiro (de empresa contratada)
      </label>
    </>
  );

  return (
    <div>
      <h1 className="titulo">Trabalhadores</h1>
      <p className="subtitulo">
        Inclua, edite e desligue as pessoas da {org.name}. Setores e cargos vêm do cadastro feito na implantação
        {admin ? " (Administração › Cadastros)" : ""}. Desligar não apaga nada: o histórico de EPI, APR, PT e
        eventos continua guardado.
      </p>

      <Erro mensagem={erro} />
      {ok && <p className="mt-4 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>}
      {semBase && (
        <p className="mt-4 rounded-md bg-amber-50 p-3 text-sm text-amber-800">
          {admin ? (
            <>
              Ainda faltam setores ou cargos. Cadastre em <Link href="/app/cadastros" className="underline">Administração › Cadastros</Link>.
            </>
          ) : (
            "Ainda faltam setores ou cargos cadastrados. Você pode incluir as pessoas agora e completar depois; peça ao administrador do sistema para cadastrá-los."
          )}
        </p>
      )}

      <details id="novo" className="card mt-6 scroll-mt-20" open={!todos.length || novo === "1"}>
        <summary className="cursor-pointer font-semibold text-emerald-800">+ Incluir trabalhador</summary>
        <form action={incluir} className="mt-4 grid gap-3 sm:grid-cols-2">
          <Campos />
          <div className="sm:col-span-2">
            <button className="btn">Incluir</button>
          </div>
        </form>
      </details>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <nav className="flex rounded-md border border-slate-300 bg-white p-0.5 text-sm">
          <Link
            href={`/app/equipe${q ? `?q=${encodeURIComponent(q)}` : ""}`}
            className={`rounded px-3 py-1.5 ${desligados ? "text-slate-600" : "bg-emerald-700 text-white"}`}
          >
            Ativos ({ativos.length})
          </Link>
          <Link
            href={`/app/equipe?ver=desligados${q ? `&q=${encodeURIComponent(q)}` : ""}`}
            className={`rounded px-3 py-1.5 ${desligados ? "bg-emerald-700 text-white" : "text-slate-600"}`}
          >
            Desligados ({todos.length - ativos.length})
          </Link>
        </nav>
        <form className="flex min-w-60 flex-1 items-center gap-2" role="search">
          {desligados && <input type="hidden" name="ver" value="desligados" />}
          <label className="relative flex-1">
            <span className="sr-only">Buscar por nome ou e-mail</span>
            <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-slate-400" aria-hidden />
            <input name="q" defaultValue={q} placeholder="Buscar por nome ou e-mail" className="input pl-9" />
          </label>
          <button className="btn-ghost">Buscar</button>
        </form>
      </div>

      <ul className="mt-4 space-y-2">
        {lista.map((p) => (
          <li key={p.id} className={`card ${p.active ? "" : "opacity-70"}`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium text-slate-900">
                  {p.full_name}
                  {p.is_contractor && (
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-normal text-slate-600">Terceiro</span>
                  )}
                  {!p.active && (
                    <span className="ml-2 rounded bg-red-50 px-1.5 py-0.5 text-xs font-normal text-red-700">Desligado</span>
                  )}
                </p>
                <p className="mt-0.5 text-sm text-slate-600">
                  {[nomeCargo(p.job_role_id) ?? "sem cargo", nomeSetor(p.sector_id) ?? "sem setor"].join(" · ")}
                  {p.leader_id && nomePessoa(p.leader_id) ? ` · líder: ${nomePessoa(p.leader_id)}` : ""}
                  {p.email ? ` · ${p.email}` : ""}
                </p>
              </div>
              {anonimizados.has(p.id) ? (
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">Anonimizado (LGPD)</span>
              ) : (
                <form action={mudarSituacao}>
                  <input type="hidden" name="id" value={p.id} />
                  <input type="hidden" name="ativo" value={p.active ? "nao" : "sim"} />
                  <button className={p.active ? "text-sm text-red-700 hover:underline" : "btn-ghost"}>
                    {p.active ? "Desligar" : "Reativar"}
                  </button>
                </form>
              )}
            </div>
            {!p.active && admin && !anonimizados.has(p.id) && (
              <details className="mt-2">
                <summary className="cursor-pointer text-sm text-slate-600">Anonimizar dados pessoais (LGPD)</summary>
                <form action={anonimizar} className="mt-3 grid gap-3 sm:grid-cols-3">
                  <input type="hidden" name="id" value={p.id} />
                  <p className="text-sm text-slate-600 sm:col-span-3">
                    O nome vira “Ex-colaborador 0001” e o CPF, o e-mail e o login são apagados, também no histórico.
                    Entregas de EPI, APR, PT, checklists e eventos continuam guardados, como a lei exige. Não tem volta.
                  </p>
                  <label className="text-sm sm:col-span-2">
                    Motivo
                    <input name="motivo" required className="input mt-1" placeholder="Ex.: pedido do titular dos dados" />
                  </label>
                  <div className="self-end">
                    <button className="btn bg-red-700 hover:bg-red-800">Anonimizar</button>
                  </div>
                </form>
              </details>
            )}
            {p.active && (
              <details className="mt-2">
                <summary className="cursor-pointer text-sm text-emerald-700">Editar</summary>
                <form action={editar} className="mt-3 grid gap-3 sm:grid-cols-2">
                  <input type="hidden" name="id" value={p.id} />
                  <Campos p={p} />
                  <div className="sm:col-span-2">
                    <button className="btn">Salvar alterações</button>
                  </div>
                </form>
              </details>
            )}
          </li>
        ))}
        {!lista.length && (
          <VazioLista
            icone={Users}
            titulo={busca ? "Ninguém encontrado com essa busca." : desligados ? "Nenhum trabalhador desligado." : "Nenhum trabalhador ativo ainda."}
            texto={busca || desligados ? undefined : "Use “Incluir trabalhador” acima para começar."}
          />
        )}
      </ul>
    </div>
  );
}
