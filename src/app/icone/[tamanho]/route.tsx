import { ImageResponse } from "next/og";

// Ícone do app (PWA), desenhado na hora: o símbolo do logo sobre fundo branco,
// com margem para caber no recorte redondo dos celulares.
export async function GET(_req: Request, { params }: { params: Promise<{ tamanho: string }> }) {
  const { tamanho } = await params;
  const lado = tamanho === "512" ? 512 : 192;
  const s = Math.round(lado * 0.64);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#ffffff" }}>
        <svg width={s} height={s} viewBox="0 0 64 64">
          <path
            d="M5 19V10a5 5 0 0 1 5-5h9M45 5h9a5 5 0 0 1 5 5v9M5 45v9a5 5 0 0 0 5 5h9M59 45v9a5 5 0 0 1-5 5h-9"
            fill="none"
            stroke="#314452"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M32 12c6 4 11 5 16 5v14c0 11-7 18-16 22-9-4-16-11-16-22V17c5 0 10-1 16-5Z" fill="#279683" />
          <path d="M32 12v41c9-4 16-11 16-22V17c-5 0-10-1-16-5Z" fill="#000000" fillOpacity="0.14" />
          <path d="m24 32 6 6 11-13" fill="none" stroke="#ffffff" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    ),
    { width: lado, height: lado, headers: { "Cache-Control": "public, max-age=86400" } },
  );
}
