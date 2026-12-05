import type { NextConfig } from "next";

// Endereço do Supabase do projeto (o navegador fala com ele para login, fotos e uploads).
function origemSupabase(): string {
  try {
    const bruto = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/^["']|["']$/g, "");
    return new URL(/^[a-z]+:\/\//i.test(bruto) ? bruto : `https://${bruto}`).origin;
  } catch {
    return "https://*.supabase.co";
  }
}

const dev = process.env.NODE_ENV !== "production";
const supabase = origemSupabase();
const supabaseWs = supabase.replace(/^http/, "ws");

// Política de conteúdo (CSP): o site só carrega código e estilos dele mesmo,
// só conversa com ele mesmo e com o Supabase, e não pode ser aberto dentro de outro site.
// 'unsafe-inline' em script é exigência do Next sem nonce (scripts de hidratação na página).
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${supabase}`,
  "font-src 'self' data:",
  `connect-src 'self' ${supabase} ${supabaseWs}`,
  "worker-src 'self'",
  "manifest-src 'self'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(dev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const cabecalhos = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Localização fica liberada só para o próprio site (relato de desvio grava o ponto); câmera só pelo próprio site (foto pelo celular); microfone não é usado.
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self), payment=(), usb=(), interest-cohort=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Fotos e PDFs de evidência sobem por server action.
  experimental: {
    serverActions: { bodySizeLimit: "10mb" },
    // Telas já abertas nos últimos 30 s voltam na hora, sem ir ao servidor de novo
    // (ex.: ir e voltar entre perigos da APR ou entre itens do menu).
    // Salvar um formulário limpa essa memória, então ninguém vê dado velho do que acabou de salvar.
    staleTimes: { dynamic: 30 },
  },
  async headers() {
    return [{ source: "/:path*", headers: cabecalhos }];
  },
};

export default nextConfig;
