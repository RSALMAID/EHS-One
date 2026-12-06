/**
 * Trava de acesso por código, para o período antes do lançamento.
 * Ligada quando a variável CODIGO_ACESSO existe na Vercel; sem ela o site fica
 * aberto. O cookie guarda só o hash do código, então trocar o código na Vercel
 * desloga todo mundo da trava.
 */
export const ACESSO_COOKIE = "ehs_acesso";

/**
 * Deixa o código num formato único antes de comparar, para que pequenas diferenças
 * não travem quem digitou certo: aspas em volta (coladas junto na Vercel), espaços
 * e quebras de linha em qualquer lugar (inclusive espaço "invisível"), letras
 * maiúsculas/minúsculas (o celular costuma pôr a primeira em maiúscula) e acentos
 * escritos de jeitos diferentes pelo teclado.
 */
export function normalizarCodigo(codigo: string): string {
  let c = codigo.normalize("NFKC").replace(/[\s\u200B-\u200D\u2060\uFEFF]/g, "");
  while (c.length >= 2 && /^["'`“”‘’]/.test(c) && /["'`“”‘’]$/.test(c)) c = c.slice(1, -1);
  return c.toLocaleLowerCase("pt-BR");
}

export function codigoAcesso(): string | null {
  const codigo = normalizarCodigo(process.env.CODIGO_ACESSO ?? "");
  return codigo || null;
}

export async function hashCodigo(codigo: string): Promise<string> {
  const bytes = new TextEncoder().encode(`ehs-one:v2:${normalizarCodigo(codigo)}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Caminhos que ficam abertos mesmo com a trava ligada. */
export function caminhoLivre(path: string): boolean {
  return (
    path === "/" ||
    path === "/planos" ||
    path === "/contratar" ||
    path === "/contratar/obrigado" ||
    path === "/acesso" ||
    path === "/configuracao" ||
    path === "/manifest.webmanifest" ||
    path === "/sw.js" ||
    path === "/offline" ||
    path.startsWith("/icone/") ||
    path.startsWith("/consulta/apr/")
  );
}
