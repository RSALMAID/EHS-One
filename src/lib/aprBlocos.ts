// Blocos da APR digital (0040). Textos, ícones e opções próprios do EHS One.
// As opções são sugestões gerais de partida: os critérios e controles de cada atividade
// requerem validação local pelo responsável técnico antes de a APR ser aprovada.

export type Opcao = { id: string; rotulo: string };
export type Perigo = { id: string; nome: string; icone: string; riscos: Opcao[]; controles: Opcao[]; livre?: boolean };

const o = (...pares: [string, string][]): Opcao[] => pares.map(([id, rotulo]) => ({ id, rotulo }));

export const PERIGOS: Perigo[] = [
  {
    id: "altura", nome: "Altura", icone: "altura",
    riscos: o(["queda_pessoa", "Queda de pessoa"], ["queda_material", "Queda de material sobre quem está embaixo"], ["superficie_fragil", "Superfície frágil"]),
    controles: o(["ancoragem", "Ponto de ancoragem definido"], ["cinto", "Cinto com dois talabartes"], ["plataforma", "Plataforma ou andaime inspecionado"], ["isolamento_baixo", "Área de baixo isolada"], ["resgate", "Plano de resgate conhecido"]),
  },
  {
    id: "eletrico", nome: "Eletricidade", icone: "eletrico",
    riscos: o(["choque", "Choque elétrico"], ["arco", "Arco elétrico"], ["energizacao", "Energização inesperada"]),
    controles: o(["desenergizar", "Circuito desenergizado e bloqueado"], ["teste_tensao", "Ausência de tensão testada"], ["aterramento", "Aterramento temporário"], ["ferramenta_isolada", "Ferramentas isoladas"]),
  },
  {
    id: "quente", nome: "Calor e fogo", icone: "quente",
    riscos: o(["queimadura", "Queimadura"], ["incendio", "Início de incêndio"], ["fagulhas", "Projeção de fagulhas"]),
    controles: o(["retirar_inflamaveis", "Inflamáveis retirados ou protegidos"], ["extintor", "Extintor ao lado"], ["observador", "Observador de fogo"], ["ronda", "Ronda depois do término"]),
  },
  {
    id: "confinado", nome: "Espaço fechado", icone: "confinado",
    riscos: o(["falta_oxigenio", "Falta de oxigênio"], ["gases", "Gases tóxicos ou inflamáveis"], ["dificil_saida", "Saída difícil"]),
    controles: o(["medicao", "Atmosfera medida"], ["ventilacao", "Ventilação funcionando"], ["vigia", "Vigia do lado de fora"], ["resgate_pronto", "Equipe de resgate disponível"]),
  },
  {
    id: "movel", nome: "Veículos e máquinas", icone: "movel",
    riscos: o(["atropelamento", "Atropelamento"], ["prensamento", "Prensamento entre máquina e estrutura"], ["tombamento", "Tombamento"]),
    controles: o(["rota_isolada", "Rota separada de pedestres"], ["sinaleiro", "Sinaleiro"], ["distancia", "Distância segura combinada"], ["re_sonora", "Alarme e sinalização do equipamento"]),
  },
  {
    id: "carga", nome: "Movimentação de carga", icone: "carga",
    riscos: o(["queda_carga", "Queda da carga"], ["esmagamento", "Esmagamento"], ["balanco", "Balanço descontrolado"]),
    controles: o(["plano_icamento", "Plano de içamento"], ["acessorios", "Cintas e cabos inspecionados"], ["area_giro", "Área de giro isolada"], ["operador_habilitado", "Operador habilitado"]),
  },
  {
    id: "quimico", nome: "Produtos químicos", icone: "quimico",
    riscos: o(["inalacao", "Inalação"], ["contato_pele", "Contato com pele ou olhos"], ["reacao", "Reação ou vazamento"]),
    controles: o(["fispq", "Ficha de segurança conhecida"], ["ventilacao_local", "Ventilação no local"], ["contencao", "Contenção de vazamento"], ["lava_olhos", "Lava-olhos acessível"]),
  },
  {
    id: "mecanico", nome: "Cortes e partes móveis", icone: "mecanico",
    riscos: o(["corte", "Corte ou perfuração"], ["arrastamento", "Arrastamento por parte móvel"], ["projecao", "Projeção de partículas"]),
    controles: o(["protecao_fixa", "Proteções no lugar"], ["parada_total", "Máquina parada e travada"], ["ferramenta_adequada", "Ferramenta adequada"]),
  },
  {
    id: "escavacao", nome: "Escavação e solo", icone: "escavacao",
    riscos: o(["soterramento", "Soterramento"], ["interferencia", "Rede enterrada atingida"], ["queda_vala", "Queda na vala"]),
    controles: o(["escoramento", "Escoramento ou talude"], ["mapa_interferencias", "Interferências verificadas"], ["acesso_vala", "Acesso e saída seguros"]),
  },
  {
    id: "ruido_calor", nome: "Ruído e calor ambiente", icone: "ruido_calor",
    riscos: o(["ruido", "Ruído alto"], ["estresse_termico", "Estresse térmico"], ["vibracao", "Vibração"]),
    controles: o(["pausas", "Pausas e hidratação"], ["revezamento", "Revezamento da equipe"], ["protecao_auditiva", "Proteção auditiva"]),
  },
  {
    id: "ergonomia", nome: "Esforço e postura", icone: "ergonomia",
    riscos: o(["esforco", "Esforço excessivo"], ["postura", "Postura forçada"], ["repeticao", "Movimento repetitivo"]),
    controles: o(["auxilio_mecanico", "Auxílio mecânico"], ["carga_dividida", "Carga dividida entre pessoas"], ["revezamento_tarefa", "Revezamento"]),
  },
  {
    id: "biologico", nome: "Animais, plantas e insetos", icone: "biologico",
    riscos: o(["picada", "Picada ou mordida"], ["alergia", "Reação alérgica"], ["vegetacao", "Vegetação cortante"]),
    controles: o(["inspecao_area", "Inspeção prévia da área"], ["repelente", "Repelente e vestimenta adequada"], ["kit_primeiros", "Primeiros socorros acessíveis"]),
  },
  { id: "outros", nome: "Outros perigos", icone: "outros", riscos: [], controles: [], livre: true },
];

