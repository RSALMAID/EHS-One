/** Recusa de atividade por risco (0037): rótulos e regras de tela. O banco confere tudo de novo. */

export const STATUS_RECUSA: Record<string, { rotulo: string; cor: string }> = {
  registrada: { rotulo: "Registrada", cor: "bg-red-100 text-red-800" },
  recebida: { rotulo: "Recebida", cor: "bg-amber-100 text-amber-900" },
  em_tratamento: { rotulo: "Em tratamento", cor: "bg-sky-100 text-sky-800" },
  devolutiva_registrada: { rotulo: "Devolutiva registrada", cor: "bg-violet-100 text-violet-800" },
  encerrada: { rotulo: "Encerrada", cor: "bg-emerald-100 text-emerald-800" },
};

/** Situação da atividade no momento da recusa. Sem valor padrão: a pessoa escolhe. */
export const SITUACAO_ATIVIDADE: Record<string, string> = {
  nao_iniciada: "Não iniciada",
  em_andamento: "Em andamento",
  paralisada_com_evidencia: "Paralisada, com evidência registrada",
  nao_informada: "Prefiro não informar",
};

export const VISIBILIDADE: Record<string, { rotulo: string; explica: string }> = {
  equipe_ehs: {
    rotulo: "Meu nome aparece para a equipe de segurança",
    explica: "Só quem trata recusas na empresa vê seu nome. Seu gestor não vê, a menos que tenha essa permissão.",
  },
  restrita: {
    rotulo: "Meu nome fica restrito",
    explica: "O sistema não mostra seu nome para ninguém da empresa, nem para a equipe de segurança. Você continua vendo a sua recusa e a devolutiva.",
  },
};

export const numeroRecusa = (n: number) => `R-${String(n).padStart(4, "0")}`;

export const AVISO_EMERGENCIA_PADRAO = "Este registro não substitui o canal de emergência.";

/** Tempo desde o registro, em texto curto ("há 3 h", "há 2 dias"). */
export function desde(iso: string, agora = Date.now()) {
  const min = Math.max(0, Math.floor((agora - new Date(iso).getTime()) / 60000));
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.floor(h / 24)} dias`;
}
