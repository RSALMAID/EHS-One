import { expect, test } from "@playwright/test";
import { ID, USUARIO, entrar, ir, verNaTela } from "../ajuda";

// Entrega de EPI com CA vencido: avisa, não bloqueia, guarda a situação do CA e baixa o estoque.
test("EPI: entrega com assinatura, aviso de CA vencido e baixa no estoque", async ({ page }) => {
  await entrar(page, USUARIO.ehs);
  await ir(page, `/app/epi/${ID.luva}`);
  const estoque = Number((await page.locator("p:has-text('Estoque:')").first().innerText()).replace(/\D/g, ""));
  expect(estoque).toBeGreaterThan(0);

  await ir(page, "/app/epi/entregas");
  await verNaTela(page, "ca vencido");
  const f = page.locator("form:has(button:has-text('Registrar entrega'))");
  await f.locator("select[name=trabalhador]").selectOption({ label: "Maria Aparecida dos Santos Oliveira Ficticia" });
  await f.locator("select[name=item]").selectOption(ID.luva);
  await f.locator("input[name=tamanho]").fill("9");
  // Assinatura no aparelho: rabisco no quadro + declaração.
  const quadro = f.locator("canvas").first();
  const c = (await quadro.boundingBox())!;
  await page.mouse.move(c.x + 20, c.y + c.height / 2);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(c.x + 20 + i * 15, c.y + c.height / 2 + (i % 2 ? 12 : -12));
  await page.mouse.up();
  await f.locator("input[name=declaro]").check();
  await f.locator("button:has-text('Registrar entrega')").click();
  await verNaTela(page, "Entrega registrada");

  await ir(page, `/app/epi/${ID.luva}`);
  await expect(page.locator("p:has-text('Estoque:')").first()).toHaveText(`Estoque: ${estoque - 1}`);

  // Ficha da trabalhadora mostra a entrega com o CA vencido registrado.
  await ir(page, "/app/epi/ficha/00000000-0000-0000-0000-0000000000e1");
  await verNaTela(page, "Luva de segurança");
  await expect(page.locator("main")).toContainText(/CA vencido|vencido/i);
});
