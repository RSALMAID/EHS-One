import type { SupabaseClient } from "@supabase/supabase-js";
import { EVENTO_ABERTO, STATUS_EVENTO, TIPOS_EVENTO } from "./eventos";
import { atrasado, lerFluxoEventos } from "./eventoFluxo";

export type FiltrosEvento = {
  estado: string; // "abertos", "todos", "atrasados" ou uma situação
  grupo: "todos" | "evento" | "desvio";
  tipo?: string;
  de?: string;
  ate?: string;
  numero?: string;
  setor?: string;
};

export type LinhaEvento = {
  id: string;
  number: number;
  kind: string;
  status: string;
  occurred_at: string;
  description: string;
  location: string | null;
  severity: number | null;
  probability: number | null;
  potential_level: number | null;
  closed_at: string | null;
  sectors: { name: string } | null;
  /** Do SQL 0059 (lidos à parte). */
  matrix_size?: number | null;
  investigation_due?: string | null;
  closing_notes?: string | null;
  cancel_reason?: string | null;
  atrasado?: boolean;
};

const data = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

export function lerFiltrosEvento(sp: Record<string, string | undefined>): FiltrosEvento {
  const e = sp.estado ?? sp.status;
  const estado = e === "todos" || e === "atrasados" || (e && e in STATUS_EVENTO) ? e : "abertos";
  return {
    estado,
    grupo: sp.grupo === "evento" || sp.grupo === "desvio" ? sp.grupo : "todos",
    tipo: sp.tipo && sp.tipo in TIPOS_EVENTO ? sp.tipo : undefined,
    de: data(sp.de),
    ate: data(sp.ate),
    numero: sp.numero?.replace(/\D/g, "").slice(0, 8) || undefined,
    setor: /^[0-9a-f-]{36}$/i.test(sp.setor ?? "") ? sp.setor : undefined,
  };
}

const COLUNAS =
  "id, number, kind, status, occurred_at, description, location, severity, probability, potential_level, closed_at, sectors(name)";

export async function consultarEventos(supabase: SupabaseClient, orgId: string, f: FiltrosEvento): Promise<LinhaEvento[]> {
  let q = supabase.from("events").select(COLUNAS).eq("organization_id", orgId);
  const tipos = Object.entries(TIPOS_EVENTO)
    .filter(([k, t]) => (f.grupo === "todos" || t.grupo === f.grupo) && (!f.tipo || k === f.tipo))
    .map(([k]) => k);
  q = q.in("kind", tipos);
  if (f.estado === "abertos" || f.estado === "atrasados") q = q.in("status", EVENTO_ABERTO);
  else if (f.estado !== "todos") q = q.eq("status", f.estado);
  if (f.de) q = q.gte("occurred_at", `${f.de}T00:00:00-03:00`);
  if (f.ate) q = q.lte("occurred_at", `${f.ate}T23:59:59-03:00`);
  if (f.numero) q = q.eq("number", Number(f.numero));
  if (f.setor) q = q.eq("sector_id", f.setor);
  const { data: brutas } = await q.order("occurred_at", { ascending: false }).limit(300);
  const linhas = (brutas ?? []) as unknown as LinhaEvento[];
  const fluxo = await lerFluxoEventos(supabase, linhas.map((e) => e.id));
  const todas = linhas.map((e) => {
    const x = fluxo?.get(e.id);
    return { ...e, ...(x ?? {}), atrasado: atrasado(e.status, x?.investigation_due) } as LinhaEvento;
  });
  return f.estado === "atrasados" ? todas.filter((e) => e.atrasado) : todas;
}

/** CSV para Excel brasileiro: separador ponto e vírgula e BOM para os acentos. Sem dados de quem relatou nem de lesão. */
export function csvDeEventos(linhas: LinhaEvento[]) {
  const celula = (v: string | number | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const quando = (iso?: string | null) =>
    iso ? new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" }) : "";
  const dia = (d?: string | null) => (d ? d.split("-").reverse().join("/") : "");
  const cab = [
    "Número", "Data", "Tipo", "Grupo", "Situação", "Setor", "Local", "Descrição", "Severidade", "Probabilidade", "Nível",
    "Matriz", "Prazo da investigação", "Atrasado", "Concluído/cancelado em", "Observação/motivo",
  ];
  const corpo = linhas.map((e) =>
    [
      `E-${String(e.number).padStart(4, "0")}`, quando(e.occurred_at), TIPOS_EVENTO[e.kind]?.nome ?? e.kind,
      TIPOS_EVENTO[e.kind]?.grupo === "desvio" ? "Desvio" : "Evento", STATUS_EVENTO[e.status] ?? e.status, e.sectors?.name ?? "",
      e.location ?? "", e.description, e.severity ?? "", e.probability ?? "", e.potential_level ?? "",
      e.matrix_size ? `${e.matrix_size}x${e.matrix_size}` : "", dia(e.investigation_due), e.atrasado ? "Sim" : "",
      quando(e.closed_at), e.cancel_reason ?? e.closing_notes ?? "",
    ].map(celula).join(";"),
  );
  return "﻿" + [cab.map(celula).join(";"), ...corpo].join("\r\n") + "\r\n";
}
