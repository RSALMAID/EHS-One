import { hoje } from "./datas";
import { createClient } from "./supabase/server";

export const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

const MILHAO = 1_000_000;

/** TF = acidentes com lesão × 1.000.000 ÷ HHT; TG = (dias perdidos + debitados) × 1.000.000 ÷ HHT (NBR 14280). */
export const taxa = (n: number, hht: number | null) => (hht ? (n * MILHAO) / hht : null);
export const fmt = (n: number | null, casas = 2) =>
  n === null ? "—" : n.toLocaleString("pt-BR", { minimumFractionDigits: casas, maximumFractionDigits: casas });
/** Percentual inteiro; sem base, null. */
export const pct = (parte: number, todo: number) => (todo ? Math.round((parte / todo) * 100) : null);

export type Mes = {
  mes: number; // 0 a 11
  hht: number | null; // horas trabalhadas lançadas (null = sem lançamento ou filtro por setor)
  trabalhadores: number | null;
  eventos: number; // todos os eventos (acidentes, incidentes, quase acidentes, ambientais)
  desvios: number;
  comLesao: number; // acidentes com e sem afastamento
  comAfastamento: number;
  dias: number; // perdidos + debitados
  tf: number | null;
  tg: number | null;
};

export type FiltroPainel = { unidade?: string | null; setor?: string | null };

export type BlocoEventos = { abertos: number; emInvestigacao: number; investigacaoAtrasada: number };
export type BlocoAcoes = {
  abertas: number;
  atrasadas: number;
  concluidasNoAno: number;
  aguardandoValidacao?: number;
  reprogramadas?: number;
  noPrazo?: number;
  eficaciaPendente?: number;
  eficaciaVencida?: number;
  eficazes?: number;
  naoEficazes?: number;
  porOrigem?: { ocorrencia: number; inspecao: number; pgr: number };
};
export type BlocoPgr = {
  tamanho: number;
  total: number;
  reavaliar: number;
  porSituacao: Record<string, number>;
  porFaixa: { nome: string; n: number }[];
};
export type BlocoAprPt = {
  aprAno: number;
  aprPorSituacao: Record<string, number>;
  aprEmExecucao: number;
  aprEmRevisao: number;
  ptAno: number;
  ptPorSituacao: Record<string, number>;
  ptLiberadas: number;
  ptSuspensas: number;
};
export type BlocoEpi = { entregasAno: number; unidadesAno: number; itens: number; caVencido: number; caVence30: number; estoqueBaixo: number };

type Rpc = {
  versao?: number;
  meses: { mes: number; hht?: number | string | null; trabalhadores?: number | null; eventos: number; desvios: number; comLesao: number; comAfastamento: number; dias: number }[];
  porTipo: Record<string, number> | null;
  eventos?: BlocoEventos | null;
  acoes: BlocoAcoes | null;
  pgr?: BlocoPgr | null;
  aprPt?: BlocoAprPt | null;
  epi?: BlocoEpi | null;
  /** Do SQL 0061 (antes, consulta direta). */
  inspecoes?: { concluidas: number; conformes: number; naoConformidades: number; porMes: [number, number][] } | null;
};

/** % de atendimento = Sim ÷ (Sim + Não); sem respostas aplicáveis, null. */
const atendimento = (sim: number, nao: number) => pct(sim, sim + nao);

/**
 * Tudo o que o Painel mostra para um ano, com filtro opcional de unidade ou setor.
 * Usa a função do banco painel_indicadores: desde o SQL 0061 ela calcula todos os blocos (PGR, APR e PT, EPI,
 * eventos, ações, checklists e horas trabalhadas) e só devolve os blocos dos módulos liberados.
 * Com a função antiga (antes do 0061), os blocos novos ficam vazios e os checklists vêm de consulta direta.
 */
export async function indicadores(orgId: string, ano: number, filtro: FiltroPainel = {}) {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("painel_indicadores", {
    p_org: orgId,
    p_ano: ano,
    p_unidade: filtro.unidade || null,
    p_setor: filtro.setor || null,
  });
  if (!error && data) {
    const r = montar(data as Rpc);
    return r.completo ? r : { ...r, inspecoes: r.inspecoes ?? (await checklistsDireto(orgId, ano, filtro)) };
  }
  if (error && !["PGRST202", "42883"].includes(error.code ?? "")) {
    console.error("painel_indicadores falhou:", error);
  }
  return indicadoresDireto(orgId, ano);
}

function totais(meses: Mes[]) {
  const soma = (f: (m: Mes) => number) => meses.reduce((s, m) => s + f(m), 0);
  const hht = soma((m) => m.hht ?? 0) || null;
  return {
    hht,
    comLesao: soma((m) => m.comLesao),
    comAfastamento: soma((m) => m.comAfastamento),
    dias: soma((m) => m.dias),
    // Meses com acidente ou dias, mas sem horas lançadas, ficam fora da taxa: a tela avisa.
    mesesSemHht: meses.filter((m) => m.hht === null && (m.comLesao > 0 || m.dias > 0)).length,
  };
}

