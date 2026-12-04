/**
 * Permissões que o administrador concede por pessoa (tabela member_capabilities, SQL 0035).
 * Só entram aqui as que o banco já confere; a ordem é a da tela.
 */
export const PERMISSOES = [
  {
    id: "aprovar_apr",
    nome: "Aprovar e finalizar APR",
    texto: "Finaliza a APR depois das assinaturas do Emissor e do Responsável, mesmo sem ter assinado. O Emissor e o Responsável que assinaram continuam podendo finalizar.",
  },
  {
    id: "tratar_recusa",
    nome: "Tratar recusa de risco",
    texto: "Analisa e encerra as recusas de atividade por risco grave e iminente.",
  },
  {
    id: "gerir_frentes",
    nome: "Gerir frentes de serviço",
    texto: "Abre, edita e encerra frentes de serviço e escolhe quem participa delas.",
  },
  {
    id: "validar_modelo",
    nome: "Validar modelos de formulário",
    texto: "Valida os modelos de checklist, APR e PT antes de entrarem em uso.",
  },
] as const;

export type PermissaoId = (typeof PERMISSOES)[number]["id"];

export function ehPermissao(v: string): v is PermissaoId {
  return PERMISSOES.some((p) => p.id === v);
}
