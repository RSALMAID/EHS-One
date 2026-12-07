import { devices, expect, test } from "@playwright/test";
import { USUARIO, entrar, ir } from "../ajuda";

test.use({ ...devices["Pixel 7"], serviceWorkers: "allow" });

// Meu EHS no celular, sem internet: páginas guardadas abrem, o relato fica na fila e é enviado na volta.
test("Meu EHS sem internet: abre páginas guardadas e envia o relato depois", async ({ page, context }) => {
  const relato = `Teste offline ${Date.now()} cabo solto no corredor`;
  await entrar(page, USUARIO.trabalhador);
  await ir(page, "/meu");
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload({ waitUntil: "networkidle" });
  for (const r of ["/meu", "/meu/epis", "/meu/relatar"]) await ir(page, r);
  const relatosAntes = await page.locator("main").getByText(/^E-\d{4} ·/).count();

  await context.setOffline(true);
  await page.goto("/meu/epis").catch(() => {});
  await expect(page.locator("body")).toContainText("Sem internet");
  await expect(page.locator("body")).toContainText("Óculos de proteção");

  await page.goto("/meu/relatar").catch(() => {});
  await page.selectOption("select[name=tipo]", { index: 1 });
  await page.fill("textarea[name=descricao]", relato);
  await page.click("button:has-text('Enviar relato')");
  await expect(page.locator("body")).toContainText("o relato ficou guardado neste celular");

  await context.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(page.locator("body")).toContainText("1 relato(s) guardado(s) foram enviados", { timeout: 15_000 });

  await ir(page, "/meu/relatar");
  await expect(page.locator("main").getByText(/^E-\d{4} ·/)).toHaveCount(relatosAntes + 1);

  // Ao sair, as páginas guardadas do aparelho são apagadas.
  await ir(page, "/meu");
  await page.click("text=Sair");
  await page.waitForURL((u) => !u.pathname.startsWith("/meu"));
  const guardados: string[] = await page.evaluate(() => caches.keys());
  expect(guardados.filter((c) => c.startsWith("meu-paginas"))).toEqual([]);
});
