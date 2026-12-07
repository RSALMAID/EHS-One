import { expect, test } from "@playwright/test";
import { USUARIO, entrar, ir, verNaTela } from "../ajuda";

// Ciclo completo: trabalhador relata → gestão analisa e cria a ação → responsável envia evidência →
// gestão devolve → responsável reenvia → gestão valida → eficácia → evento concluído.
test("relato do trabalhador vira ação validada com eficácia", async ({ browser }) => {
  const marca = `E2E ${Date.now()}`;
  const relato = `${marca} piso molhado sem sinalização`;
  const acao = `${marca} instalar placas de piso molhado`;

  const trab = await (await browser.newContext()).newPage();
  const ehs = await (await browser.newContext()).newPage();

  // 1. Trabalhador relata pelo Meu EHS.
  await entrar(trab, USUARIO.trabalhador);
  await ir(trab, "/meu/relatar");
  await trab.selectOption("select[name=tipo]", "desvio_seguranca");
  await trab.fill("textarea[name=descricao]", relato);
  await trab.click("button:has-text('Enviar relato')");
  await verNaTela(trab, "Relato enviado");

  // 2. Gestão acha o relato, inicia a análise e cria a ação para o trabalhador.
  await entrar(ehs, USUARIO.ehs);
  await ir(ehs, "/app/eventos?estado=todos");
  const href = await ehs.locator("li").filter({ hasText: relato }).locator("a").first().getAttribute("href");
  await ir(ehs, href!);
  await verNaTela(ehs, "Relato original");
  await ehs.click("button:has-text('Iniciar análise')");
  await verNaTela(ehs, "Em análise");
  const nova = ehs.locator("form:has(button:has-text('Criar ação'))");
  await nova.locator("input[name=acao]").fill(acao);
  const opcoes = await nova.locator("select[name=responsavel] option").allInnerTexts();
  await nova.locator("select[name=responsavel]").selectOption({ index: opcoes.findIndex((o) => o.startsWith("Maria")) });
  await nova.locator("input[name=prazo]").fill("2030-12-30");
  await nova.locator("button:has-text('Criar ação')").click();
  await verNaTela(ehs, acao);
  const urlEvento = ehs.url();

  // 3. Sem nota nem foto, não envia; com nota, vai para validação.
  await ir(trab, "/meu/acoes");
  const cartao = trab.locator("form").filter({ hasText: acao });
  await cartao.locator("textarea[name=nota]").fill("Coloquei duas placas no corredor");
  await cartao.locator("button:has-text('Concluí')").click();
  await verNaTela(trab, "Enviado para validação");

  // 4. Gestão devolve, pedindo foto.
  await ir(ehs, "/app/acoes/todas?status=aguardando_validacao");
  let linha = ehs.locator("li").filter({ hasText: acao });
  await expect(linha).toContainText("Aguardando validação");
  await linha.locator("summary:has-text('Devolver')").click();
  await linha.locator("input[name=motivo][placeholder='O que falta']").fill("Faltou mostrar a placa no local");
  await linha.locator("button:has-text('Devolver')").click();
  await expect(ehs.locator("li").filter({ hasText: acao })).toHaveCount(0); // saiu da fila de validação

  // 5. Trabalhador vê o motivo e reenvia.
  await ir(trab, "/meu/acoes");
  const devolvida = trab.locator("form").filter({ hasText: acao });
  await expect(devolvida).toContainText("Devolvida pela gestão: Faltou mostrar a placa no local");
  await devolvida.locator("textarea[name=nota]").fill("Placas no corredor A, ao lado da máquina 3");
  await devolvida.locator("button:has-text('Concluí')").click();
  await verNaTela(trab, "Enviado para validação");

  // 6. Gestão valida e registra a eficácia.
  await ir(ehs, "/app/acoes/todas?status=aguardando_validacao");
  linha = ehs.locator("li").filter({ hasText: acao });
  await linha.locator("button:has-text('Validar e concluir')").click();
  await expect(ehs.locator("li").filter({ hasText: acao })).toHaveCount(0);
  await ir(ehs, "/app/acoes/todas?status=eficacia");
  linha = ehs.locator("li").filter({ hasText: acao });
  await expect(linha).toContainText("Concluída");
  await linha.locator("summary:has-text('eficácia')").click();
  await linha.locator("input[name=obs]").fill("Ronda de 30 dias sem novo desvio");
  await linha.locator("button:has-text('Registrar eficácia')").click();
  await expect(ehs.locator("li").filter({ hasText: acao })).toHaveCount(0); // saiu de "eficácia a verificar"
  await ir(ehs, "/app/acoes/todas?status=todas");
  await expect(ehs.locator("li").filter({ hasText: acao })).toContainText("Eficácia: eficaz");

  // 7. Evento classificado na matriz e concluído.
  await ir(ehs, urlEvento);
  const classif = ehs.locator("form:has(select[name=severidade])");
  await classif.locator("select[name=severidade]").selectOption("2");
  await classif.locator("select[name=probabilidade]").selectOption("3");
  await classif.locator("input[name=imediata]").fill("Área isolada com cone");
  await classif.locator("button:has-text('Salvar')").click();
  await expect(ehs.locator("main")).not.toContainText("Classifique o evento na matriz");
  await ehs.locator("input[name=notas]").fill("Tratado com sinalização permanente");
  await ehs.click("button:has-text('Concluir')");
  await verNaTela(ehs, "Concluído");
});
