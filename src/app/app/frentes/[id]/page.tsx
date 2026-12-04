import Link from "next/link";
import { notFound } from "next/navigation";
import { AvisoBanco } from "@/components/AvisoBanco";
import { Erro } from "@/components/Erro";
import { numero as numeroAcao, STATUS_ACAO } from "@/lib/acoes";
import {
  ABERTAS,
  dataHoraBR,
  numeroFrente,
  PAPEL_FRENTE,
  PROXIMAS,
  type Requisito,
  SITUACAO,
  STATUS_FRENTE,
  TIPOS_VINCULO,
  type TipoVinculo,
} from "@/lib/frentes";
import { opcoesFrente } from "@/lib/frentesDados";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import {
  desvincularRegistro,
  incluirPessoa,
  mudarSituacao,
  retirarPessoa,
  salvarFrente,
  vincularRegistro,
} from "../actions";
import { CamposFrente } from "../CamposFrente";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: string; salvo?: string }> };

type Frente = {
  id: string;
  number: number;
  title: string;
  order_ref: string | null;
  source_kind: string;
  source_file: string | null;
  source_row: number | null;
  unit_id: string | null;
  sector_id: string | null;
  location: string | null;
  equipment_tag: string | null;
  contractor_id: string | null;
  responsible_worker_id: string | null;
  planned_start: string | null;
  planned_end: string | null;
  status: string;
  status_reason: string | null;
  closed_at: string | null;
  closing_notes: string | null;
  created_at: string;
  units: { name: string } | null;
  sectors: { name: string } | null;
  contractors: { name: string } | null;
};

type Membro = {
  id: string;
  role: string;
  added_at: string;
  removed_at: string | null;
  remove_reason: string | null;
  workers: { full_name: string; contractor_id: string | null } | null;
};

type Registro = { id: string; number: number; status: string; titulo: string };

type Historico = {
  id: number;
  table_name: string;
  operation: string;
  changed_by: string | null;
  changed_at: string;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
};

const CAMPOS_HISTORICO: Record<string, string> = {
  title: "atividade",
  order_ref: "ordem",
  unit_id: "unidade",
  sector_id: "área",
  location: "local",
  equipment_tag: "ativo",
  contractor_id: "executante",
  responsible_worker_id: "responsável",
  planned_start: "início previsto",
  planned_end: "fim previsto",
  status: "situação",
  status_reason: "motivo",
  closing_notes: "condição final",
  removed_at: "saída da equipe",
  remove_reason: "motivo da saída",
};