/** Condições pessoais: três perguntas. Qualquer "Não" impede a assinatura. */
export const LIMITACOES: { id: string; pergunta: string }[] = [
  { id: "aptidao", pergunta: "A equipe está apta a fazer esta atividade?" },
  { id: "treinamento", pergunta: "Todos têm o treinamento específico para ela?" },
  { id: "escopo", pergunta: "Todos entenderam o que será feito e como?" },
];

export const CLIMA: Opcao[] = o(
  ["bom", "Tempo firme"], ["chuva", "Chuva"], ["vento", "Vento forte"], ["calor", "Calor intenso"],
  ["visibilidade", "Pouca visibilidade"], ["noite", "Trabalho noturno"], ["raios", "Risco de raios"], ["outro", "Outra condição"],
);

export const EPIS_ESPECIFICOS: Opcao[] = o(
  ["respiratoria", "Proteção respiratória"], ["facial", "Protetor facial"], ["antichama", "Vestimenta antichama"],
  ["arco", "Proteção contra arco elétrico"], ["cinto", "Cinturão de segurança"], ["quimico", "Vestimenta e luvas para químicos"],
  ["perneira", "Perneiras e avental"], ["auricular", "Proteção auditiva reforçada"],
);

export type RespostaPerigo = {
  presente: boolean;
  riscos: string[];
  controles: string[];
  outro_risco?: string;
  outro_controle?: string;
  // só para "Outros perigos"
  descricao?: string;
  risco_texto?: string;
  controle_texto?: string;
};

