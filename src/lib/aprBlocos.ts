// Blocos da APR digital (0040). Textos, ícones e opções próprios do EHS One.
// As opções são sugestões gerais de partida: os critérios e controles de cada atividade
// requerem validação local pelo responsável técnico antes de a APR ser aprovada.

export type Opcao = { id: string; rotulo: string };
export type Perigo = { id: string; nome: string; icone: string; riscos: Opcao[]; controles: Opcao[] };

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
];

export const LIMITACOES: { id: string; pergunta: string; alerta: boolean }[] = [
  { id: "primeira_vez", pergunta: "É a primeira vez que a equipe faz esta atividade?", alerta: true },
  { id: "treinamento", pergunta: "Todos têm treinamento e experiência para ela?", alerta: false },
  { id: "ferramentas", pergunta: "Todos conhecem as ferramentas e os equipamentos que vão usar?", alerta: false },
];

export const CLIMA: Opcao[] = o(
  ["bom", "Tempo firme"], ["chuva", "Chuva"], ["vento", "Vento forte"], ["calor", "Calor intenso"],
  ["visibilidade", "Pouca visibilidade"], ["noite", "Trabalho noturno"], ["raios", "Risco de raios"],
);

export const EPIS_ESPECIFICOS: Opcao[] = o(
  ["respiratoria", "Proteção respiratória"], ["facial", "Protetor facial"], ["antichama", "Vestimenta antichama"],
  ["arco", "Proteção contra arco elétrico"], ["cinto", "Cinturão de segurança"], ["quimico", "Vestimenta e luvas para químicos"],
  ["perneira", "Perneiras e avental"], ["auricular", "Proteção auditiva reforçada"],
);

export const ENERGIAS: Opcao[] = o(
  ["eletrica", "Elétrica"], ["mecanica", "Mecânica"], ["hidraulica", "Hidráulica"], ["pneumatica", "Pneumática"],
  ["termica", "Térmica"], ["gravitacional", "Gravitacional"], ["quimica", "Química"],
);

export type Blocos = {
  limitacoes?: Record<string, boolean | null> & { obs?: string };
  ambiente?: { clima?: string[]; obs?: string };
  perigos?: Record<string, { riscos: string[]; controles: string[]; outro?: string }>;
  epis?: { selecionados?: string[]; outros?: string };
  energias?: { fontes?: string[]; bloqueio_efetivo?: boolean | null; cadeado_etiqueta?: string; energia_residual_dissipada?: boolean | null; obs?: string };
};

export const PASSOS = [
  { n: 1, nome: "Cabeçalho" },
  { n: 2, nome: "Equipe" },
  { n: 3, nome: "Ambiente" },
  { n: 4, nome: "Perigos" },
  { n: 5, nome: "EPIs" },
  { n: 6, nome: "Energias" },
  { n: 7, nome: "Revisar" },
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

/** Lê o passo enviado pelo formulário e devolve a chave e o valor do bloco (valida contra o catálogo). */
export function lerBloco(passo: number, f: FormData): [keyof Blocos, Blocos[keyof Blocos]] | null {
  if (passo === 2) {
    const v: Record<string, boolean | null | string> = {};
    for (const l of LIMITACOES) v[l.id] = simNao(f, l.id);
    v.obs = txt(f, "obs");
    return ["limitacoes", v as Blocos["limitacoes"]];
  }
  if (passo === 3) return ["ambiente", { clima: marcados(f, "clima", CLIMA), obs: txt(f, "obs") }];
  if (passo === 4) {
    const v: NonNullable<Blocos["perigos"]> = {};
    for (const p of PERIGOS) {
      if (f.get(`perigo_${p.id}`) !== "on") continue;
      v[p.id] = { riscos: marcados(f, `riscos_${p.id}`, p.riscos), controles: marcados(f, `controles_${p.id}`, p.controles), outro: txt(f, `outro_${p.id}`, 300) };
    }
    return ["perigos", v];
  }
  if (passo === 5) return ["epis", { selecionados: marcados(f, "epis", EPIS_ESPECIFICOS), outros: txt(f, "outros", 300) }];
  if (passo === 6) {
    return ["energias", {
      fontes: marcados(f, "fontes", ENERGIAS),
      bloqueio_efetivo: simNao(f, "bloqueio_efetivo"),
      cadeado_etiqueta: txt(f, "cadeado_etiqueta", 120),
      energia_residual_dissipada: simNao(f, "residual"),
      obs: txt(f, "obs"),
    }];
  }
  return null;
}

export const rotuloDe = (lista: Opcao[], id: string) => lista.find((x) => x.id === id)?.rotulo ?? id;
