import { hoje } from "./datas";
import { createClient } from "./supabase/server";

export const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MILHAO = 1_000_000;

export type Mes = {
  mes: number; // 0 a 11
  hht: number | null;
  trabalhadores: number | null;
  eventos: number; // todos os eventos (acidentes, incidentes, quase acidentes, ambientais)
  desvios: number;
  comLesao: number; // acidentes com e sem afastamento
  comAfastamento: number;
  dias: number; // perdidos + debitados
  tf: number | null;
  tg: number | null;
};

/** TF = acidentes × 1.000.000 / HHT; TG = (dias perdidos + debitados) × 1.000.000 / HHT (NBR 14280). */
export const taxa = (n: number, hht: number | null) => (hht ? (n * MILHAO) / hht : null);
export const fmt = (n: number | null, casas = 2) =>
  n === null ? "—" : n.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });

export type FiltroPainel = { unidade?: string | null; setor?: string | null };

type Rpc = {
  meses: { mes: number; hht: number | null; trabalhadores: number | null; eventos: number; desvios: number; comLesao: number; comAfastamento: number; dias: number }[];
  porTipo: Record<string, number> | null;
  acoes: { abertas: number; atrasadas: number; concluidasNoAno: number };
  inspecoes: { concluidas: number; conformes: number; naoConformidades: number; porMes: [number, number][] };
  dds: { realizados: number; presencas: number; porMes: number[] };
};

/**
 * Tudo o que o Painel mostra para um ano, com filtro opcional de unidade ou setor.
 * Usa a função do banco painel_indicadores (0021), que também atende o perfil Executivo.
 * Se o banco ainda não tem a 0021, cai nas consultas antigas (sem filtro).
 */
export async function indicadores(orgId: string, ano: number, filtro: FiltroPainel = {}) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("painel_indicadores", {
    p_org: orgId,
    p_ano: ano,
    p_unidade: filtro.unidade || null,
    p_setor: filtro.setor || null,
  });
  if (!error && data) return montar(data as Rpc);
  if (error && !["PGRST202", "42883"].includes(error.code ?? "")) {
    console.error("painel_indicadores falhou:", error);
  }
  return indicadoresDireto(orgId, ano);
}

function montar(r: Rpc) {
  const meses: Mes[] = r.meses.map((m) => ({
    ...m,
    hht: m.hht === null ? null : Number(m.hht),
    tf: taxa(m.comLesao, m.hht === null ? null : Number(m.hht)),
    tg: taxa(m.dias, m.hht === null ? null : Number(m.hht)),
  }));
  const soma = (f: (m: Mes) => number) => meses.reduce((s, m) => s + f(m), 0);
  const hhtAno = soma((m) => m.hht ?? 0) || null;
  const total = {
    hht: hhtAno,
    comLesao: soma((m) => m.comLesao),
    comAfastamento: soma((m) => m.comAfastamento),
    dias: soma((m) => m.dias),
    mesesSemHht: meses.filter((m) => m.hht === null && (m.comLesao > 0 || m.dias > 0)).length,
  };
  const c = r.inspecoes.conformes;
  const n = r.inspecoes.naoConformidades;
  return {
    meses,
    total,
    tf: taxa(total.comLesao, hhtAno),
    tg: taxa(total.dias, hhtAno),
    porTipo: r.porTipo ?? {},
    acoes: r.acoes,
    inspecoes: { concluidas: r.inspecoes.concluidas, naoConformidades: n, conformidade: c + n ? Math.round((c / (c + n)) * 100) : null },
    dds: { realizados: r.dds.realizados, presencas: r.dds.presencas },
    conformidadeMes: r.inspecoes.porMes.map(([s, nc]) => (s + nc ? Math.round((s / (s + nc)) * 100) : null)),
    ddsMes: r.dds.porMes,
  };
}

export type Indicadores = Awaited<ReturnType<typeof indicadores>>;

/** Unidades e setores para os filtros do Painel. Lista vazia se o banco não tem a 0021. */
export async function filtrosPainel(orgId: string) {
  const supabase = await createClient();
  const { data } = await supabase.rpc("painel_filtros", { p_org: orgId });
  const f = data as { unidades: { id: string; nome: string }[]; setores: { id: string; nome: string; unidade: string | null }[] } | null;
  return { unidades: f?.unidades ?? [], setores: f?.setores ?? [] };
}

