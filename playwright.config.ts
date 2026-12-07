import { defineConfig, devices } from "@playwright/test";

/**
 * Testes de fluxo (Etapa 14). Rodam contra o ambiente LOCAL de e2e/ambiente/subir.sh:
 * banco fictício + PostgREST + login de teste. Nunca contra o Supabase real.
 * Os testes seguem em ordem (workers: 1) porque alguns mudam dados que outros conferem.
 */
export default defineConfig({
  testDir: "e2e/fluxos",
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "e2e/relatorio" }]],
  use: {
    baseURL: process.env.E2E_URL ?? "http://127.0.0.1:3000",
    trace: "off",
    screenshot: "only-on-failure",
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
  },
  projects: [
    { name: "computador", use: { ...devices["Desktop Chrome"] } },
  ],
});
