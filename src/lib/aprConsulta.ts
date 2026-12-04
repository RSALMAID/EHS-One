import type { SupabaseClient } from "@supabase/supabase-js";

export type FiltrosApr = {
  aba: "minhas" | "pendencias" | "todas";
  de?: string;
  ate?: string;
  numero?: string;
  setor?: string;
  estado?: string;
};

export type LinhaApr = {
  id: string;
  number: number;
  title: string;
  status: string;
  planned_on: string;
  location: string | null;
  equipment_tag: string | null;
  revision: number;
  created_by: string | null;
  sectors: { name: string } | null;
};

const data = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

export function lerFiltros(sp: Record<string, string | undefined>): FiltrosApr {
  const aba = sp.aba === "pendencias" || sp.aba === "todas" ? sp.aba : "minhas";
  return {
    aba,
    de: data(sp.de),
    ate: data(sp.ate),
    numero: sp.numero?.replace(/\D/g, "").slice(0, 8) || undefined,
    setor: /^[0-9a-f-]{36}$/i.test(sp.setor ?? "") ? sp.setor : undefined,
    estado: ["rascunho", "aprovada", "reprovada", "encerrada", "aguardando_aprovacao"].includes(sp.estado ?? "") ? sp.estado : undefined,
  };
}

const COLUNAS = "id, number, title, status, planned_on, location, equipment_tag, revision, created_by, sectors(name)";

/** Consulta de APRs com os filtros. O banco só devolve o que a pessoa pode ver. */
export async function consultarAprs(
  supabase: SupabaseClient,
  orgId: string,
  userId: string,
  workerId: string | null,
  f: FiltrosApr,
): Promise<LinhaApr[]> {
  const base = () => {
    let q = supabase.from("aprs").select(COLUNAS).eq("organization_id", orgId);
    if (f.de) q = q.gte("planned_on", f.de);
    if (f.ate) q = q.lte("planned_on", f.ate);
    if (f.numero) q = q.eq("number", Number(f.numero));
    if (f.setor) q = q.eq("sector_id", f.setor);
    if (f.estado) q = q.eq("status", f.estado);
    return q.order("number", { ascending: false }).limit(300);
  };
  if (f.aba === "todas") return ((await base()).data ?? []) as unknown as LinhaApr[];
  if (f.aba === "minhas") return ((await base().eq("created_by", userId)).data ?? []) as unknown as LinhaApr[];
  // Pendências: APRs em que tenho assinatura em aberto, mais os meus rascunhos e devolvidas.
  const { data: sigs } = workerId
    ? await supabase.from("task_signatures").select("apr_id").eq("worker_id", workerId).is("signed_at", null).not("apr_id", "is", null)
    : { data: [] as { apr_id: string }[] };
  const ids = [...new Set((sigs ?? []).map((s) => s.apr_id))];
  const [porAssinatura, meusAbertos] = await Promise.all([
    ids.length ? base().in("id", ids) : Promise.resolve({ data: [] }),
    base().eq("created_by", userId).in("status", ["rascunho", "reprovada"]),
  ]);
  const todas = [...(porAssinatura.data ?? []), ...(meusAbertos.data ?? [])] as unknown as LinhaApr[];
  const vistos = new Set<string>();
  return todas.filter((a) => (vistos.has(a.id) ? false : (vistos.add(a.id), true))).sort((a, b) => b.number - a.number);
}

/** CSV para Excel brasileiro: separador ponto e vírgula e BOM para os acentos. */
export function csvDeAprs(linhas: LinhaApr[], rotuloEstado: (s: string) => string) {
  const celula = (v: string | number | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const cab = ["Número", "Tarefa", "Estado", "Revisão", "Data", "Setor", "Local", "Equipamento"];
  const corpo = linhas.map((a) =>
    [
      `APR-${String(a.number).padStart(4, "0")}`, a.title, rotuloEstado(a.status), a.revision ? `R${a.revision}` : "",
      a.planned_on.split("-").reverse().join("/"), a.sectors?.name ?? "", a.location ?? "", a.equipment_tag ?? "",
    ].map(celula).join(";"),
  );
  return "﻿" + [cab.map(celula).join(";"), ...corpo].join("\r\n") + "\r\n";
}