/** Consultas antigas (antes da 0021). Cada consulta respeita a RLS (só a equipe vê). */
async function indicadoresDireto(orgId: string, ano: number) {
  const supabase = await createClient();
  const ini = `${ano}-01-01`;
  const fim = `${ano + 1}-01-01`;
  const [{ data: hht }, { data: eventos }, { data: acoes }, { data: inspecoes }, { data: dds }] = await Promise.all([
    supabase.from("hht_records").select("month, workers_count, hours_worked").eq("organization_id", orgId).gte("month", ini).lt("month", fim),
    supabase
      .from("events")
      .select("kind, occurred_at, lost_days, debited_days, status")
      .eq("organization_id", orgId)
      .neq("status", "cancelado")
      .gte("occurred_at", ini)
      .lt("occurred_at", fim),
    supabase.from("actions").select("status, due_date, closed_at").eq("organization_id", orgId),
    supabase
      .from("inspections")
      .select("status, inspected_on, inspection_answers(answer)")
      .eq("organization_id", orgId)
      .gte("inspected_on", ini)
      .lt("inspected_on", fim),
    supabase
      .from("dds_talks")
      .select("id, held_on, dds_attendances(confirmed_at)")
      .eq("organization_id", orgId)
      .gte("held_on", ini)
      .lt("held_on", fim),
  ]);

  const meses: Mes[] = MESES.map((_, mes) => ({
    mes,
    hht: null,
    trabalhadores: null,
    eventos: 0,
    desvios: 0,
    comLesao: 0,
    comAfastamento: 0,
    dias: 0,
    tf: null,
    tg: null,
  }));
  for (const h of hht ?? []) {
    const m = meses[Number(h.month.slice(5, 7)) - 1];
    m.hht = Number(h.hours_worked);
    m.trabalhadores = h.workers_count;
  }
  const porTipo: Record<string, number> = {};
  for (const e of eventos ?? []) {
    porTipo[e.kind] = (porTipo[e.kind] ?? 0) + 1;
    // mês no fuso de Brasília
    const mes = Number(new Date(e.occurred_at).toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).slice(5, 7)) - 1;
    const m = meses[mes];
    if (e.kind.startsWith("desvio")) m.desvios++;
    else m.eventos++;
    if (e.kind === "acidente_com_afastamento" || e.kind === "acidente_sem_afastamento") m.comLesao++;
    if (e.kind === "acidente_com_afastamento") m.comAfastamento++;
    m.dias += (e.lost_days ?? 0) + (e.debited_days ?? 0);
  }
  for (const m of meses) {
    m.tf = taxa(m.comLesao, m.hht);
    m.tg = taxa(m.dias, m.hht);
  }
  const soma = (f: (m: Mes) => number) => meses.reduce((s, m) => s + f(m), 0);
  const hhtAno = soma((m) => m.hht ?? 0) || null;
  const total = {
    hht: hhtAno,
    comLesao: soma((m) => m.comLesao),
    comAfastamento: soma((m) => m.comAfastamento),
    dias: soma((m) => m.dias),
    // Meses com acidente mas sem HHT ficam fora da taxa: avisa na tela.
    mesesSemHht: meses.filter((m) => m.hht === null && (m.comLesao > 0 || m.dias > 0)).length,
  };

  const h = hoje();
  const lista = acoes ?? [];
  const aberta = (s: string) => s !== "concluida" && s !== "cancelada";
  const acoesResumo = {
    abertas: lista.filter((a) => aberta(a.status)).length,
    atrasadas: lista.filter((a) => aberta(a.status) && a.due_date && a.due_date < h).length,
    concluidasNoAno: lista.filter((a) => a.status === "concluida" && a.closed_at?.startsWith(String(ano))).length,
  };

  const respostas = (inspecoes ?? []).flatMap((i) => (i.inspection_answers as { answer: string | null }[]) ?? []);
  const conformes = respostas.filter((r) => r.answer === "conforme").length;
  const ncs = respostas.filter((r) => r.answer === "nao_conforme").length;
  const inspecoesResumo = {
    concluidas: (inspecoes ?? []).filter((i) => i.status === "concluida").length,
    naoConformidades: ncs,
    conformidade: conformes + ncs ? Math.round((conformes / (conformes + ncs)) * 100) : null,
  };

  // Por mês: conformidade das inspeções (%) e DDS realizados.
  const conformidadeMes = MESES.map((_, i) => {
    const r = (inspecoes ?? [])
      .filter((x) => Number(x.inspected_on.slice(5, 7)) - 1 === i)
      .flatMap((x) => (x.inspection_answers as { answer: string | null }[]) ?? []);
    const c = r.filter((a) => a.answer === "conforme").length;
    const n = r.filter((a) => a.answer === "nao_conforme").length;
    return c + n ? Math.round((c / (c + n)) * 100) : null;
  });
  const ddsMes = MESES.map((_, i) => (dds ?? []).filter((d) => Number(d.held_on.slice(5, 7)) - 1 === i).length);

  const presencas = (dds ?? []).flatMap((d) => (d.dds_attendances as { confirmed_at: string | null }[]) ?? []);
  const ddsResumo = {
    realizados: dds?.length ?? 0,
    presencas: presencas.filter((p) => p.confirmed_at).length,
  };

  return {
    meses,
    total,
    tf: taxa(total.comLesao, hhtAno),
    tg: taxa(total.dias, hhtAno),
    porTipo,
    acoes: acoesResumo,
    inspecoes: inspecoesResumo,
    dds: ddsResumo,
    conformidadeMes,
    ddsMes,
  };
}
