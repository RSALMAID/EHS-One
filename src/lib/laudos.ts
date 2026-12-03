export const TIPOS_LAUDO: Record<string, string> = {
  ltcat: "LTCAT",
  insalubridade: "Laudo de insalubridade",
  periculosidade: "Laudo de periculosidade",
  ergonomia: "Análise ergonômica (AEP/AET)",
  outro: "Outro laudo",
};

export const INSALUBRIDADE: Record<string, string> = {
  nao: "Não insalubre",
  minimo: "Grau mínimo (10%)",
  medio: "Grau médio (20%)",
  maximo: "Grau máximo (40%)",
};

export const APOSENTADORIA: Record<string, string> = {
  nao: "Não enseja",
  "25": "25 anos",
  "20": "20 anos",
  "15": "15 anos",
};

export const SIM_NAO = (v: boolean | null | undefined) => (v == null ? "—" : v ? "S" : "N");

export const TIPO_AGENTE: Record<string, string> = { fisico: "F", quimico: "Q", biologico: "B" };
