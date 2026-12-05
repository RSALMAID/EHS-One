/** Versão do termo. Ao mudar o texto, mude a versão: todos precisam ler de novo. */
export const VERSAO_TERMO = "2026-12-v1";

/** Texto do termo de ciência sobre dados pessoais (LGPD), com o nome da empresa. */
export function textoTermo(empresa: string) {
  return [
    `Termo de ciência sobre dados pessoais (versão ${VERSAO_TERMO})`,
    `1. A ${empresa} trata seus dados pessoais (nome, cargo, setor e e-mail) para cumprir as normas de segurança do trabalho, como a NR-01 e a NR-06. Esse tratamento é obrigação legal da empresa (LGPD, art. 7º, II) e não depende do seu consentimento.`,
    "2. O Meu EHS não guarda exames, diagnósticos nem dados médicos.",
    "3. O Meu EHS registra o que você faz nele: assinaturas de APR e PT, confirmações de recebimento de EPI, relatos e fotos que você enviar.",
    "4. Você tem direito de saber quais dados a empresa tem, pedir correção e saber com quem eles são compartilhados (LGPD, art. 18). Para isso, fale com o RH ou com o encarregado de dados da empresa.",
    "5. Você pode registrar aqui que não concorda mais com este termo. Isso não interrompe o tratamento obrigatório do item 1.",
  ].join("\n\n");
}