function montar(r: Rpc) {
  const meses: Mes[] = r.meses.map((m) => {
    const hht = m.hht === null || m.hht === undefined ? null : Number(m.hht);
    return {
      mes: m.mes,
      hht,
      trabalhadores: m.trabalhadores ?? null,
      eventos: m.eventos,
      desvios: m.desvios,
      comLesao: m.comLesao,
      comAfastamento: m.comAfastamento,
      dias: m.dias,
      tf: taxa(m.comLesao, hht),
      tg: taxa(m.dias, hht),
    };
  });
  const total = totais(meses);
  const i = r.inspecoes;
  const inspecoes = i
    ? {
        concluidas: i.concluidas,
        naoConformidades: i.naoConformidades,
        atendimento: atendimento(i.conformes, i.naoConformidades),
        atendimentoMes: i.porMes.map(([sim, nao]) => atendimento(sim, nao)),
      }
    : null;
  return {
    completo: (r.versao ?? 0) >= 61,
    meses,
    total,
    tf: taxa(total.comLesao, total.hht),
    tg: taxa(total.dias, total.hht),
    porTipo: r.porTipo ?? {},
    temEventos: r.versao ? r.porTipo !== null : true,
    eventos: r.eventos ?? null,
    acoes: r.acoes ?? null,
    pgr: r.pgr ?? null,
    aprPt: r.aprPt ?? null,
    epi: r.epi ?? null,
    inspecoes,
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

/** Consultas diretas (banco sem a função do painel). Cada consulta respeita a RLS (só a equipe vê). */
async function indicadoresDireto(orgId: string, ano: number) {
  const supabase = await createClient();
  const ini = `${ano}-01-01`;
  const fim = `${ano + 1}-01-01`;
  const [{ data: eventos }, { data: acoes }] = await Promise.all([
    supabase
      .from("events")
      .select("kind, occurred_at, lost_days, debited_days, status")
      .eq("organization_id", orgId)
      .neq("status", "cancelado")
      .gte("occurred_at", ini)
      .lt("occurred_at", fim),
    supabase.from("actions").select("status, due_date, closed_at").eq("organization_id", orgId),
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

  const h = hoje();
  const lista = acoes ?? [];
  const aberta = (s: string) => s !== "concluida" && s !== "cancelada";
  const acoesResumo = {
    abertas: lista.filter((a) => aberta(a.status)).length,
    atrasadas: lista.filter((a) => aberta(a.status) && a.due_date && a.due_date < h).length,
    concluidasNoAno: lista.filter((a) => a.status === "concluida" && a.closed_at?.startsWith(String(ano))).length,
  };

  return {
    completo: false,
    meses,
    total: totais(meses),
    tf: null,
    tg: null,
    porTipo,
    temEventos: true,
    eventos: null,
    acoes: acoesResumo as BlocoAcoes | null,
    pgr: null,
    aprPt: null,
    epi: null,
    inspecoes: null,
  };
}

/**
 * Checklists do ano: concluídos e % de atendimento (Sim ÷ (Sim + Não)), total e por mês.
 * Consulta direta com a RLS: sem o módulo, sem a 0053 ou sem acesso, devolve null (o cartão some).
 */
async function checklistsDireto(orgId: string, ano: number, filtro: FiltroPainel) {
  const supabase = await createClient();
  let setores: string[] | null = null;
  if (filtro.setor) setores = [filtro.setor];
  else if (filtro.unidade) {
    const { data } = await supabase.from("sectors").select("id").eq("organization_id", orgId).eq("unit_id", filtro.unidade);
    setores = (data ?? []).map((x) => x.id);
  }
  let q = supabase
    .from("inspections")
    .select("status, inspected_on, inspection_answers(answer)")
    .eq("organization_id", orgId)
    .gte("inspected_on", `${ano}-01-01`)
    .lt("inspected_on", `${ano + 1}-01-01`);
  if (setores) q = q.in("sector_id", setores.length ? setores : ["00000000-0000-0000-0000-000000000000"]);
  const { data, error } = await q;
  if (error || !data?.length) return null;
  const porMes = MESES.map(() => [0, 0]);
  let sim = 0;
  let nao = 0;
  for (const i of data) {
    const m = Number(i.inspected_on.slice(5, 7)) - 1;
    for (const a of (i.inspection_answers as { answer: string | null }[]) ?? []) {
      if (a.answer === "conforme") {
        sim++;
        porMes[m][0]++;
      } else if (a.answer === "nao_conforme") {
        nao++;
        porMes[m][1]++;
      }
    }
  }
  return {
    concluidas: data.filter((i) => i.status === "concluida").length,
    naoConformidades: nao,
    atendimento: atendimento(sim, nao),
    atendimentoMes: porMes.map(([s, n]) => atendimento(s, n)),
  };
}
