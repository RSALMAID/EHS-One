import { headers } from "next/headers";
import qrcode from "qrcode-generator";
import { hoje } from "./datas";

/** Endereço público do site, a partir do pedido atual. */
export async function origemDoSite() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/** QR em SVG (gerado aqui, sem serviço externo). */
export function qrSvg(texto: string) {
  const qr = qrcode(0, "M");
  qr.addData(texto);
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
}

export type Conferencia = {
  nome: string;
  empresa: string;
  cargo: string | null;
  setor: string | null;
  ativo: boolean;
  contratada: boolean;
  treinamentos: { nome: string; nr: string | null; realizado: string; vence: string | null }[];
  equipe?: boolean;
  liberado?: boolean;
  contratada_nome?: string | null;
  motivos?: string[];
  aso?: { resultado: string; emitido: string; proximo: string | null } | null;
};

export const treinamentoValido = (vence: string | null) => !vence || vence >= hoje();
