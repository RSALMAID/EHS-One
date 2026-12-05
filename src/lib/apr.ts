import type { Role } from "./org";

export const STATUS_APR: Record<string, string> = {
  rascunho: "Rascunho",
  aguardando_aprovacao: "Em revisão (aguardando assinaturas)",
  reprovada: "Devolvida para ajuste",
  aprovada: "Aprovada",
  em_execucao: "Em execução",
  encerrada: "Encerrada",
  cancelada: "Cancelada",
  expirada: "Expirada",
};

/** Cor do selo de cada situação da APR. */
export const COR_STATUS_APR: Record<string, string> = {
  rascunho: "bg-slate-100 text-slate-700",
  aguardando_aprovacao: "bg-amber-100 text-amber-900",
  reprovada: "bg-amber-100 text-amber-900",
  aprovada: "bg-emerald-100 text-emerald-800",
  em_execucao: "bg-sky-100 text-sky-900",
  encerrada: "bg-slate-200 text-slate-700",
  cancelada: "bg-red-100 text-red-800",
  expirada: "bg-red-100 text-red-800",
};

/** APR que ainda pode ser editada (o banco trava as demais). */
export const APR_EM_RASCUNHO = ["rascunho", "reprovada"];
/** APR que vale para executar a tarefa (e para liberar PT), se a validade não venceu. */
export const APR_VALIDA = ["aprovada", "em_execucao"];

/** Situação mostrada: aprovada ou em execução com a validade vencida já aparece como Expirada. */
export function situacaoApr(status: string, validaAte?: string | null) {
  if (APR_VALIDA.includes(status) && validaAte && new Date(validaAte).getTime() <= Date.now()) return "expirada";
  return status;
}

/** Situação de cada etapa da APR (0038). */
export const VALIDACAO_ETAPA: Record<string, { rotulo: string; cor: string }> = {
  pendente: { rotulo: "Pendente de aprovação", cor: "bg-amber-100 text-amber-900" },
  validada: { rotulo: "Validada", cor: "bg-emerald-100 text-emerald-800" },
  afetada: { rotulo: "Afetada pela revisão", cor: "bg-red-100 text-red-800" },
};

/** As quatro perguntas obrigatórias de uma nova revisão. Qualquer "sim" exige justificativa. */
export const PERGUNTAS_REVISAO: [string, string][] = [
  ["escopo_local", "O escopo ou o local mudou?"],
  ["equipamento_equipe", "Entrou equipamento ou equipe diferente?"],
  ["atividade_simultanea", "Surgiu atividade simultânea?"],
  ["controle_nao_confirmado", "Algum controle não pôde ser confirmado?"],
];

export const STATUS_PT: Record<string, string> = {
  solicitada: "Solicitada",
  liberada: "Liberada",
  encerrada: "Encerrada",
  cancelada: "Cancelada",
};

export const PAPEIS: Record<string, string> = {
  executante: "Executante",
  responsavel: "Responsável pela tarefa",
  emitente: "Emissor",
  vigia: "Vigia",
};

const GERAL = [
  "A APR da tarefa foi lida e entendida por todos?",
  "Os trabalhadores estão treinados e com ASO válido para esta atividade?",
  "Os EPIs necessários estão disponíveis e em bom estado?",
  "A área foi isolada e sinalizada?",
];

/** Tipos de PT com o checklist padrão de cada um (somado às perguntas gerais). */
export const TIPOS_PT: Record<string, { nome: string; nr: string; checklist: string[] }> = {
  altura: {
    nome: "Trabalho em altura",
    nr: "NR-35",
    checklist: [
      "Cinto paraquedista e talabarte inspecionados?",
      "Ponto de ancoragem definido e resistente?",
      "Escada, andaime ou plataforma inspecionados?",
      "Plano de resgate definido?",
      "Condições do tempo adequadas (sem chuva ou vento forte)?",
    ],
  },
  espaco_confinado: {
    nome: "Espaço confinado",
    nr: "NR-33",
    checklist: [
      "Atmosfera medida (O₂, inflamáveis e tóxicos) e dentro dos limites?",
      "Ventilação instalada e funcionando?",
      "Vigia definido do lado de fora durante toda a tarefa?",
      "Fontes de energia e entradas de produtos bloqueadas?",
      "Equipe de resgate e equipamentos disponíveis?",
    ],
  },
  quente: {
    nome: "Trabalho a quente",
    nr: "NR-34 / NR-20",
    checklist: [
      "Materiais inflamáveis retirados ou protegidos num raio de 10 m?",
      "Extintor adequado ao lado da tarefa?",
      "Observador de incêndio definido?",
      "Ronda prevista após o término?",
    ],
  },
  eletrica: {
    nome: "Serviço em eletricidade",
    nr: "NR-10",
    checklist: [
      "Circuito desenergizado e bloqueado (cadeado e etiqueta)?",
      "Ausência de tensão testada?",
      "Aterramento temporário instalado?",
      "Ferramentas e EPIs isolantes inspecionados?",
    ],
  },
  escavacao: {
    nome: "Escavação",
    nr: "NR-18",
    checklist: [
      "Interferências subterrâneas (cabos, tubulações) verificadas?",
      "Escoramento ou talude adequado?",
      "Acesso e saída seguros da vala?",
    ],
  },
  icamento: {
    nome: "Içamento de carga",
    nr: "NR-11 / NR-12",
    checklist: [
      "Plano de rigging feito e capacidade do equipamento conferida?",
      "Cintas, cabos e manilhas inspecionados?",
      "Área de giro isolada?",
      "Operador habilitado?",
    ],
  },
  geral: { nome: "Trabalho geral de risco", nr: "", checklist: [] },
};

export const checklistPadrao = (tipo: string) => [...GERAL, ...(TIPOS_PT[tipo]?.checklist ?? [])];

export const numeroApr = (n: number) => `APR-${String(n).padStart(4, "0")}`;
export const numeroPt = (n: number) => `PT-${String(n).padStart(4, "0")}`;

/** Perfis que aprovam APR e liberam PT. */
export const podeAprovar = (role: Role) => ["proprietario", "admin_ehs", "gestor"].includes(role);

export function dataHora(iso: string | null | undefined) {
  return iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "—";
}

/** datetime-local vem sem fuso: interpreta como horário de Brasília. */
export function deLocal(v: string | null) {
  return v ? new Date(`${v}:00-03:00`).toISOString() : null;
}
