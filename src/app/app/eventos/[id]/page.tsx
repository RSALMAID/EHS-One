import Link from "next/link";
import { notFound } from "next/navigation";
import { Erro } from "@/components/Erro";
import { MatrizRisco, NivelFaixa } from "@/components/MatrizRisco";
import { numero } from "@/lib/acoes";
import { numeroInspecao } from "@/lib/inspecao";
import { matrizDaApr } from "@/lib/aprFluxo";
import { numeroApr, numeroPt, TIPOS_PT } from "@/lib/apr";
import { atrasado, lerFluxoEventos, relatorDoEvento } from "@/lib/eventoFluxo";
import {
  CATEGORIAS_6M, COR_STATUS_EVENTO, EVENTO_ABERTO, EVENTO_INVESTIGA, METODOS, numeroEvento, STATUS_EVENTO, TIPOS_EVENTO,
} from "@/lib/eventos";
import { requireOrg } from "@/lib/org";
import { TIPOS_RISCO } from "@/lib/risco";
import { opcoesSetor } from "@/lib/setores";
import { registrarAcesso } from "@/lib/acessos";
import { createClient } from "@/lib/supabase/server";
import {
  adicionarCausa,
  alternarRaiz,
  analisarEvento,
  anexarFotos,
  cancelarEvento,
  concluirEvento,
  criarAcaoEvento,
  investigarEvento,
  reabrirEvento,
  removerCausa,
  salvarEvento,
  salvarInvestigacao,
} from "../actions";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: string }> };

type Causa = {
  id: string;
  parent_id: string | null;
  category: string | null;
  description: string;
  is_root: boolean;
  action_id: string | null;
  actions: { number: number; status: string } | null;
};

const ACIDENTE = ["acidente_com_afastamento", "acidente_sem_afastamento", "primeiros_socorros"];
const COLUNAS =
  "id, number, kind, status, occurred_at, sector_id, location, description, immediate_action, hide_reporter, severity, probability, " +
  "potential_level, risk_type, injured_worker_id, lost_days, debited_days, env_aspect, closed_at, latitude, longitude, location_accuracy, " +
  "reported_kind, reported_description, reported_risk_type, origin, equipment_tag, validated_kind, validated_at, validation_reason, inspection_id";
type Evento = {
  id: string; number: number; kind: string; status: string; occurred_at: string; sector_id: string | null; location: string | null;
  description: string; immediate_action: string | null; hide_reporter: boolean; severity: number | null; probability: number | null;
  potential_level: number | null; risk_type: string | null; injured_worker_id: string | null; lost_days: number | null;
  debited_days: number | null; env_aspect: string | null; closed_at: string | null; latitude: number | null; longitude: number | null;
  location_accuracy: number | null; reported_kind: string; reported_description: string | null; reported_risk_type: string | null;
  origin: string; equipment_tag: string | null; validated_kind: string | null; validated_at: string | null;
  validation_reason: string | null; inspection_id: string | null;
};
const STATUS_ACAO: Record<string, string> = {
  aberta: "Aberta", em_andamento: "Em andamento", aguardando_validacao: "Aguardando validação", concluida: "Concluída", cancelada: "Cancelada",
};
const AMBIENTAL = ["ambiental", "desvio_ambiental"];

function paraInput(iso: string) {
  return new Date(iso).toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 16).replace(" ", "T");
}

