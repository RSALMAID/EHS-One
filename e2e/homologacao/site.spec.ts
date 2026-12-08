import { createHash } from "node:crypto";
import { type Page, expect, test } from "@playwright/test";
import { normalizarCodigo } from "../../src/lib/acesso";

// Site de homologação com a empresa DEMO (supabase/demo). Só leitura; guarda prints como prova.
const SENHA = process.env.HOMOLOG_DEMO_SENHA ?? "";
const CODIGO = process.env.HOMOLOG_CODIGO_ACESSO ?? "";
const PRINTS = "e2e/homologacao/prints";

test.beforeAll(() => {
  if (!SENHA) throw new Error("Falta o segredo HOMOLOG_DEMO_SENHA.");
});

async function entrar(page: Page, email: string) {
  const base = new URL(test.info().project.use.baseURL!);
  if (CODIGO) {
    const hash = createHash("sha256").update(`ehs-one:v2:${normalizarCodigo(CODIGO)}`).digest("hex");
    await page.context().addCookies([{ name: "ehs_acesso", value: hash, domain: base.hostname, path: "/", secure: true }]);
  }
  await page.goto("/entrar");
  await page.waitForLoadState("networkidle");
  await expect(page, "a trava de código de acesso abriu (confira HOMOLOG_CODIGO_ACESSO)").not.toHaveURL(/\/acesso/);
  await page.fill("input[name=email]", email);
  await page.fill("input[name=senha]", SENHA);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/entrar"), { timeout: 30_000 }), page.click("button:has-text('Entrar')")]);
  await page.waitForLoadState("networkidle");
}

async function ver(page: Page, rota: string, texto: string | RegExp, print: string) {
  await page.goto(rota);
  await page.waitForLoadState("networkidle");
  await expect(page.locator("main")).toContainText(texto);
  await page.screenshot({ path: `${PRINTS}/${print}.png`, fullPage: true });
}

test("gestor: APR, PT, eventos, ações, EPI e PGR da demo", async ({ page }) => {
  await entrar(page, "gestor.demo@example.com");
  await ver(page, "/app", "Metalúrgica Demonstração", "01-inicio");
  await ver(page, "/app/apr?aba=todas", "Troca de rolamento do torno CNC T-03", "02-apr-lista");
  await ver(page, "/app/pt?estado=todas", "Inspeção do trilho da ponte rolante", "03-pt-lista");
  await ver(page, "/app/eventos?estado=todos", "Empilhadeira passou rente a pedestre na faixa", "04-eventos");
  await ver(page, "/app/acoes/todas", "Instalar rodapé de 20 cm no mezanino", "05-acoes");
  await ver(page, "/app/epi", "Respirador semifacial com filtro químico", "06-epi");
  await ver(page, "/app/pgr", /Usinagem|Caldeiraria/, "07-pgr");
});

test("executivo: painel com TF e horas do ano", async ({ page }) => {
  await entrar(page, "executivo.demo@example.com");
  await ver(page, "/painel", "Taxa de frequência (TF)", "08-painel");
  await expect(page.locator("main")).toContainText(/[1-9]\d* acidente\(s\) com lesão/);
});

test("trabalhador no celular: Meu EHS com os EPIs assinados", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, locale: "pt-BR" });
  const page = await ctx.newPage();
  await entrar(page, "trabalhador.demo@example.com");
  await expect(page).toHaveURL(/\/meu/);
  await ver(page, "/meu/epis", /Óculos de proteção incolor|Protetor auricular tipo plug|Luva de vaqueta/, "09-meu-epis-celular");
  await ctx.close();
});

test("auditor: lê as APRs", async ({ page }) => {
  await entrar(page, "auditor.demo@example.com");
  await ver(page, "/app/apr?aba=todas", "Troca de rolamento do torno CNC T-03", "10-auditor-apr");
});

test("Profissional EHS: exige verificação em duas etapas (MFA)", async ({ page }) => {
  await entrar(page, "ehs.demo@example.com");
  await page.goto("/app/apr");
  await page.waitForLoadState("networkidle");
  await expect(page).toHaveURL(/\/seguranca/);
  await page.screenshot({ path: `${PRINTS}/11-ehs-pede-mfa.png`, fullPage: true });
});

test("sem login não entra na Gestão", async ({ page }) => {
  if (CODIGO) {
    const base = new URL(test.info().project.use.baseURL!);
    const hash = createHash("sha256").update(`ehs-one:v2:${normalizarCodigo(CODIGO)}`).digest("hex");
    await page.context().addCookies([{ name: "ehs_acesso", value: hash, domain: base.hostname, path: "/", secure: true }]);
  }
  await page.goto("/app/apr");
  await expect(page).toHaveURL(/\/entrar/);
});