export type Blocos = {
  geral?: { posto_emergencia?: string };
  limitacoes?: Record<string, boolean | null | string>;
  ambiente?: { condicao?: string; condicao_outra?: string; existe_risco?: boolean | null; medidas?: string };
  perigos?: Record<string, RespostaPerigo>;
  epis?: { nenhum?: boolean; selecionados?: string[]; outros?: string; cadastro?: EpiCadastro[] };
  entrega?: { local_seguro?: boolean; area_limpa?: boolean; recebido_por?: string; em?: string };
  energias?: {
    precisa?: boolean | null;
    fonte?: string;
    executado?: boolean | null;
    cadeado_etiqueta?: string;
    residual?: boolean | null;
    residual_descricao?: string;
    fotos?: FotoBloqueio[];
  };
};

/** EPI do cadastro da empresa escolhido na APR, com o CA e a validade do CA no dia. */
export type EpiCadastro = { id: string; nome: string; ca: string | null; validade: string | null };

/** Foto de evidência do bloqueio: caminho no bucket "evidencias" (<empresa>/apr/<apr>/…). */
export type FotoBloqueio = { caminho: string; nome: string };
export const FOTOS_BLOQUEIO_MAX = 4;
export const FOTO_BLOQUEIO_BYTES = 8 * 1024 * 1024;

/** As sete abas, na ordem do assistente. */
export const PASSOS = [
  { n: 1, nome: "Geral" },
  { n: 2, nome: "Condições pessoais" },
  { n: 3, nome: "Meteorologia" },
  { n: 4, nome: "Perigos" },
  { n: 5, nome: "EPI" },
  { n: 6, nome: "Bloqueios" },
  { n: 7, nome: "Responsáveis" },
] as const;

const txt = (f: FormData, k: string, max = 500) => String(f.get(k) ?? "").trim().slice(0, max);
const marcados = (f: FormData, k: string, validos: Opcao[]) => {
  const ids = new Set(validos.map((v) => v.id));
  return f.getAll(k).map(String).filter((v) => ids.has(v));
};
const simNao = (f: FormData, k: string): boolean | null => {
  const v = f.get(k);
  return v === "sim" ? true : v === "nao" ? false : null;
};

/** Lê um perigo do formulário. Sem resposta Sim/Não devolve null. */
export function lerPerigo(id: string, f: FormData): RespostaPerigo | null {
  const p = PERIGOS.find((x) => x.id === id);
  const presente = simNao(f, "presente");
  if (!p || presente === null) return null;
  if (!presente) return { presente: false, riscos: [], controles: [] };
  if (p.livre) {
    return {
      presente: true, riscos: [], controles: [],
      descricao: txt(f, "descricao", 200), risco_texto: txt(f, "risco_texto", 300), controle_texto: txt(f, "controle_texto", 300),
    };
  }
  return {
    presente: true,
    riscos: marcados(f, "riscos", p.riscos),
    controles: marcados(f, "controles", p.controles),
    outro_risco: txt(f, "outro_risco", 300),
    outro_controle: txt(f, "outro_controle", 300),
  };
}

/** Lê um passo (menos o 4, que é por perigo) e devolve a chave e o valor do bloco. */
export function lerBloco(passo: number, f: FormData): [keyof Blocos, Blocos[keyof Blocos]] | null {
  if (passo === 1) return ["geral", { posto_emergencia: txt(f, "posto_emergencia", 200) }];
  if (passo === 2) {
    const v: Record<string, boolean | null | string> = {};
    for (const l of LIMITACOES) v[l.id] = simNao(f, l.id);
    v.obs = txt(f, "obs");
    return ["limitacoes", v];
  }
  if (passo === 3) {
    return ["ambiente", {
      condicao: marcados(f, "condicao", CLIMA)[0] ?? "", condicao_outra: txt(f, "condicao_outra", 200),
      existe_risco: simNao(f, "existe_risco"), medidas: txt(f, "medidas"),
    }];
  }
  if (passo === 5) {
    return ["epis", { nenhum: f.get("nenhum") === "on", selecionados: marcados(f, "epis", EPIS_ESPECIFICOS), outros: txt(f, "outros", 300) }];
  }
  if (passo === 6) {
    return ["energias", {
      precisa: simNao(f, "precisa"), fonte: txt(f, "fonte", 200), executado: simNao(f, "executado"),
      cadeado_etiqueta: txt(f, "cadeado_etiqueta", 120), residual: simNao(f, "residual"), residual_descricao: txt(f, "residual_descricao"),
    }];
  }
  return null;
}

