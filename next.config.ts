import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Fotos e PDFs de evidência sobem por server action.
  experimental: {
    serverActions: { bodySizeLimit: "10mb" },
    // Telas já abertas nos últimos 30 s voltam na hora, sem ir ao servidor de novo
    // (ex.: ir e voltar entre perigos da APR ou entre itens do menu).
    // Salvar um formulário limpa essa memória, então ninguém vê dado velho do que acabou de salvar.
    staleTimes: { dynamic: 30 },
  },
};

export default nextConfig;
