import { defineConfig, devices } from "@playwright/test";

/**
 * Testes de tela no SITE DE HOMOLOGAÇÃO (Etapa 16), com os logins da empresa DEMO.
 * Só leem: não gravam nada. Rodam pelo GitHub (Actions › Testar homologação).
 * Precisam de HOMOLOG_URL, HOMOLOG_DEMO_SENHA e, se o site estiver trancado, HOMOLOG_CODIGO_ACESSO.
 */
export default defineConfig({
  testDir: "e2e/homologacao",
  workers: 1,
  fullyParallel: false,
  retries: 1,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "e2e/relatorio-homologacao" }]],
  use: {
    baseURL: process.env.HOMOLOG_URL ?? "https://ehs-one-homolog.vercel.app",
    trace: "off",
    screenshot: "only-on-failure",
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
  },
  projects: [{ name: "computador", use: { ...devices["Desktop Chrome"] } }],
});