type Cabecalho = { title?: string | null; description?: string | null; location?: string | null };

/** O que falta responder em cada aba (vazio = aba completa). Usado para travar o avanço e, depois, a finalização. */
export function pendencias(c: Cabecalho, b: Blocos): Record<number, string[]> {
  const r: Record<number, string[]> = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
  if (!c.title?.trim()) r[1].push("Diga qual é a tarefa.");
  if (!c.description?.trim()) r[1].push("Descreva a operação a realizar.");
  if (!c.location?.trim()) r[1].push("Informe a localização técnica.");
  if (!b.geral?.posto_emergencia?.trim()) r[1].push("Informe o posto de emergência.");

  for (const l of LIMITACOES) {
    const v = b.limitacoes?.[l.id];
    if (v === undefined || v === null) r[2].push(`Responda: ${l.pergunta}`);
    else if (v === false) r[2].push(`Aviso: "${l.pergunta}" está como Não, o que impede a assinatura.`);
  }

  const a = b.ambiente;
  if (!a?.condicao) r[3].push("Escolha a condição do tempo.");
  else if (a.condicao === "outro" && !a.condicao_outra?.trim()) r[3].push("Descreva a outra condição.");
  if (a?.existe_risco === undefined || a?.existe_risco === null) r[3].push("Responda se existe risco.");
  else if (a.existe_risco && !a.medidas?.trim()) r[3].push("Descreva as medidas adotadas.");

  for (const p of PERIGOS) {
    const v = b.perigos?.[p.id];
    if (!v) { r[4].push(`${p.nome}: responda Sim ou Não.`); continue; }
    if (!v.presente) continue;
    if (p.livre) {
      if (!v.descricao?.trim() || !v.risco_texto?.trim() || !v.controle_texto?.trim()) r[4].push(`${p.nome}: descreva o perigo, o risco e o controle.`);
    } else {
      if (!v.riscos.length && !v.outro_risco?.trim()) r[4].push(`${p.nome}: escolha ao menos um risco.`);
      if (!v.controles.length && !v.outro_controle?.trim()) r[4].push(`${p.nome}: escolha ao menos um controle.`);
    }
  }

  const e = b.epis;
  if (!e || (!e.nenhum && !e.selecionados?.length && !e.cadastro?.length && !e.outros?.trim())) r[5].push('Marque os EPIs (do cadastro ou específicos) ou "Não requer".');

  const g = b.energias;
  if (g?.precisa === undefined || g?.precisa === null) r[6].push("Responda se é preciso bloquear alguma energia.");
  else if (g.precisa) {
    if (!g.fonte?.trim()) r[6].push("Diga qual energia ou equipamento será bloqueado.");
    if (g.executado === undefined || g.executado === null) r[6].push("Responda se o bloqueio foi executado.");
    else if (!g.executado) r[6].push("Aviso: o bloqueio ainda não foi executado.");
    else if (!g.fotos?.length) r[6].push("Aviso: anexe a foto do bloqueio executado (cadeado e etiqueta) como evidência.");
    if (g.residual === undefined || g.residual === null) r[6].push("Responda se existem energias remanescentes.");
    else if (g.residual && !g.residual_descricao?.trim()) r[6].push("Informe a energia remanescente e como foi controlada.");
  }
  return r;
}

/** Pendências que travam o avanço (os avisos apenas informam). */
export const bloqueantes = (m: string[]) => m.filter((x) => !x.startsWith("Aviso:"));

export const rotuloDe = (lista: Opcao[], id: string) => lista.find((x) => x.id === id)?.rotulo ?? id;