export default async function EventoPage({ params, searchParams }: Props) {
  const [{ id }, { erro }] = await Promise.all([params, searchParams]);
  const org = await requireOrg();
  const supabase = await createClient();
  // Colunas listadas uma a uma: quem relatou, lesão e CAT não são lidos (SQL 0059, LGPD básico).
  const { data: lido } = await supabase.from("events").select(COLUNAS).eq("id", id).maybeSingle();
  if (!lido) notFound();
  const e = lido as unknown as Evento;
  const [fluxos, relator, { data: acoesEv }] = await Promise.all([
    lerFluxoEventos(supabase, [id]),
    relatorDoEvento(supabase, id),
    supabase.from("actions").select("id, number, action, status, due_date").eq("origin", "ocorrencia").eq("origin_ref", id).order("number"),
  ]);
  const fx = fluxos?.get(id) ?? null;
  const matriz = await matrizDaApr(supabase, org.id, fx?.matrix_size ?? 5);
  const SEVERIDADE = ["", ...matriz.severity_labels.map((l, i) => `${i + 1} · ${l}`)];
  const PROBABILIDADE = ["", ...matriz.probability_labels.map((l, i) => `${i + 1} · ${l}`)];
  const notas = Array.from({ length: matriz.size }, (_, i) => i + 1);
  const travado = !EVENTO_ABERTO.includes(e.status);
  const gestao = ["proprietario", "admin_ehs", "gestor"].includes(org.role);
  const podeReabrir = ["proprietario", "admin_ehs"].includes(org.role);
  const investiga = EVENTO_INVESTIGA.includes(e.kind);
  const { data: falta } = fx && !travado ? await supabase.rpc("evento_falta_concluir", { p_id: id, p_notes: null }) : { data: null };
  const [{ data: pts }, { data: aprs }, { data: riscos }] = fx
    ? await Promise.all([
        supabase.from("work_permits").select("id, number, kind").eq("organization_id", org.id).order("number", { ascending: false }).limit(200),
        supabase.from("aprs").select("id, number, title").eq("organization_id", org.id).order("number", { ascending: false }).limit(200),
        supabase.from("risks").select("id, hazard").eq("organization_id", org.id).order("hazard").limit(300),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const [setores, { data: trabalhadores }, { data: arquivos }, { data: inv }, { data: causasData }, { data: plano }] =
    await Promise.all([
      opcoesSetor(org.id),
      supabase.from("workers").select("id, full_name").eq("organization_id", org.id).order("full_name"),
      supabase.from("event_files").select("id, file_path, file_name").eq("event_id", id),
      supabase.from("event_investigations").select("*").eq("event_id", id).maybeSingle(),
      supabase
        .from("event_causes")
        .select("id, parent_id, category, description, is_root, action_id, actions(number, status)")
        .eq("event_id", id)
        .order("position"),
      supabase.from("action_plans").select("id, number").eq("origin", "ocorrencia").eq("origin_ref", id).maybeSingle(),
    ]);
  const causas = (causasData ?? []) as unknown as Causa[];
  // Origem checklist: o checklist de onde o desvio veio (a coluna volta no 0053; sem ela, não mostra o link).
  const inspId = (e as { inspection_id?: string | null }).inspection_id;
  const { data: origemInsp } = inspId
    ? await supabase.from("inspections").select("id, number").eq("id", inspId).maybeSingle()
    : { data: null };
  const caminhos = (arquivos ?? []).map((a) => a.file_path);
  const { data: urls } = caminhos.length
    ? await supabase.storage.from("evidencias").createSignedUrls(caminhos, 3600)
    : { data: [] };
  if (caminhos.length) await registrarAcesso(org.id, "foto", { o: "Evento", id, qtd: caminhos.length });
  const metodo = inv?.method ?? "arvore";
  const acidente = ACIDENTE.includes(e.kind);
  const ambiental = AMBIENTAL.includes(e.kind);

  const BotoesCausa = ({ c }: { c: Causa }) => (
    <span className="ml-2 inline-flex gap-2 text-xs">
      <form action={alternarRaiz} className="inline">
        <input type="hidden" name="id" value={c.id} />
        <input type="hidden" name="evento" value={id} />
        <input type="hidden" name="raiz" value={String(c.is_root)} />
        <button className={c.is_root ? "font-semibold text-red-700" : "text-slate-500 hover:underline"}>
          {c.is_root ? "causa raiz ✓" : "marcar como raiz"}
        </button>
      </form>
      {c.actions && (
        <Link href="/app/acoes/todas?status=todas" className="text-emerald-700 underline">ação {numero(c.actions.number)}</Link>
      )}
      <form action={removerCausa} className="inline">
        <input type="hidden" name="id" value={c.id} />
        <input type="hidden" name="evento" value={id} />
        <button className="text-red-600 hover:underline">remover</button>
      </form>
    </span>
  );

  const Arvore = ({ pai, nivel }: { pai: string | null; nivel: number }) => {
    const filhos = causas.filter((c) => c.parent_id === pai);
    if (!filhos.length) return null;
    return (
      <ul className={nivel ? "ml-5 border-l border-slate-200 pl-3" : ""}>
        {filhos.map((c) => (
          <li key={c.id} className="py-1">
            {metodo === "cinco_porques" && <span className="text-xs text-slate-500">Por quê {nivel + 1}? </span>}
            {c.description}
            <BotoesCausa c={c} />
            <Arvore pai={c.id} nivel={nivel + 1} />
          </li>
        ))}
      </ul>
    );
  };

  return (
    <div>
      <Link href="/app/eventos" className="text-sm text-emerald-700 underline">← Eventos e desvios</Link>
      <h1 className="mt-3 text-2xl font-bold">
        {numeroEvento(e.number)} · {TIPOS_EVENTO[e.kind].nome}
      </h1>
      <p className="text-sm text-slate-600">
        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${COR_STATUS_EVENTO[e.status] ?? ""}`}>{STATUS_EVENTO[e.status]}</span>
        {" "}· entra nas taxas: {TIPOS_EVENTO[e.kind].taxa}
        {relator ? ` · relatado por: ${relator}` : e.hide_reporter ? " · relator pediu para não mostrar o nome" : ""}
        {plano && (
          <>
            {" · "}
            <Link href={`/app/acoes/plano/${plano.id}`} className="text-emerald-700 underline">Plano {numero(plano.number)}</Link>
          </>
        )}
      </p>
      {fx?.investigation_due && !travado && (
        <p className={`mt-1 text-sm ${atrasado(e.status, fx.investigation_due) ? "font-semibold text-red-700" : "text-slate-600"}`}>
          {atrasado(e.status, fx.investigation_due) ? "Investigação atrasada. Prazo era " : "Prazo da investigação: "}
          {fx.investigation_due.split("-").reverse().join("/")}
        </p>
      )}
      {e.status === "concluido" && (
        <p className="mt-2 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
          Concluído em {e.closed_at ? new Date(e.closed_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—"}
          {fx?.closing_notes ? `: ${fx.closing_notes}` : ""}. O registro está travado; para mudar, reabra.
        </p>
      )}
      {e.status === "cancelado" && (
        <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-sm text-red-900">Cancelado{fx?.cancel_reason ? `: ${fx.cancel_reason}` : ""}.</p>
      )}
      {fx?.reopened_at && !travado && (
        <p className="mt-2 rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900">
          Reaberto em {new Date(fx.reopened_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}: {fx.reopen_reason}
        </p>
      )}
      <Erro mensagem={erro} />

      {gestao && (
        <section className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
          <p className="font-semibold">Situação</p>
          {!travado && (
            <div className="flex flex-wrap items-start gap-2">
              {e.status === "relatado" && (
                <form action={analisarEvento}><input type="hidden" name="id" value={e.id} /><button className="btn-ghost">Iniciar análise</button></form>
              )}
              {["relatado", "em_analise"].includes(e.status) && (
                <form action={investigarEvento}><input type="hidden" name="id" value={e.id} /><button className="btn-ghost">Abrir investigação</button></form>
              )}
            </div>
          )}
          {!travado && (
            <form action={concluirEvento} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={e.id} />
              <label className="grow">
                Observação de conclusão{investiga ? "" : " (como foi tratado)"}
                <input name="notas" className="input mt-1" />
              </label>
              <button className="btn">Concluir</button>
              <p className="w-full text-xs text-slate-500">
                {investiga
                  ? "Acidente e incidente só são concluídos com a investigação concluída, causa raiz marcada e todas as ações concluídas."
                  : "Precisa estar classificado na matriz e ter a ação imediata ou a observação de conclusão."}
                {falta ? <span className="block font-medium text-amber-800">Falta: {String(falta)}</span> : null}
              </p>
            </form>
          )}
          {!travado && (
            <details>
              <summary className="cursor-pointer text-red-600">Cancelar o registro</summary>
              <form action={cancelarEvento} className="mt-2 flex flex-wrap items-end gap-2">
                <input type="hidden" name="id" value={e.id} />
                <label className="grow">Motivo *<input name="motivo" required minLength={3} className="input mt-1" placeholder="Ex.: registro em duplicidade" /></label>
                <button className="btn-ghost text-red-700">Confirmar cancelamento</button>
              </form>
            </details>
          )}
          {travado && podeReabrir && fx && (
            <form action={reabrirEvento} className="flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={e.id} />
              <label className="grow">Motivo da reabertura *<input name="motivo" required minLength={3} className="input mt-1" /></label>
              <button className="btn-ghost">Reabrir</button>
            </form>
          )}
          {travado && !podeReabrir && <p className="text-xs text-slate-500">Quem reabre: proprietário ou Profissional EHS.</p>}
        </section>
      )}

      {e.reported_description != null && (
        <section className="mt-6 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
          <p className="font-semibold">Relato original (não muda)</p>
          <p className="mt-1 text-slate-600">
            {TIPOS_EVENTO[e.reported_kind]?.nome ?? e.reported_kind}
            {e.reported_risk_type ? ` · risco ${TIPOS_RISCO[e.reported_risk_type] ?? e.reported_risk_type}` : ""}
            {e.origin === "checklist" && (
              <>
                {" · veio do checklist "}
                {origemInsp ? (
                  <Link href={`/app/inspecoes/${origemInsp.id}`} className="text-emerald-700 underline">
                    {numeroInspecao(origemInsp.number)}
                  </Link>
                ) : (
                  "(checklist sem acesso ou excluído)"
                )}
              </>
            )}
            {e.origin === "recusa" && " · veio de uma recusa de atividade"}
            {e.equipment_tag ? ` · TAG ${e.equipment_tag}` : ""}
          </p>
          <p className="mt-2 whitespace-pre-wrap">{e.reported_description}</p>
          <p className="mt-3 text-slate-600">
            {e.validated_at
              ? `Classificação validada pela equipe em ${new Date(e.validated_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}: ${(e.validated_kind && TIPOS_EVENTO[e.validated_kind]?.nome) || "—"}.`
              : "Classificação ainda não validada pela equipe."}
            {e.validation_reason ? ` Motivo: ${e.validation_reason}` : ""}
          </p>
        </section>
      )}

      <form action={salvarEvento} className="mt-6 grid gap-3 rounded-xl border border-slate-200 bg-white shadow-sm p-4 text-sm sm:grid-cols-2">
        <input type="hidden" name="id" value={e.id} />
        <p className="font-semibold sm:col-span-2">Registro e classificação</p>
        <label>
          Tipo
          <select name="tipo" defaultValue={e.kind} className="input mt-1">
            {Object.entries(TIPOS_EVENTO).map(([k, t]) => (
              <option key={k} value={k}>{t.nome}</option>
            ))}
          </select>
        </label>
        {e.reported_description != null && (
          <label className="sm:col-span-2">
            Motivo da alteração da classificação
            <input
              name="motivo_validacao"
              defaultValue={e.validation_reason ?? ""}
              className="input mt-1"
              placeholder="Obrigatório se o tipo for diferente do relato original"
            />
          </label>
        )}
        <label>
          Quando
          <input name="quando" type="datetime-local" defaultValue={paraInput(e.occurred_at)} className="input mt-1" />
        </label>
        <label>
          Setor
          <select name="setor" defaultValue={e.sector_id ?? ""} className="input mt-1">
            <option value="">—</option>
            {setores.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </label>
        <label className="sm:col-span-2">
          Local exato
          <input name="local" defaultValue={e.location ?? ""} className="input mt-1" />
          {e.latitude != null && e.longitude != null && (
            <a
              href={`https://www.openstreetmap.org/?mlat=${e.latitude}&mlon=${e.longitude}#map=18/${e.latitude}/${e.longitude}`}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-block text-xs text-emerald-700 underline"
            >
              Ver no mapa o ponto marcado pelo celular
              {e.location_accuracy != null ? ` (precisão de ${e.location_accuracy} m)` : ""}
            </a>
          )}
        </label>
        <label className="sm:col-span-2">
          O que aconteceu
          <textarea name="descricao" defaultValue={e.description} rows={3} className="input mt-1" />
        </label>
        <label className="sm:col-span-2">
          Ação imediata
          <input name="imediata" defaultValue={e.immediate_action ?? ""} className="input mt-1" />
        </label>

        <div className="grid gap-3 sm:col-span-2 sm:grid-cols-[1fr_auto]">
          <div className="grid gap-3 sm:grid-cols-3">
            <label>
              Severidade potencial
              <select name="severidade" defaultValue={e.severity ?? ""} className="input mt-1">
                <option value="">—</option>
                {notas.map((n) => (
                  <option key={n} value={n}>{SEVERIDADE[n]}</option>
                ))}
              </select>
            </label>
            <label>
              Probabilidade de repetir
              <select name="probabilidade" defaultValue={e.probability ?? ""} className="input mt-1">
                <option value="">—</option>
                {notas.map((n) => (
                  <option key={n} value={n}>{PROBABILIDADE[n]}</option>
                ))}
              </select>
            </label>
            <label>
              Tipologia do risco
              <select name="tipo_risco" defaultValue={e.risk_type ?? ""} className="input mt-1">
                <option value="">—</option>
                {Object.entries(TIPOS_RISCO).map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </select>
            </label>
            {e.potential_level && (
              <p className="sm:col-span-3">
                Potencial: <NivelFaixa matriz={matriz} nivel={e.potential_level} />
              </p>
            )}
          </div>
          <MatrizRisco severidade={e.severity} probabilidade={e.probability} matriz={matriz} />
        </div>

        {acidente && (
          <>
            <p className="font-semibold sm:col-span-2">Acidente</p>
            <label>
              Acidentado
              <select name="acidentado" defaultValue={e.injured_worker_id ?? ""} className="input mt-1">
                <option value="">—</option>
                {(trabalhadores ?? []).map((t) => (
                  <option key={t.id} value={t.id}>{t.full_name}</option>
                ))}
              </select>
            </label>
            <p className="text-xs text-slate-500 sm:self-end">
              Sem dados médicos: natureza da lesão, parte do corpo e CAT não são registrados aqui.
            </p>
            <label>
              Dias perdidos
              <input name="dias_perdidos" type="number" min={0} defaultValue={e.lost_days ?? ""} className="input mt-1" />
            </label>
            <label>
              Dias debitados (NBR 14280)
              <input name="dias_debitados" type="number" min={0} defaultValue={e.debited_days ?? ""} className="input mt-1" />
            </label>
          </>
        )}
        {!acidente && (
          <>
            <input type="hidden" name="acidentado" value={e.injured_worker_id ?? ""} />
          </>
        )}
        {ambiental && (
          <label className="sm:col-span-2">
            Aspecto ambiental
            <input name="aspecto" defaultValue={e.env_aspect ?? ""} className="input mt-1" placeholder="Vazamento de óleo no solo" />
          </label>
        )}
        {fx && (
          <>
            <input type="hidden" name="ligacoes" value="1" />
            <p className="font-semibold sm:col-span-2">Ligações</p>
            <label>
              PT
              <select name="pt" defaultValue={fx.permit_id ?? ""} className="input mt-1">
                <option value="">—</option>
                {(pts ?? []).map((p) => <option key={p.id} value={p.id}>{numeroPt(p.number)} · {TIPOS_PT[p.kind]?.nome ?? p.kind}</option>)}
              </select>
            </label>
            <label>
              APR
              <select name="apr" defaultValue={fx.apr_id ?? ""} className="input mt-1">
                <option value="">—</option>
                {(aprs ?? []).map((a) => <option key={a.id} value={a.id}>{numeroApr(a.number)} · {a.title}</option>)}
              </select>
            </label>
            <label className="sm:col-span-2">
              Risco do PGR
              <select name="risco" defaultValue={fx.risk_id ?? ""} className="input mt-1">
                <option value="">—</option>
                {(riscos ?? []).map((r) => <option key={r.id} value={r.id}>{r.hazard}</option>)}
              </select>
            </label>
          </>
        )}
        {!travado && (
          <div className="sm:col-span-2">
            <button className="btn">Salvar</button>
          </div>
        )}
      </form>

      <section className="mt-6 rounded-xl border border-slate-200 bg-white shadow-sm p-4 text-sm">
        <p className="font-semibold">Fotos</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {(urls ?? []).map((u, i) =>
            u.signedUrl ? (
              <a key={i} href={u.signedUrl} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={u.signedUrl} alt={arquivos?.[i]?.file_name ?? "foto"} className="h-24 w-24 rounded object-cover" />
              </a>
            ) : null,
          )}
          {!caminhos.length && <p className="text-slate-500">Nenhuma foto.</p>}
        </div>
        <form action={anexarFotos} className="mt-3 flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={e.id} />
          <input name="fotos" type="file" accept="image/*,application/pdf" multiple className="text-xs" />
          <button className="btn-ghost px-2 py-1 text-xs">Anexar</button>
        </form>
      </section>

      <section className="mt-6 rounded-xl border border-slate-200 bg-white shadow-sm p-4 text-sm">
        <p className="font-semibold">Investigação e análise de causas</p>
        <form action={salvarInvestigacao} className="mt-2 grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="id" value={e.id} />
          <label>
            Método
            <select name="metodo" defaultValue={metodo} className="input mt-1">
              {Object.entries(METODOS).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </select>
          </label>
          <label>
            Equipe
            <input name="equipe" defaultValue={inv?.team ?? ""} className="input mt-1" placeholder="Técnico, supervisor, CIPA" />
          </label>
          <label className="sm:col-span-2">
            Conclusão
            <textarea name="conclusao" defaultValue={inv?.summary ?? ""} rows={2} className="input mt-1" />
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="concluida" defaultChecked={!!inv?.concluded_at} /> Investigação concluída
          </label>
          <div>
            <button className="btn-ghost">Salvar investigação</button>
          </div>
        </form>

        <div className="mt-4">
          {metodo === "ishikawa" ? (
            <div className="grid gap-3 sm:grid-cols-3">
              {Object.entries(CATEGORIAS_6M).map(([k, l]) => (
                <div key={k} className="rounded border border-slate-200 p-2">
                  <p className="text-xs font-semibold uppercase text-slate-500">{l}</p>
                  <ul>
                    {causas
                      .filter((c) => c.category === k)
                      .map((c) => (
                        <li key={c.id} className="py-1">
                          {c.description}
                          <BotoesCausa c={c} />
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          ) : (
            <>
              <p className="text-xs text-slate-500">
                {metodo === "cinco_porques"
                  ? "Comece pelo fato e pergunte “por quê?” ligando cada resposta à anterior."
                  : "Comece pelo evento e ligue cada fato aos fatos que o causaram."}
              </p>
              <Arvore pai={null} nivel={0} />
            </>
          )}
          {!causas.length && <p className="text-slate-500">Nenhuma causa registrada.</p>}
        </div>

        <form action={adicionarCausa} className="mt-3 grid gap-2 sm:grid-cols-[2fr_1fr_auto_auto] sm:items-end">
          <input type="hidden" name="id" value={e.id} />
          <label>
            {metodo === "cinco_porques" ? "Resposta do porquê" : "Causa ou fato"}
            <input name="descricao" required className="input mt-1" />
          </label>
          {metodo === "ishikawa" ? (
            <label>
              Categoria
              <select name="categoria" className="input mt-1">
                {Object.entries(CATEGORIAS_6M).map(([k, l]) => (
                  <option key={k} value={k}>{l}</option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              Ligada a
              <select name="pai" defaultValue={causas.at(-1)?.id ?? ""} className="input mt-1">
                <option value="">— início —</option>
                {causas.map((c) => (
                  <option key={c.id} value={c.id}>{c.description.slice(0, 40)}</option>
                ))}
              </select>
            </label>
          )}
          <label className="flex items-center gap-1 pb-2">
            <input type="checkbox" name="raiz" /> raiz
          </label>
          <button className="btn-ghost">Adicionar</button>
        </form>
      </section>

      <section className="mt-6 rounded-xl border border-slate-200 bg-white shadow-sm p-4 text-sm">
        <p className="font-semibold">Ações para as causas</p>
        <p className="text-xs text-slate-500">As ações entram no plano deste evento, na Gestão › Plano de ação.</p>
        {(acoesEv ?? []).length > 0 && (
          <ul className="mt-2 divide-y divide-slate-100 rounded border border-slate-200">
            {(acoesEv ?? []).map((a) => (
              <li key={a.id} className="flex flex-wrap justify-between gap-2 px-3 py-2">
                <span>{numero(a.number)} · {a.action}</span>
                <span className={a.status === "concluida" ? "text-emerald-700" : a.status === "cancelada" ? "text-slate-500" : "text-amber-800"}>
                  {STATUS_ACAO[a.status] ?? a.status}
                  {a.due_date ? ` · prazo ${a.due_date.split("-").reverse().join("/")}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
        <form action={criarAcaoEvento} className="mt-2 grid gap-2 sm:grid-cols-2">
          <input type="hidden" name="evento" value={e.id} />
          <label>
            Causa tratada
            <select name="causa" className="input mt-1">
              <option value="">—</option>
              {causas
                .filter((c) => c.is_root && !c.action_id)
                .map((c) => (
                  <option key={c.id} value={c.id}>{c.description.slice(0, 60)}</option>
                ))}
            </select>
          </label>
          <label>
            Problema
            <input name="problema" className="input mt-1" placeholder="Prateleira sem trava" />
          </label>
          <label className="sm:col-span-2">
            Ação
            <input name="acao" required className="input mt-1" placeholder="Instalar travas e incluir prateleiras na inspeção mensal" />
          </label>
          <label>
            Responsável
            <select name="responsavel" className="input mt-1">
              <option value="">—</option>
              {(trabalhadores ?? []).map((t) => (
                <option key={t.id} value={t.id}>{t.full_name}</option>
              ))}
            </select>
          </label>
          <label>
            Prazo
            <input name="prazo" type="date" className="input mt-1" />
          </label>
          <div>
            <button className="btn">Criar ação</button>
          </div>
        </form>
      </section>
    </div>
  );
}
