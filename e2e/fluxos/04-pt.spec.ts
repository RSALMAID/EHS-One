import { expect, test } from "@playwright/test";
import { ID, USUARIO, assinar, entrar, enviar, ir, verNaTela } from "../ajuda";

// PT liberada (dados fictícios): suspender, refazer o checklist, retomar e encerrar.
test("PT: suspender, retomar e encerrar", async ({ page }) => {
  await entrar(page, USUARIO.ehs);
  await ir(page, `/app/pt/${ID.pt}`);
  await verNaTela(page, "Liberada");

  // Suspender exige motivo.
  await page.click("summary:has-text('Suspender')");
  await page.fill("input[name=motivo][placeholder^='Ex.: chuva']", "Chuva forte no telhado");
  await page.click("button:has-text('Suspender')");
  await verNaTela(page, "Suspensa");

  // Checklist refeito ("Sim" em tudo) e retomada.
  const radios = page.locator("form:has(button:has-text('Salvar respostas')) input[type=radio][value=sim]");
  for (const r of await radios.all()) await r.check({ force: true });
  await enviar(page, "button:has-text('Salvar respostas')");
  // Sem todas as assinaturas, o servidor recusa a retomada.
  await page.click("button:has-text('Retomar PT')");
  await verNaTela(page, "Todos os participantes precisam assinar");
  const linha = page.locator("main li").filter({ hasText: "Maria Aparecida" });
  await linha.locator("summary:has-text('Colher assinatura aqui')").click();
  await assinar(linha);
  await expect(page.locator("main li").filter({ hasText: "Maria Aparecida" })).toContainText("✓ assinou");
  await page.click("button:has-text('Retomar PT')");
  await expect(page.locator("main")).not.toContainText("Serviço parado desde");
  await verNaTela(page, "Liberada");

  // Encerrar exige os 4 itens e quem recebeu a área.
  await page.click("summary:has-text('Encerrar')");
  const enc = page.locator("form:has(button:has-text('Encerrar PT'))");
  for (const c of await enc.locator("input[type=checkbox]").all()) await c.check();
  await enc.locator("input[name=recebido]").fill("Supervisor fictício da área");
  await enc.locator("button:has-text('Encerrar PT')").click();
  await verNaTela(page, "Encerrada");
  await expect(page.locator("summary:has-text('Suspender')")).toHaveCount(0);
});
