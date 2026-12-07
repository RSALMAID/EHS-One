import { type Page, expect } from "@playwright/test";

/** Ids fixos dos dados fictícios (e2e/ambiente/dados.sql). */
export const ID = {
  orgA: "00000000-0000-0000-0000-00000000000a",
  apr: "00000000-0000-0000-0000-000000000201",
  pt: "00000000-0000-0000-0000-000000000301",
  luva: "00000000-0000-0000-0000-0000000000f1",
  oculos: "00000000-0000-0000-0000-0000000000f2",
  protetor: "00000000-0000-0000-0000-0000000000f3",
};

/** Usuários de teste: o login local aceita qualquer senha (gateway de teste). */
export const USUARIO = {
  ehs: "ehs@demo.local",
  gestor: "gestor@demo.local",
  trabalhador: "trabalhador@demo.local",
  executivo: "executivo@demo.local",
  auditor: "auditor@demo.local",
  ehsB: "ehs-b@demo.local",
  ehsC: "ehs-c@demo.local",
};

/** Abre a rota e espera a página ficar pronta (formulários só funcionam depois disso). */
export async function ir(page: Page, rota: string) {
  await page.goto(rota);
  await page.waitForLoadState("networkidle");
}

export async function entrar(page: Page, email: string) {
  await ir(page, "/entrar");
  await page.fill("input[name=email]", email);
  await page.fill("input[name=senha]", "senha-de-teste");
  await Promise.all([
    page.waitForURL((u) => !u.pathname.startsWith("/entrar")),
    page.click("button:has-text('Entrar')"),
  ]);
  await page.waitForLoadState("networkidle");
}

/** Texto da área principal, com espaços normalizados. */
export async function texto(page: Page) {
  return (await page.locator("main").innerText()).replace(/\s+/g, " ");
}

/** Espera o texto aparecer na área principal. */
export async function verNaTela(page: Page, t: string | RegExp) {
  await expect(page.locator("main")).toContainText(t);
}

/** Bloco (cartão/linha) que contém o texto e o campo/botão pedido. */
export function blocoCom(page: Page, t: string | RegExp, seletor: string) {
  return page.locator(`xpath=//*[.//${xp(seletor)}]`).filter({ hasText: t }).last();
}
function xp(seletor: string) {
  // só os casos usados: button / [name=x]
  const m = seletor.match(/^\[name=(\w+)\]$/);
  return m ? `*[@name='${m[1]}']` : seletor;
}

/** Desenha um rabisco no quadro de assinatura dentro do bloco e marca o "ciente". */
export async function assinar(bloco: import("@playwright/test").Locator) {
  const quadro = bloco.locator("canvas").first();
  await quadro.scrollIntoViewIfNeeded();
  const caixa = (await quadro.boundingBox())!;
  const page = bloco.page();
  await page.mouse.move(caixa.x + 20, caixa.y + caixa.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(caixa.x + 20 + i * 15, caixa.y + caixa.height / 2 + (i % 2 ? 15 : -15));
  await page.mouse.up();
  await bloco.locator("input[name=ciente]").check({ force: true });
  await bloco.locator("button:has-text('Assinar')").click();
}

/**
 * Clica num botão de formulário, espera o servidor responder e recarrega a tela.
 * Para ações que não mudam nada visível: o próximo clique já parte da tela nova.
 */
export async function enviar(page: Page, seletor: string) {
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST"),
    page.click(seletor),
  ]);
  await page.reload();
  await page.waitForLoadState("networkidle");
}
