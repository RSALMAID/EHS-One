import { expect, test } from "@playwright/test";
import { ID, USUARIO, entrar, texto, verNaTela } from "../ajuda";

// Empresa B não vê nada da empresa A: nem nas listas, nem abrindo o link direto.
test.describe("Isolamento entre empresas (Demo A × Demo B)", () => {
  test("B não acha a APR, a PT nem o EPI de A pelo link direto", async ({ page }) => {
    await entrar(page, USUARIO.ehsB);
    for (const rota of [`/app/apr/${ID.apr}`, `/app/pt/${ID.pt}`, `/app/epi/${ID.luva}`]) {
      await page.goto(rota);
      await expect(page.locator("body")).toContainText(/could not be found|não encontrad/i);
      await expect(page.locator("body")).not.toContainText("Troca de correia");
      await expect(page.locator("body")).not.toContainText("Luva de segurança");
    }
  });

  test("listas de B só mostram dados de B", async ({ page }) => {
    await entrar(page, USUARIO.ehsB);
    await page.goto("/app/eventos?estado=todos");
    await verNaTela(page, "Evento sigiloso da empresa B");
    const t = await texto(page);
    expect(t).not.toContain("Empilhadeira passou rente");
    await page.goto("/app/apr");
    expect(await texto(page)).not.toContain("Troca de correia");
    await page.goto("/app/epi");
    expect(await texto(page)).not.toContain("Luva de segurança");
  });

  test("A não vê o evento de B", async ({ page }) => {
    await entrar(page, USUARIO.ehs);
    await page.goto("/app/eventos?estado=todos");
    await verNaTela(page, "Empilhadeira passou rente");
    expect(await texto(page)).not.toContain("Evento sigiloso da empresa B");
  });
});

test.describe("Bloqueios", () => {
  test("empresa suspensa fica bloqueada, inclusive logo após o login", async ({ page }) => {
    await entrar(page, USUARIO.ehsC);
    await verNaTela(page, "Acesso bloqueado");
    for (const rota of ["/app", "/app/eventos", "/app/epi"]) {
      await page.goto(rota);
      await verNaTela(page, "Empresa suspensa");
      await expect(page.locator("main")).not.toContainText("Novo plano");
    }
    await page.click("a:has-text('Ver plano e módulos')");
    await verNaTela(page, "Plano e módulos");
  });

  test("auditor lê, mas não consegue gravar", async ({ page }) => {
    await entrar(page, USUARIO.auditor);
    await page.goto(`/app/epi/${ID.luva}`);
    await verNaTela(page, "Luva de segurança");
    const fab = page.locator("input[name=fabricante]");
    const antes = await fab.inputValue();
    await fab.fill("Fabricante gravado pelo auditor");
    await page.locator("form:has(input[name=fabricante]) button:has-text('Salvar')").click();
    await page.waitForLoadState("networkidle");
    await page.goto(`/app/epi/${ID.luva}`);
    await expect(page.locator("input[name=fabricante]")).toHaveValue(antes);
  });
});
