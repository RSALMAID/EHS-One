/**
 * Ergonomia: critérios e regras da AEP trazidos do ErgoContexto (github.com/RSALMAID/ergocontexto).
 * A pontuação nunca esconde uma condição isolada grave: o nível é o pior item avaliado,
 * e condições críticas marcadas elevam o nível para pelo menos "Alto".
 */

export const NIVEIS = ["Adequado", "Atenção", "Alto", "Crítico"] as const;
export const NIVEL_P = ["P4 · Monitorar", "P3 · Planejar", "P2 · Priorizar", "P1 · Imediata"] as const;

/** Cor do selo de cada nível (-1 = dados insuficientes). */
export function corNivel(n: number | null | undefined) {
  if (n === 3) return "bg-red-100 text-red-800";
  if (n === 2) return "bg-orange-100 text-orange-800";
  if (n === 1) return "bg-amber-100 text-amber-800";
  if (n === 0) return "bg-emerald-100 text-emerald-800";
  return "bg-slate-100 text-slate-600";
}
export function rotuloNivel(n: number | null | undefined) {
  return n == null || n < 0 ? "Dados insuficientes" : NIVEIS[n];
}
export function rotuloPrioridade(p: number | null | undefined) {
  return p == null || p < 0 ? "—" : NIVEL_P[p];
}

export type Item = { k: string; t: string; m: string };
export type Categoria = { id: string; nome: string; m: string; itens: Item[] };

const BRUTO: { id: string; nome: string; m: string; itens: string[] }[] = [
  {
    id: "bio",
    nome: "Biomecânica",
    m: "REBA",
    itens: [
      "postura do tronco|REBA", "postura cervical|RULA", "posição dos ombros|RULA",
      "elevação e sustentação dos braços|RULA", "posição de cotovelos, punhos e mãos|RULA",
      "postura de membros inferiores|REBA", "trabalho ajoelhado ou agachado|REBA",
      "trabalho acima da linha dos ombros|REBA", "alcance horizontal e vertical|REBA", "postura estática|OWAS",
      "permanência em pé|OWAS", "permanência sentada|ROSA", "repetitividade|OCRA Checklist",
      "frequência dos movimentos|OCRA Checklist", "duração da exposição", "força aplicada|Strain Index",
      "tipo de pega|Strain Index", "uso de ferramentas de impacto|Strain Index",
      "vibração de mãos e braços|Medição de higiene ocupacional",
      "vibração de corpo inteiro|Medição de higiene ocupacional", "empurrar e puxar|Snook e Ciriello",
      "levantamento e transporte manual|Equação NIOSH",
      "movimentação de pessoas|Checklist de movimentação de pacientes",
      "torções durante manipulação de cargas|Equação NIOSH", "recuperação muscular",
    ],
  },
  {
    id: "org",
    nome: "Organização do trabalho",
    m: "SOBANE/Déparis",
    itens: [
      "ritmo", "metas", "pressão de tempo", "duração da jornada", "horas extras", "turnos", "trabalho noturno",
      "pausas", "alternância de tarefas", "monotonia", "simultaneidade", "retrabalho", "interrupções", "autonomia",
      "previsibilidade", "disponibilidade de recursos", "dimensionamento de equipe", "necessidade de improvisação",
    ],
  },
  {
    id: "cog",
    nome: "Fatores cognitivos e humanos",
    m: "EWA",
    itens: [
      "carga mental|NASA-TLX", "necessidade de atenção continuada", "quantidade de informações",
      "complexidade das decisões", "memória exigida", "alarmes", "interfaces homem-máquina",
      "clareza das instruções", "qualidade dos procedimentos", "comunicação", "passagem de turno", "distrações",
      "possibilidade de erro", "barreiras contra erro", "consequências de uma decisão incorreta",
      "fadiga mental|NASA-TLX", "variabilidade da tarefa",
    ],
  },
  {
    id: "amb",
    nome: "Ambiente",
    m: "Medição de higiene ocupacional",
    itens: [
      "iluminação", "reflexos e ofuscamento", "contraste", "ruído interferindo na comunicação", "temperatura",
      "calor radiante", "frio", "ventilação", "umidade", "qualidade do ar", "espaço disponível|QEC", "circulação",
      "piso", "acesso ao posto", "organização e limpeza",
    ],
  },
  {
    id: "mob",
    nome: "Mobiliário, equipamentos e ferramentas",
    m: "QEC",
    itens: [
      "cadeira|ROSA", "mesa|ROSA", "bancada", "apoios", "altura de trabalho", "regulagens", "monitores|ROSA",
      "dispositivos de comando", "pedais", "ferramentas", "peso das ferramentas", "empunhadura", "manutenção",
      "compatibilidade com luvas", "acesso para operação e manutenção", "adequação antropométrica",
    ],
  },
];