function Secao({ titulo, children, id }: { titulo: string; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="mt-6">
      <h2 className="text-base font-semibold text-slate-900">{titulo}</h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function descreverMudanca(h: Historico) {
  if (h.operation === "INSERT") return h.table_name === "front_members" ? "Pessoa incluída na equipe" : "Frente criada";
  if (h.operation === "DELETE") return "Registro removido";
  const antes = h.old_data ?? {};
  const depois = h.new_data ?? {};
  const mudou = Object.keys(CAMPOS_HISTORICO).filter(
    (k) => k in depois && JSON.stringify(antes[k] ?? null) !== JSON.stringify(depois[k] ?? null),
  );
  if (!mudou.length) return "Alteração sem mudança visível";
  return mudou
    .map((k) =>
      k === "status"
        ? `situação: ${STATUS_FRENTE[String(antes[k])]?.rotulo ?? antes[k]} → ${STATUS_FRENTE[String(depois[k])]?.rotulo ?? depois[k]}`
        : CAMPOS_HISTORICO[k],
    )
    .join("; ");
}

export default async function DossiePage({ params, searchParams }: Props) {
  const { id } = await params;
  const { erro, salvo } = await searchParams;
  const org = await requireOrg();
  const supabase = await createClient();

  const { data: f, error } = await supabase
    .from("work_fronts")
    .select("*, units(name), sectors(name), contractors(name)")
    .eq("id", id)
    .eq("organization_id", org.id)
    .maybeSingle();
  if (error) {
    return (
      <div>
        <h1 className="titulo">Frente de serviço</h1>
        <AvisoBanco erros={[error]} script="0035_frentes_modelos.sql" />
      </div>
    );
  }
  if (!f) notFound();
  const frente = f as unknown as Frente;
  const aberta = ABERTAS.includes(frente.status);

  const [requisitos, membros, gere, aprs, pts, insps, evs, acoes, historico, opcoes] = await Promise.all([
    supabase.rpc("front_requirements", { p_front: id }),
    supabase
      .from("front_members")
      .select("id, role, added_at, removed_at, remove_reason, workers(full_name, contractor_id)")
      .eq("front_id", id)
      .order("added_at"),
    supabase.rpc("can_manage_front", { p_org: org.id, p_unit: frente.unit_id }),
    supabase.from("aprs").select("id, number, status, title").eq("front_id", id).order("number"),
    supabase.from("work_permits").select("id, number, status, description").eq("front_id", id).order("number"),
    supabase.from("inspections").select("id, number, status, location, checklist_templates(name)").eq("front_id", id).order("number"),
    supabase.from("events").select("id, number, status, kind, description").eq("front_id", id).order("number"),
    supabase.from("actions").select("id, number, status, problem, plan_id").eq("front_id", id).order("number"),
    supabase
      .from("audit_log")
      .select("id, table_name, operation, changed_by, changed_at, old_data, new_data")
      .eq("organization_id", org.id)
      .in("table_name", ["work_fronts", "front_members"])
      .or(`record_id.eq.${id},new_data->>front_id.eq.${id},old_data->>front_id.eq.${id}`)
      .order("changed_at", { ascending: false })
      .limit(100),
    opcoesFrente(org.id),
  ]);
  const podeGerir = gere.data === true && aberta;
  const reqs = (requisitos.data ?? []) as Requisito[];
  const equipe = (membros.data ?? []) as unknown as Membro[];
  const ativos = equipe.filter((m) => !m.removed_at);
  const saiu = equipe.filter((m) => m.removed_at);

  const vinculos: { tipo: TipoVinculo; itens: Registro[] }[] = [
    { tipo: "aprs", itens: (aprs.data ?? []).map((r) => ({ id: r.id, number: r.number, status: r.status, titulo: r.title })) },
    {
      tipo: "work_permits",
      itens: (pts.data ?? []).map((r) => ({ id: r.id, number: r.number, status: r.status, titulo: r.description })),
    },
    {
      tipo: "inspections",
      itens: (insps.data ?? []).map((r) => ({
        id: r.id,
        number: r.number,
        status: r.status,
        titulo: (r.checklist_templates as unknown as { name: string } | null)?.name ?? r.location ?? "Inspeção",
      })),
    },
    {
      tipo: "events",
      itens: (evs.data ?? []).map((r) => ({ id: r.id, number: r.number, status: r.status, titulo: r.description })),
    },
  ];

  // Nome de quem fez cada mudança do histórico (pela ficha de trabalhador ligada ao login).
  const hist = (historico.data ?? []) as Historico[];
  const autores = [...new Set(hist.map((h) => h.changed_by).filter(Boolean))] as string[];
  const { data: fichas } = autores.length
    ? await supabase.from("workers").select("user_id, full_name").eq("organization_id", org.id).in("user_id", autores)
    : { data: [] };
  const nomeAutor = (u: string | null) => (u ? fichas?.find((w) => w.user_id === u)?.full_name ?? "Usuário do sistema" : "Sistema");

  const st = STATUS_FRENTE[frente.status] ?? { rotulo: frente.status, cor: "bg-slate-100 text-slate-700" };
  const pendentes = reqs.filter((r) => r.situation !== "atendido" && r.situation !== "nao_aplicavel").length;
  const acoesAbertas = (acoes.data ?? []).filter((a) => !["concluida", "cancelada"].includes(a.status)).length;

  return (
    <div className="max-w-4xl">
      <p className="text-sm">
        <Link href="/app/frentes" className="text-emerald-800 hover:underline">
          ← Frentes de serviço
        </Link>
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <span className="font-mono text-sm text-slate-500">{numeroFrente(frente.number)}</span>
        <h1 className="titulo">{frente.title}</h1>
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${st.cor}`}>{st.rotulo}</span>
      </div>
      <p className="mt-1 text-sm text-slate-600">
        {[
          frente.order_ref && `Origem: ${frente.order_ref}`,
          frente.source_kind === "importacao" &&
            `importada de ${frente.source_file ?? "planilha"}${frente.source_row ? `, linha ${frente.source_row}` : ""}`,
          frente.units?.name,
          frente.sectors?.name,
          frente.location,
          frente.equipment_tag && `ativo ${frente.equipment_tag}`,
          `executante: ${frente.contractors?.name ?? "própria empresa"}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <p className="text-sm text-slate-600">
        Janela prevista: {frente.planned_start ? `${dataHoraBR(frente.planned_start)} a ${dataHoraBR(frente.planned_end)}` : "não informada"}
      </p>
      {frente.status_reason && <p className="mt-1 text-sm text-slate-700">Motivo registrado: {frente.status_reason}</p>}
      {frente.closing_notes && (
        <p className="mt-1 text-sm text-slate-700">
          Condição final ({dataHoraBR(frente.closed_at)}): {frente.closing_notes}
        </p>
      )}
      {!aberta && acoesAbertas > 0 && (
        <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          A frente está {st.rotulo.toLowerCase()}, mas {acoesAbertas} ação(ões) ligada(s) a ela continuam abertas.
        </p>
      )}
      <Erro mensagem={erro} />
      {salvo && <p className="mt-3 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Frente salva.</p>}

      {podeGerir && PROXIMAS[frente.status] && (
        <div className="mt-4 flex flex-wrap items-start gap-2">
          {PROXIMAS[frente.status].map((p) =>
            p.pede ? (
              <details key={p.para} className="w-full sm:w-auto">
                <summary className="btn-ghost cursor-pointer list-none">{p.rotulo}</summary>
                <form action={mudarSituacao} className="mt-2 grid gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-sm">
                  <input type="hidden" name="id" value={frente.id} />
                  <input type="hidden" name="de" value={frente.status} />
                  <input type="hidden" name="para" value={p.para} />
                  <label>
                    {p.pede === "condicao" ? "Condição final da frente" : "Motivo"}
                    <textarea name="texto" required rows={2} className="input mt-1" />
                  </label>
                  <div>
                    <button className="btn">Confirmar</button>
                  </div>
                </form>
              </details>
            ) : (
              <form key={p.para} action={mudarSituacao}>
                <input type="hidden" name="id" value={frente.id} />
                <input type="hidden" name="de" value={frente.status} />
                <input type="hidden" name="para" value={p.para} />
                <button className="btn">{p.rotulo}</button>
              </form>
            ),
          )}
        </div>
      )}

      <Secao titulo={`O que falta e por quê${pendentes ? ` (${pendentes} pendente${pendentes > 1 ? "s" : ""})` : ""}`}>
        <AvisoBanco erros={[requisitos.error]} script="0035_frentes_modelos.sql" />
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm shadow-sm">
          {reqs.map((r) => {
            const s = SITUACAO[r.situation] ?? { rotulo: r.situation, cor: "bg-slate-100 text-slate-700" };
            return (
              <li key={r.code} className="px-4 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${s.cor}`}>{s.rotulo}</span>
                  <span className="font-medium text-slate-900">{r.requirement}</span>
                </div>
                <p className="mt-1 text-slate-600">Regra: {r.rule}</p>
                <p className="text-slate-600">
                  Quem resolve: {r.resolver}
                  {r.evidence ? ` · ${r.situation === "atendido" ? "Evidência" : "Detalhe"}: ${r.evidence}` : ""}
                </p>
              </li>
            );
          })}
        </ul>
        <p className="mt-2 text-xs text-slate-500">
          &quot;Não verificado&quot; quer dizer que o sistema não tem o dado para decidir; não é o mesmo que atendido. Se APR e PT
          são exigidas para esta atividade depende do procedimento da empresa (requer validação local).
        </p>
      </Secao>

      <Secao titulo={`Equipe (${ativos.length})`}>
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm shadow-sm">
          {ativos.map((m) => (
            <li key={m.id} className="px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-medium text-slate-900">{m.workers?.full_name ?? "—"}</span>
                  <span className="text-slate-500">
                    {" "}
                    · {PAPEL_FRENTE[m.role] ?? m.role}
                    {m.workers?.contractor_id ? " · terceiro" : ""} · desde {dataHoraBR(m.added_at)}
                  </span>
                </span>
                {podeGerir && (
                  <details>
                    <summary className="cursor-pointer text-xs text-red-700">Retirar da equipe</summary>
                    <form action={retirarPessoa} className="mt-2 flex flex-wrap gap-2">
                      <input type="hidden" name="id" value={frente.id} />
                      <input type="hidden" name="membro" value={m.id} />
                      <input name="motivo" required placeholder="Motivo" className="input w-56" />
                      <button className="btn-ghost">Confirmar</button>
                    </form>
                  </details>
                )}
              </div>
            </li>
          ))}
          {!ativos.length && <li className="px-4 py-3 text-slate-500">Ninguém na equipe ainda.</li>}
        </ul>
        {saiu.length > 0 && (
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer text-slate-600">Saíram da equipe ({saiu.length})</summary>
            <ul className="mt-1 space-y-1 text-slate-600">
              {saiu.map((m) => (
                <li key={m.id}>
                  {m.workers?.full_name} · {PAPEL_FRENTE[m.role] ?? m.role} · saiu em {dataHoraBR(m.removed_at)}: {m.remove_reason}
                </li>
              ))}
            </ul>
          </details>
        )}
        {podeGerir && (
          <form action={incluirPessoa} className="mt-3 grid gap-2 text-sm sm:grid-cols-[1fr_auto_auto]">
            <input type="hidden" name="id" value={frente.id} />
            <select name="trabalhador" required className="input" defaultValue="">
              <option value="" disabled>
                Pessoa
              </option>
              {opcoes.trabalhadores.map((t) => (
                <option key={t.id} value={t.id}>{t.label}</option>
              ))}
            </select>
            <select name="papel" className="input" defaultValue="executante">
              {Object.entries(PAPEL_FRENTE).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
            <button className="btn">Incluir</button>
          </form>
        )}
      </Secao>

      <Secao titulo="Registros ligados à frente">
        <div className="grid gap-3 sm:grid-cols-2">
          {vinculos.map(({ tipo, itens }) => {
            const t = TIPOS_VINCULO[tipo];
            return (
              <div key={tipo} className="card text-sm">
                <p className="font-medium text-slate-900">
                  {t.rotulo} ({itens.length})
                </p>
                <ul className="mt-1 space-y-1">
                  {itens.map((r) => (
                    <li key={r.id} className="flex items-start justify-between gap-2">
                      <Link href={t.rota(r.id)} className="text-emerald-800 hover:underline">
                        {t.prefixo}-{String(r.number).padStart(4, "0")} · {r.titulo} ({r.status})
                      </Link>
                      {podeGerir && (
                        <form action={desvincularRegistro}>
                          <input type="hidden" name="id" value={frente.id} />
                          <input type="hidden" name="tipo" value={tipo} />
                          <input type="hidden" name="registro" value={r.id} />
                          <button className="text-xs text-slate-500 hover:text-red-700" title="Desligar da frente">
                            desligar
                          </button>
                        </form>
                      )}
                    </li>
                  ))}
                  {!itens.length && <li className="text-slate-500">Nenhum.</li>}
                </ul>
              </div>
            );
          })}
          <div className="card text-sm">
            <p className="font-medium text-slate-900">Ações ({acoes.data?.length ?? 0})</p>
            <ul className="mt-1 space-y-1">
              {(acoes.data ?? []).map((a) => (
                <li key={a.id}>
                  <Link href={`/app/acoes/plano/${a.plan_id}`} className="text-emerald-800 hover:underline">
                    {numeroAcao(a.number)} · {a.problem} ({STATUS_ACAO[a.status] ?? a.status})
                  </Link>
                </li>
              ))}
              {!acoes.data?.length && <li className="text-slate-500">Nenhuma.</li>}
            </ul>
          </div>
        </div>
        {podeGerir && (
          <form action={vincularRegistro} className="mt-3 grid gap-2 text-sm sm:grid-cols-[auto_10rem_auto]">
            <input type="hidden" name="id" value={frente.id} />
            <select name="tipo" className="input">
              {Object.entries(TIPOS_VINCULO).map(([k, v]) => (
                <option key={k} value={k}>{v.rotulo}</option>
              ))}
            </select>
            <input name="numero" required inputMode="numeric" placeholder="Número" className="input" />
            <button className="btn-ghost">Ligar à frente</button>
          </form>
        )}
      </Secao>

      {podeGerir && (
        <Secao titulo="Dados da frente">
          <form action={salvarFrente} className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-2">
            <input type="hidden" name="id" value={frente.id} />
            <CamposFrente f={frente} {...opcoes} />
            <div className="sm:col-span-2">
              <button className="btn">Salvar frente</button>
            </div>
          </form>
        </Secao>
      )}

      <Secao titulo="Histórico">
        {!["proprietario", "admin_ehs"].includes(org.role) ? (
          <p className="text-sm text-slate-500">O histórico completo é visível para o proprietário e o administrador EHS.</p>
        ) : historico.error || !hist.length ? (
          <p className="text-sm text-slate-500">
            {historico.error ? "Não foi possível ler o histórico agora." : "Sem registros no histórico."}
          </p>
        ) : (
          <ul className="space-y-1 text-sm text-slate-700">
            {hist.map((h) => (
              <li key={h.id}>
                <span className="text-slate-500">{dataHoraBR(h.changed_at)}</span> · {nomeAutor(h.changed_by)} ·{" "}
                {descreverMudanca(h)}
              </li>
            ))}
          </ul>
        )}
      </Secao>
    </div>
  );
}
