/** Versão do termo. Ao mudar o texto, mude a versão: todos precisam aceitar de novo. */
export const VERSAO_TERMO = "2026-12";

/** Texto do termo de ciência e consentimento (LGPD), com o nome da empresa. */
export function textoTermo(empresa: string) {
  return [
    `Termo de ciência e consentimento sobre dados pessoais e de saúde (versão ${VERSAO_TERMO})`,
    `1. A ${empresa} trata seus dados pessoais (nome, CPF, cargo, setor) e de saúde (ASOs, exames, restrições e acidentes) para cumprir as normas de segurança e saúde no trabalho (como a NR-01 e a NR-07) e enviar as informações obrigatórias ao eSocial. Esse tratamento é obrigação legal da empresa (LGPD, art. 7º, II, e art. 11, II, "a") e não depende do seu consentimento.`,
    "2. Os resultados de exames ficam restritos ao médico do trabalho e aos administradores de SST da empresa. A gestão vê apenas se você está apto e as restrições.",
    "3. Cada vez que alguém da equipe abre seu prontuário ou seu PPP, o acesso fica registrado. Você pode ver no Meu EHS quem acessou e quando.",
    "4. Ao aceitar, você concorda que o Meu EHS registre o que você faz nele: assinaturas, confirmações de recebimento de EPI, presenças, relatos e fotos que você enviar.",
    "5. Você tem direito de saber quais dados a empresa tem, pedir correção e saber com quem eles são compartilhados (LGPD, art. 18). Para isso, fale com o RH ou com o encarregado de dados da empresa.",
    "6. Você pode revogar este consentimento a qualquer momento no Meu EHS. A revogação não interrompe o tratamento obrigatório do item 1.",
  ].join("\n\n");
}

export const AREAS_ACESSO: Record<string, string> = { prontuario: "Prontuário de saúde", ppp: "PPP" };

/** Quem vê o registro de acessos (o banco faz a mesma checagem). */
export function veAcessos(role: string) {
  return role === "proprietario" || role === "admin_ehs" || role === "medico";
}