export const CATS: Categoria[] = BRUTO.map((c) => ({
  ...c,
  itens: c.itens.map((t, i) => {
    const [n, m] = t.split("|");
    return { k: `${c.id}_${i}`, t: n[0].toUpperCase() + n.slice(1), m: m ?? "" };
  }),
}));

/** Condições que se sobrepõem à média (c0…c12). */
export const CRIT = [
  "Postura extrema ou sustentada", "Força elevada", "Carga sem recurso auxiliar", "Ausência de recuperação",
  "Queixa recorrente", "Possível agravamento de saúde", "Consequência grave", "Improvisação crítica",
  "Falta de recurso essencial", "Risco de erro com consequência crítica", "Orientação do PCMSO",
  "Relação indicada em investigação de acidente", "Inadequação persistente após ação anterior",
];

/** Gatilhos para AET (NR-17). */
export const GAT: [string, string][] = [
  ["g0", "Necessidade de avaliação aprofundada"],
  ["g1", "Inadequação ou insuficiência da ação implantada"],
  ["g2", "Indicação do acompanhamento de saúde"],
  ["g3", "Possível relação entre acidente/doença e condição de trabalho"],
  ["g4", "Situação complexa ou multifatorial"],
  ["g5", "Divergência entre resultados"],
  ["g6", "Exposição crítica"],
  ["g7", "Mudança relevante de processo"],
];

export const ENC: [string, string][] = [
  ["medicao", "Medição"], ["metodo", "Método ergonômico específico"], ["aepdet", "AEP detalhada"],
  ["higiene", "Higiene ocupacional"], ["engenharia", "Engenharia"], ["saude", "Saúde ocupacional"],
  ["psico", "Psicologia organizacional"], ["fisio", "Fisioterapia"], ["ergonomista", "Profissional ergonomista"],
  ["evento", "Investigação de evento"],
];

/** Fatores adicionais de priorização (0 a 2 cada). */
export const PRIOF: [string, string][] = [
  ["freq", "Frequência"], ["dur", "Duração da exposição"], ["int", "Intensidade"],
  ["rec", "Falta de recuperação"], ["cons", "Consequência potencial"],
];

export const AET_DEC = ["Encaminhar para AET", "AET já em andamento", "AET não necessária (justificar)"];

export const OBS: [string, string][] = [
  ["prescrita", "Atividade prescrita (o que o procedimento diz)"],
  ["realizada", "Atividade efetivamente realizada"],
  ["procReal", "Diferença entre o procedimento e o trabalho real"],
  ["ciclos", "Número de ciclos observados"],
  ["variacoes", "Variações normais"],
  ["pior", "Pior condição razoavelmente previsível"],
  ["turnos", "Diferenças entre turnos"],
  ["estrategias", "Estratégias adotadas pelo trabalhador"],
  ["improvisacoes", "Improvisações"],
  ["dificuldades", "Dificuldades"],
  ["interferencias", "Interferências operacionais"],
  ["emergencia", "Situações de emergência"],
  ["recursos", "Recursos utilizados"],
];

export const PART: [string, string][] = [
  ["comoE", "Como a atividade realmente é feita (relato dos executantes)"],
  ["dificuldades", "Principais dificuldades percebidas"],
  ["regioes", "Regiões do corpo com desconforto (consolidado, sem identificar pessoas)"],
  ["momento", "Momento da jornada em que o desconforto aparece"],
  ["sugestoes", "Sugestões dos executantes"],
  ["divergencia", "Divergências entre avaliador e trabalhadores"],
  ["consulta", "Consulta coletiva por equipe (quem participou)"],
  ["devolutiva", "Devolutiva da avaliação aos trabalhadores"],
  ["confirmaMelhoria", "Confirmação da melhoria implantada (preencher depois das ações)"],
];

