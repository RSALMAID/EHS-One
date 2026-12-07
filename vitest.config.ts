import tsconfigPaths from "vite-tsconfig-paths";
import { defineConfig } from "vitest/config";

// Testes de unidade: regras e contas puras (sem banco nem navegador).
export default defineConfig({
  plugins: [tsconfigPaths()],
  test: { include: ["tests/unidade/**/*.test.ts"], environment: "node" },
});
