import type { SupabaseClient } from "@supabase/supabase-js";
import { situacaoPt, STATUS_PT, TIPOS_PT } from "./apr";

export type FiltrosPt = {
  estado: string; // "abertas", "todas" ou uma situação
  tipo?: string;
  de?: string;
  ate?: string;
  numero?: string;
  setor?: string;
};

export type LinhaPt = {
  id: string;
  number: number;
  kind: string;
  status: string;
  description: string;
  location: string | null;
  valid_from: string;
  valid_until: string;
  issued_at: string | null;
  closed_at: string | null;
  closing_notes: string | null;
  sectors: { name: string } | null;
  aprs: { number: number } | null;
  /** Lidos à parte (0046 e 0058): a consulta abre igual sem esses SQL. */
  version: number;
  suspend_reason?: string | null;
  received_by?: string | null;
};

const data = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

export const ABERTAS_PT = ["solicitada", "liberada", "suspensa"];

export function lerFiltrosPt(sp: Record<string, string | undefined>): FiltrosPt {
  const estado = sp.estado === "todas" || (sp.estado && sp.estado in STATUS_PT) ? sp.estado : sp.status === "todas" ? "todas" : "abertas";
  return {
    estado,
    tipo: sp.tipo && sp.tipo in TIPOS_PT ? sp.tipo : undefined,
    de: data(sp.de),
    ate: data(sp.ate),
    numero: sp.numero?.replace(/\D/g, "").slice(0, 8) || undefined,
    setor: /^[0-9a-f-]{36}$/i.test(sp.setor ?? "") ? sp.setor : undefined,
  };
}

const COLUNAS =
  "id, number, kind, status, description, location, valid_from, valid_until, issued_at, closed_at, closing_notes, sectors(name), aprs(number)";

/** Consulta de PTs com os filtros. A situação é filtrada aqui (sem o SQL 0058 o banco não conhece Suspensa/Expirada). */
export async function consultarPts(supabase: SupabaseClient, orgId: string, f: FiltrosPt): Promise<LinhaPt[]> {
  let q = supabase.from("work_permits").select(COLUNAS).eq("organization_id", orgId);
  if (f.tipo) q = q.eq("kind", f.tipo);
  if (f.de) q = q.gte("valid_from", `${f.de}T00:00:00-03:00`);
  if (f.ate) q = q.lte("valid_from", `${f.ate}T23:59:59-03:00`);
  if (f.numero) q = q.eq("number", Number(f.numero));
  if (f.setor) q = q.eq("sector_id", f.setor);
  const { data: brutas } = await q.order("number", { ascending: false }).limit(500);
  const linhas = ((brutas ?? []) as unknown as LinhaPt[]).map((p) => ({ ...p, status: situacaoPt(p.status, p.valid_until), version: 1 }));
  const filtradas = linhas
    .filter((p) => (f.estado === "todas" ? true : f.estado === "abertas" ? ABERTAS_PT.includes(p.status) : p.status === f.estado))
    .slice(0, 300);
  const ids = filtradas.map((p) => p.id);
  if (!ids.length) return filtradas;
  const [{ data: ver }, { data: fluxo }] = await Promise.all([
    supabase.from("work_permits").select("id, version").in("id", ids),
    supabase.from("work_permits").select("id, suspend_reason, received_by").in("id", ids),
  ]);
  const versao = new Map((ver ?? []).map((v) => [v.id as string, (v.version as number) ?? 1]));
  const extra = new Map((fluxo ?? []).map((x) => [x.id as string, x as { suspend_reason: string | null; received_by: string | null }]));
  return filtradas.map((p) => ({ ...p, version: versao.get(p.id) ?? 1, ...(extra.get(p.id) ?? {}) }));
}

/** CSV para Excel brasileiro: separador ponto e vírgula e BOM para os acentos. */
export function csvDePts(linhas: LinhaPt[]) {
  const celula = (v: string | number | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const quando = (iso?: string | null) =>
    iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "";
  const cab = [
    "Número", "Versão", "Tipo", "Serviço", "Situação", "APR", "Setor", "Local", "Início", "Fim",
    "Liberada em", "Encerrada/cancelada em", "Observações", "Recebido por", "Motivo da suspensão",
  ];
  const corpo = linhas.map((p) =>
    [
      `PT-${String(p.number).padStart(4, "0")}`, p.version > 1 ? p.version : 1, TIPOS_PT[p.kind]?.nome ?? p.kind, p.description,
      STATUS_PT[p.status] ?? p.status, p.aprs ? `APR-${String(p.aprs.number).padStart(4, "0")}` : "", p.sectors?.name ?? "",
      p.location ?? "", quando(p.valid_from), quando(p.valid_until), quando(p.issued_at), quando(p.closed_at),
      p.closing_notes ?? "", p.received_by ?? "", p.suspend_reason ?? "",
    ].map(celula).join(";"),
  );
  return "﻿" + [cab.map(celula).join(";"), ...corpo].join("\r\n") + "\r\n";
}