export const STATUS_AVAL: Record<string, string> = {
  rascunho: "Rascunho",
  revisao: "Em revisão",
  aprovada: "Aprovada",
};

export type Texto = Record<string, string>;
export type Marcas = Record<string, boolean>;

/** Conteúdo da AEP guardado em ergo_assessments.data. */
export type DadosAep = {
  f?: Texto; // item → "0".."3" ou "na"
  crit?: Marcas; // c0…c12
  gat?: Marcas; // gatilhos marcados à mão
  enc?: Marcas;
  prio?: Texto; // fator → "0".."2"
  obs?: Texto;
  part?: Texto;
  funcoes?: string;
  turno?: string;
  nExpostos?: string;
  provisoria?: string;
  provResp?: string;
  provValidade?: string;
  aetJust?: string;
  conclusao?: string;
  resp?: { nome?: string; qualificacao?: string; registro?: string };
  hist?: { em: string; acao: string; por: string; motivo?: string }[];
};

export type Classificacao = {
  cats: { id: string; nome: string; total: number; resp: number; pior: number; itens: (Item & { n: number })[] }[];
  nivel: number;
  p: number;
  motivos: string[];
  gat: { id: string; rot: string }[];
  metodos: { m: string; itens: string[] }[];
  crit: string[];
  totResp: number;
  tot: number;
  pontos: number;
};

/** Classificação da AEP, igual à do ErgoContexto (aepClasse + gatilho g0 da fase 16). */
export function classificarAep(d: DadosAep): Classificacao {
  const f = d.f ?? {};
  const cats = CATS.map((c) => {
    let resp = 0;
    let pior = -1;
    const itens: (Item & { n: number })[] = [];
    for (const i of c.itens) {
      const v = f[i.k];
      if (v === undefined || v === "" || v === "na") continue;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 3) continue;
      resp++;
      if (n > pior) pior = n;
      if (n >= 2) itens.push({ ...i, n });
    }
    return { id: c.id, nome: c.nome, total: c.itens.length, resp, pior, itens };
  });

  const marc = d.crit ?? {};
  const crit = Object.keys(marc)
    .filter((k) => marc[k])
    .map((k) => CRIT[Number(k.slice(1))])
    .filter(Boolean);

  const motivos: string[] = [];
  for (const c of cats) for (const i of c.itens) if (i.n === 3) motivos.push(`Item crítico em ${c.nome}: ${i.t}`);

  let nivel = Math.max(-1, ...cats.map((c) => c.pior));
  if (crit.length && nivel < 2) {
    nivel = 2;
    motivos.push(`Regra de prevalência: condição crítica marcada (${crit[0]}${crit.length > 1 ? " e outras" : ""})`);
  }

  const alto = cats.filter((c) => c.pior >= 2).length;
  const pontos = PRIOF.reduce((s, [k]) => s + (Number(d.prio?.[k]) || 0), 0);
  const nExp = Number(d.nExpostos) || 0;
  let p = nivel < 0 ? -1 : nivel;
  if (p >= 0) {
    if (pontos >= 7 && p < 3) p += 1;
    else if (nExp >= 10 && p < 3 && p >= 1) p += 1;
  }

  const gat: { id: string; rot: string }[] = [];
  if (nivel === 3) gat.push({ id: "g6", rot: "Exposição crítica" });
  if (alto >= 2) gat.push({ id: "g4", rot: `Situação complexa ou multifatorial (${alto} categorias em Alto/Crítico)` });
  if (marc.c12) gat.push({ id: "g1", rot: "Inadequação persistente após ação anterior" });
  if (marc.c10) gat.push({ id: "g2", rot: "Indicação do PCMSO / acompanhamento de saúde" });
  if (marc.c11) gat.push({ id: "g3", rot: "Possível relação com acidente/doença" });
  if (nivel >= 2 && (d.enc?.metodo || d.enc?.aepdet || pontos >= 7)) {
    gat.push({
      id: "g0",
      rot: `Necessidade de avaliação aprofundada (classificação ${NIVEIS[nivel]}${pontos >= 7 ? ", priorização alta" : ""})`,
    });
  }
  const manual = d.gat ?? {};
  for (const k of Object.keys(manual)) {
    if (!manual[k] || gat.some((g) => g.id === k)) continue;
    const g = GAT.find((x) => x[0] === k);
    if (g) gat.push({ id: k, rot: `${g[1]} (manual)` });
  }

  const mets: Record<string, string[]> = {};
  cats.forEach((c, ci) =>
    c.itens.forEach((i) => {
      const m = i.m || CATS[ci].m;
      (mets[m] = mets[m] ?? []).push(i.t);
    }),
  );
  const metodos = Object.keys(mets).map((m) => ({ m, itens: mets[m] }));
  if ((d.part?.regioes ?? "").trim()) {
    metodos.push({ m: "Mapa Corporal de Corlett", itens: ["desconforto relatado pelos trabalhadores"] });
  }

  const totResp = cats.reduce((s, c) => s + c.resp, 0);
  const tot = cats.reduce((s, c) => s + c.total, 0);
  return { cats, nivel, p, motivos, gat, metodos, crit, totResp, tot, pontos };
}

