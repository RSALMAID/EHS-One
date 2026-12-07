import { expect, test } from "@playwright/test";
import { USUARIO, entrar, ir, texto, verNaTela } from "../ajuda";

// Empresa de demonstração (Etapa 15, supabase/demo/demo_1_empresa.sql e demo_2_operacao.sql): cada perfil vê o que vai ser mostrado ao cliente.
const DEMO = {
  ehs: "ehs.demo@example.com",
  gestor: "gestor.demo@example.com",
  trabalhador: "trabalhador.demo@example.com",
  executivo: "executivo.demo@example.com",
  auditor: "auditor.demo@example.com",
};

test.describe("Demo · Metalúrgica Demonstração", () => {
  test("EHS vê APR, PT, eventos, ações, EPI e PGR da demo", async ({ page }) => {
    await entrar(page, DEMO.ehs);
    await ir(page, "/app/apr?aba=todas");
    await verNaTela(page, "Troca de rolamento do torno CNC T-03");
    await verNaTela(page, "Lixamento manual de peças soldadas");
    await ir(page, "/app/pt");
    await verNaTela(page, "Inspeção do trilho da ponte rolante");
    await ir(page, "/app/eventos?estado=todos");
    await verNaTela(page, "Empilhadeira passou rente a pedestre na faixa");
    await verNaTela(page, "Lixo reciclável misturado ao comum");
    await ir(page, "/app/acoes/todas");
    await verNaTela(page, "Instalar rodapé de 20 cm no mezanino");
    await ir(page, "/app/epi");
    await verNaTela(page, "Respirador semifacial com filtro químico");
    await ir(page, "/app/pgr");
    expect(await texto(page)).toMatch(/Usinagem|Caldeiraria/);
  });

  test("a demo não mistura com outras empresas", async ({ page }) => {
    await entrar(page, DEMO.ehs);
    await ir(page, "/app/apr?aba=todas");
    expect(await texto(page)).not.toContain("Troca de correia");
    await entrar(page, USUARIO.ehs);
    await ir(page, "/app/apr?aba=todas");
    expect(await texto(page)).not.toContain("Troca de rolamento do torno CNC T-03");
  });

  test("gestor entra na Gestão", async ({ page }) => {
    await entrar(page, DEMO.gestor);
    await ir(page, "/app/eventos?estado=todos");
    await verNaTela(page, "Corte profundo na mão");
  });

  test("trabalhador vê o Meu EHS com os próprios EPIs", async ({ page }) => {
    await entrar(page, DEMO.trabalhador);
    await expect(page).toHaveURL(/\/meu/);
    await ir(page, "/meu/epis");
    await verNaTela(page, /Óculos de proteção incolor|Protetor auricular tipo plug|Luva de vaqueta/);
  });

  test("executivo vê o painel com TF e horas do ano", async ({ page }) => {
    await entrar(page, DEMO.executivo);
    await ir(page, "/painel");
    const t = await texto(page);
    expect(t).toContain("Taxa de frequência (TF)");
    expect(t).toMatch(/[1-9]\d* acidente\(s\) com lesão/);
  });

  test("auditor lê as APRs da demo", async ({ page }) => {
    await entrar(page, DEMO.auditor);
    await ir(page, "/app/apr?aba=todas");
    await verNaTela(page, "Troca de rolamento do torno CNC T-03");
  });
});
