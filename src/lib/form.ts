import { redirect } from "next/navigation";

/** Texto de um campo de formulário, sem espaços; vazio vira null. */
export function campo(formData: FormData, nome: string): string | null {
  const valor = String(formData.get(nome) ?? "").trim();
  return valor || null;
}

/** Volta para a página mostrando a mensagem do banco, se houver erro. */
export function seErro(path: string, error: { message: string } | null) {
  if (error) {
    console.error(`Erro em ${path}:`, error);
    redirect(`${path}?erro=${encodeURIComponent(traduzErro(error.message))}`);
  }
}

/** Caminho de volta aceito pelas ações: só dentro do sistema. */
export function voltaSegura(v: FormDataEntryValue | null, padrao: string) {
  const s = String(v ?? "");
  return /^\/(app|meu)\/[a-z0-9/_-]*(\?[a-z0-9=&_-]*)?$/i.test(s) ? s : padrao;
}

/** Regras do banco com nome técnico: troca pela frase que a pessoa entende. */
const REGRAS: [string, string][] = [
  ["aprs_window_check", "O fim da vigência precisa ser depois do início. Confira as datas e as horas."],
  ["work_permits_check", "O fim da PT precisa ser depois do início."],
  ["member_capabilities_ativa_idx", "Essa pessoa já tem essa permissão nesse lugar."],
];
export function traduzErro(msg: string) {
  return REGRAS.find(([k]) => msg.includes(k))?.[1] ?? msg;
}