/** O que falta para aprovar a AEP (vazio = pode aprovar). */
export function pendenciasAep(
  d: DadosAep,
  c: Classificacao,
  ctx: { temPosto: boolean; temAcao: boolean; aetDecisao: string | null },
) {
  const m: string[] = [];
  if (!ctx.temPosto) m.push("vincule um posto de trabalho");
  if (!(d.obs?.prescrita ?? "").trim() || !(d.obs?.realizada ?? "").trim()) {
    m.push("registre a atividade prescrita e a realizada");
  }
  if (c.totResp < c.tot / 2) m.push(`avalie ao menos metade dos itens (${c.totResp} de ${c.tot})`);
  if (c.gat.length) {
    if (!ctx.aetDecisao) m.push("há gatilho para AET: registre a decisão sobre a AET");
    else if (/^AET não/.test(ctx.aetDecisao) && !(d.aetJust ?? "").trim()) {
      m.push("justifique por que a AET não é necessária apesar dos gatilhos");
    }
  }
  if (c.nivel === 3) {
    if (!(d.provisoria ?? "").trim()) m.push("informe a medida provisória");
    if (!(d.provResp ?? "").trim()) m.push("controle provisório sem responsável");
    if (!d.provValidade) m.push("controle provisório sem validade");
    if (!ctx.temAcao) m.push("crie a ação definitiva no Plano de ação");
  }
  if (!(d.resp?.nome ?? "").trim()) m.push("informe o responsável técnico");
  return m;
}

export function numeroErgo(tipo: string, n: number) {
  return `${tipo.toUpperCase()} ${String(n).padStart(4, "0")}`;
}

/** Lê do formulário o conteúdo da AEP (campos com nome "grupo.chave"). */
export function dadosDoFormulario(fd: FormData, anterior: DadosAep): DadosAep {
  const txt = (n: string) => String(fd.get(n) ?? "").trim();
  const grupoTxt = (g: string, chaves: string[]) =>
    Object.fromEntries(chaves.map((k) => [k, txt(`${g}.${k}`)]).filter(([, v]) => v)) as Texto;
  const grupoMarca = (g: string, chaves: string[]) =>
    Object.fromEntries(chaves.filter((k) => fd.get(`${g}.${k}`) === "on").map((k) => [k, true])) as Marcas;

  return {
    ...anterior,
    f: grupoTxt("f", CATS.flatMap((c) => c.itens.map((i) => i.k))),
    crit: grupoMarca("crit", CRIT.map((_, i) => `c${i}`)),
    gat: grupoMarca("gat", GAT.map(([k]) => k)),
    enc: grupoMarca("enc", ENC.map(([k]) => k)),
    prio: grupoTxt("prio", PRIOF.map(([k]) => k)),
    obs: grupoTxt("obs", OBS.map(([k]) => k)),
    part: grupoTxt("part", PART.map(([k]) => k)),
    funcoes: txt("funcoes"),
    turno: txt("turno"),
    nExpostos: txt("nExpostos"),
    provisoria: txt("provisoria"),
    provResp: txt("provResp"),
    provValidade: txt("provValidade"),
    aetJust: txt("aetJust"),
    conclusao: txt("conclusao"),
    resp: { nome: txt("resp.nome"), qualificacao: txt("resp.qualificacao"), registro: txt("resp.registro") },
  };
}
