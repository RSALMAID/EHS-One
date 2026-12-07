import { expect, test } from "@playwright/test";
import { USUARIO, entrar, enviar, ir } from "../ajuda";

const num = (s: string) => Number(s.replace(/\./g, "").replace(",", "."));

/** Lê do painel: TF, nº de acidentes com lesão e horas trabalhadas do ano. */
async function lerTf(page: import("@playwright/test").Page) {
  await ir(page, "/painel");
  const t = (await page.locator("main").innerText()).replace(/\s+/g, " ");
  const m = t.match(/Taxa de frequência \(TF\) ([\d.,—-]+) (\d+) acidente\(s\) com lesão · ([\d.]+) horas/);
  expect(m, "bloco da TF no painel").not.toBeNull();
  return { tf: m![1], acidentes: Number(m![2]), horas: num(m![3]) };
}

// Lançar as horas do mês muda o HHT e a TF do painel (TF = acidentes × 1.000.000 ÷ horas).
test("Painel: TF recalcula com as horas lançadas no mês", async ({ page }) => {
  await entrar(page, USUARIO.ehs);
  const antes = await lerTf(page);

  await ir(page, "/app/hht");
  const f = page.locator("form:has(button:has-text('Salvar mês'))");
  await f.locator("input[name=trabalhadores]").fill("20");
  await f.locator("input[name=horas]").fill("3520"); // o mês atual tinha 1.760 h
  await enviar(page, "button:has-text('Salvar mês')");

  const depois = await lerTf(page);
  expect(depois.horas).toBe(antes.horas + 1760);
  const esperado = depois.acidentes ? ((depois.acidentes * 1_000_000) / depois.horas).toFixed(2).replace(".", ",") : null;
  if (esperado) expect(depois.tf).toBe(esperado);
});

// Executivo vê o painel, mas não entra na Gestão.
test("Painel: executivo só vê indicadores", async ({ page }) => {
  await entrar(page, USUARIO.executivo);
  await ir(page, "/painel");
  await expect(page.locator("main")).toContainText("Taxa de frequência (TF)");
  await ir(page, "/app/eventos");
  await expect(page).not.toHaveURL(/\/app\/eventos/);
});
