import { expect, test } from "@playwright/test";
import { USUARIO, assinar, entrar, ir, verNaTela } from "../ajuda";

// APR montada pelas 7 abas, assinada pelo Emissor e pelo Responsável e finalizada.
test("APR: montar, assinar e finalizar", async ({ page }) => {
  const titulo = `APR E2E ${Date.now()}`;
  await entrar(page, USUARIO.ehs);
  await ir(page, "/app/apr");
  await page.click("summary:has-text('Nova APR')");
  const nova = page.locator("form:has(button:has-text('Criar APR'))");
  await nova.locator("input[name=titulo]").fill(titulo);
  await nova.locator("select[name=setor]").selectOption({ index: 2 });
  await nova.locator("textarea[name=descricao]").fill("Troca de disjuntor do painel 3");
  await nova.locator("button:has-text('Criar APR')").click();
  await page.waitForURL(/\/montar/);

  // Salva a aba e espera a próxima abrir (o título da aba aparece em h2).
  const seguir = async (aba: string) => {
    const antes = page.url();
    await page.locator("main button:has-text('Salvar e')").first().click();
    await page.waitForURL((u) => u.href !== antes);
    await expect(page.locator("main h2").first()).toContainText(aba);
  };
  const marcar = (nome: string, valor: string) => page.locator(`main input[name="${nome}"][value="${valor}"]`).check({ force: true });

  // 1 Geral
  await page.fill("input[name=local]", "Painel 3, galpão 2");
  await page.fill("input[name=posto_emergencia]", "Portaria principal");
  await seguir("Condições pessoais");
  // 2 Condições pessoais
  for (const n of ["aptidao", "treinamento", "escopo"]) await marcar(n, "sim");
  await seguir("Meteorologia");
  // 3 Meteorologia
  await marcar("condicao", "bom");
  await marcar("existe_risco", "nao");
  await page.locator("textarea[name=medidas]").fill("Sem medidas extras");
  await seguir("Perigos");
  // 4 Perigos: um por vez; marca "não" em todos
  for (let i = 0; i < 40 && (await page.locator("main input[name=presente]").count()); i++) {
    const antes = page.url();
    await marcar("presente", "nao");
    await page.locator("main button:has-text('Salvar e')").first().click();
    await page.waitForURL((u) => u.href !== antes);
    await page.waitForLoadState("networkidle");
  }
  await expect(page.locator("main h2").first()).toContainText("EPI");
  // 5 EPI do cadastro da empresa
  await page.locator("main input[name=epi_cadastro]").last().check({ force: true });
  await seguir("Bloqueios");
  // 6 Bloqueios
  await marcar("precisa", "nao");
  await seguir("Responsáveis");

  // 7 Responsáveis: Finalizar travado até as duas assinaturas.
  await expect(page.locator("button:has-text('Finalizar APR')")).toBeDisabled();
  const pessoas = [
    ["João Demonstração Pereira", "Emissor"],
    ["Maria Aparecida dos Santos Oliveira Ficticia", "Responsável pela tarefa"],
  ];
  for (const [nome, papel] of pessoas) {
    const f = page.locator("form:has(button:has-text('Incluir'))");
    await f.locator("select[name=trabalhador]").selectOption({ label: nome });
    await f.locator("select[name=papel]").selectOption({ label: papel });
    await f.locator("button:has-text('Incluir')").click();
    await expect(page.locator("main li").filter({ hasText: nome })).toContainText("aguardando assinatura");
  }
  // Assinatura colhida aqui, no aparelho da equipe.
  for (const [nome] of pessoas) {
    const linha = page.locator("main li").filter({ hasText: nome });
    await linha.locator("summary:has-text('Colher assinatura aqui')").click();
    await assinar(linha);
    await expect(page.locator("main li").filter({ hasText: nome })).toContainText("✓ assinou");
  }
  await expect(page.locator("button:has-text('Finalizar APR')")).toBeEnabled();
  await page.click("button:has-text('Finalizar APR')");
  await verNaTela(page, "Aprovada");
});
