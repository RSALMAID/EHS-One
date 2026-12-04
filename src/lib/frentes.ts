/** Frente de serviço (0035): situação, rótulos e o que o Dossiê mostra. */

export const STATUS_FRENTE: Record<string, { rotulo: string; cor: string }> = {
  planejada: { rotulo: "Planejada", cor: "bg-slate-100 text-slate-700" },
  em_preparacao: { rotulo: "Em preparação", cor: "bg-sky-100 text-sky-800" },
  em_execucao: { rotulo: "Em execução", cor: "bg-amber-100 text-amber-900" },
  encerrada: { rotulo: "Encerrada", cor: "bg-emerald-100 text-emerald-800" },
  cancelada: { rotulo: "Cancelada", cor: "bg-red-100 text-red-800" },
};

/** Próximas situações permitidas (o banco confere de novo em work_front_guard). */
export const PROXIMAS: Record<string, { para: string; rotulo: string; pede?: "motivo" | "condicao" }[]> = {
  planejada: [
    { para: "em_preparacao", rotulo: "Iniciar preparação" },
    { para: "cancelada", rotulo: "Cancelar frente", pede: "motivo" },
  ],
  em_preparacao: [
    { para: "em_execucao", rotulo: "Iniciar execução" },
    { para: "planejada", rotulo: "Voltar para planejada" },
    { para: "cancelada", rotulo: "Cancelar frente", pede: "motivo" },
  ],
  em_execucao: [
    { para: "encerrada", rotulo: "Encerrar frente", pede: "condicao" },
    { para: "em_preparacao", rotulo: "Voltar para preparação", pede: "motivo" },
    { para: "cancelada", rotulo: "Cancelar frente", pede: "motivo" },
  ],
};

export const ABERTAS = ["planejada", "em_preparacao", "em_execucao"];

export const PAPEL_FRENTE: Record<string, string> = {
  responsavel: "Responsável",
  executante: "Executante",
  supervisor: "Supervisor",
  vigia: "Vigia",
  apoio: "Apoio",
};

/** Situação de cada requisito do Dossiê. Falta de dado nunca aparece como "atendido". */
export const SITUACAO: Record<string, { rotulo: string; cor: string }> = {
  atendido: { rotulo: "Atendido", cor: "bg-emerald-100 text-emerald-800" },
  nao_atendido: { rotulo: "Não atendido", cor: "bg-red-100 text-red-800" },
  nao_verificado: { rotulo: "Não verificado", cor: "bg-amber-100 text-amber-900" },
  nao_aplicavel: { rotulo: "Não aplicável", cor: "bg-slate-100 text-slate-700" },
};

export type Requisito = {
  code: string;
  requirement: string;
  situation: string;
  rule: string;
  resolver: string;
  evidence: string | null;
};

export function numeroFrente(n: number) {
  return `F-${String(n).padStart(4, "0")}`;
}

/** "2026-12-04T08:00:00+00:00" → valor para <input type="datetime-local"> no horário de Brasília. */
export function paraCampoDataHora(v: string | null) {
  if (!v) return "";
  const d = new Date(new Date(v).getTime() - 3 * 3600 * 1000);
  return d.toISOString().slice(0, 16);
}

/** Valor de <input type="datetime-local"> (horário de Brasília) → ISO. */
export function deCampoDataHora(v: string | null) {
  return v ? new Date(`${v}:00-03:00`).toISOString() : null;
}

export function dataHoraBR(v: string | null) {
  if (!v) return "—";
  return new Date(v).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Registros que podem ser ligados a uma frente, com a tela onde cada um abre. */
export const TIPOS_VINCULO = {
  aprs: { rotulo: "APR", prefixo: "APR", rota: (id: string) => `/app/apr/${id}` },
  work_permits: { rotulo: "PT", prefixo: "PT", rota: (id: string) => `/app/pt/${id}` },
  inspections: { rotulo: "Inspeção", prefixo: "I", rota: (id: string) => `/app/inspecoes/${id}` },
  events: { rotulo: "Evento", prefixo: "E", rota: (id: string) => `/app/eventos/${id}` },
} as const;

export type TipoVinculo = keyof typeof TIPOS_VINCULO;

export function ehTipoVinculo(v: string): v is TipoVinculo {
  return v in TIPOS_VINCULO;
}
