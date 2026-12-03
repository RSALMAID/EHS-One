import { hoje, somarDias } from "./datas";

export const TIPOS_LICENCA: Record<string, string> = {
  LP: "Licença Prévia (LP)",
  LI: "Licença de Instalação (LI)",
  LO: "Licença de Operação (LO)",
  LAS: "Licença Ambiental Simplificada (LAS)",
  LAU: "Licença Ambiental Única (LAU)",
  outorga: "Outorga de uso de água",
  AVCB: "AVCB / CLCB (Bombeiros)",
  alvara: "Alvará de funcionamento",
  outra: "Outra",
};

export const FREQUENCIAS: Record<string, string> = {
  unica: "Uma vez",
  mensal: "Mensal",
  trimestral: "Trimestral",
  semestral: "Semestral",
  anual: "Anual",
  continua: "Contínua (sem prazo)",
};

export type SituacaoLicenca = { rotulo: string; cor: "red" | "amber" | "emerald" | "slate"; renovarAte: string | null };

/** Vencida, hora de pedir a renovação (dentro da antecedência) ou vigente. */
export function situacaoLicenca(validade: string | null, antecedencia: number, pedidaEm: string | null): SituacaoLicenca {
  if (!validade) return { rotulo: "sem validade informada", cor: "slate", renovarAte: null };
  const h = hoje();
  const renovarAte = somarDias(validade, -antecedencia);
  if (validade < h) return { rotulo: "vencida", cor: "red", renovarAte };
  if (pedidaEm) return { rotulo: `renovação pedida em ${pedidaEm.split("-").reverse().join("/")}`, cor: "emerald", renovarAte };
  if (renovarAte <= h) return { rotulo: "pedir renovação já", cor: "red", renovarAte };
  if (renovarAte <= somarDias(h, 60)) return { rotulo: "renovação se aproxima", cor: "amber", renovarAte };
  return { rotulo: "vigente", cor: "emerald", renovarAte };
}

/** Prazo de uma condicionante: atrasada, nos próximos 30 dias ou em dia. */
export function situacaoPrazo(prazo: string | null, cumprida: boolean) {
  if (cumprida) return { rotulo: "cumprida", cor: "emerald" as const };
  if (!prazo) return { rotulo: "sem prazo", cor: "slate" as const };
  const h = hoje();
  if (prazo < h) return { rotulo: "atrasada", cor: "red" as const };
  if (prazo <= somarDias(h, 30)) return { rotulo: "vence em até 30 dias", cor: "amber" as const };
  return { rotulo: "em dia", cor: "emerald" as const };
}

export const COR_BADGE = {
  red: "bg-red-50 text-red-700 border-red-200",
  amber: "bg-amber-50 text-amber-800 border-amber-200",
  emerald: "bg-emerald-50 text-emerald-800 border-emerald-200",
  slate: "bg-slate-50 text-slate-600 border-slate-200",
};
