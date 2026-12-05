import type { SupabaseClient } from "@supabase/supabase-js";
import type { AcaoLinha } from "@/components/AcaoCard";
import { CAMPOS_ACAO } from "@/components/AcaoCard";
import { ORIGENS, STATUS_ACAO } from "./acoes";
import { type FluxoAcao, lerFluxoAcoes } from "./acaoFluxo";
import { hoje } from "./datas";

export type FiltrosAcao = {
  status: string; // abertas, atrasadas, aguardando_validacao, eficacia, todas ou uma situação
  origem?: string;
  responsavel?: string;
  de?: string;
  ate?: string;
};

export const FILTROS_ACAO: Record<string, string> = {
  abertas: "Em aberto",
  atrasadas: "Atrasadas",
  aguardando_validacao: "Aguardando validação",
  eficacia: "Eficácia a verificar",
  todas: "Todas",
};

const data = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);

export function lerFiltrosAcao(sp: Record<string, string | undefined>): FiltrosAcao {
  const st = sp.status ?? "abertas";
  return {
    status: st in FILTROS_ACAO || st in STATUS_ACAO ? st : "abertas",
    origem: sp.origem && sp.origem in ORIGENS ? sp.origem : undefined,
    responsavel: /^[0-9a-f-]{36}$/i.test(sp.responsavel ?? "") ? sp.responsavel : undefined,
    de: data(sp.de),
    ate: data(sp.ate),
  };
}

export type LinhaAcao = AcaoLinha & { fx?: FluxoAcao };

export async function consultarAcoes(
  supabase: SupabaseClient,
  orgId: string,
  f: FiltrosAcao,
): Promise<{ linhas: LinhaAcao[]; comFluxo: boolean }> {
  let q = supabase
    .from("actions")
    .select(`${CAMPOS_ACAO}, action_plans(id, number, title)`)
    .eq("organization_id", orgId)
    .order("due_date", { ascending: true, nullsFirst: false });
  if (f.status === "abertas") q = q.in("status", ["aberta", "em_andamento", "aguardando_validacao"]);
  else if (f.status === "atrasadas") q = q.in("status", ["aberta", "em_andamento"]).lt("due_date", hoje());
  else if (f.status === "eficacia") q = q.eq("status", "concluida").is("efficacy_result", null);
  else if (f.status !== "todas") q = q.eq("status", f.status);
  if (f.origem) q = q.eq("origin", f.origem);
  if (f.responsavel) q = q.eq("responsible_id", f.responsavel);
  if (f.de) q = q.gte("due_date", f.de);
  if (f.ate) q = q.lte("due_date", f.ate);
  const { data: brutas } = await q.limit(300);
  const linhas = (brutas ?? []) as unknown as LinhaAcao[];
  const fluxo = await lerFluxoAcoes(supabase, linhas.map((a) => a.id));
  return { linhas: linhas.map((a) => ({ ...a, fx: fluxo?.get(a.id) })), comFluxo: !!fluxo };
}

/** CSV para Excel brasileiro: separador ponto e vírgula e BOM para os acentos. */
export function csvDeAcoes(linhas: LinhaAcao[]) {
  const celula = (v: string | number | null | undefined) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const dia = (d?: string | null) => (d ? d.slice(0, 10).split("-").reverse().join("/") : "");
  const h = hoje();
  const cab = [
    "Número", "Plano", "Origem", "Problema", "Ação", "Responsável", "Situação", "Prazo", "Prazo original", "Reprogramações",
    "Atrasada", "Concluída em", "Eficácia", "Verificar eficácia até", "Motivo (devolução/cancelamento)",
  ];
  const corpo = linhas.map((a) =>
    [
      `#${String(a.number).padStart(4, "0")}`, a.action_plans ? `#${String(a.action_plans.number).padStart(4, "0")} ${a.action_plans.title}` : "",
      ORIGENS[a.origin] ?? a.origin, a.problem, a.action, a.workers?.full_name ?? "", STATUS_ACAO[a.status] ?? a.status,
      dia(a.due_date), dia(a.fx?.due_original), a.fx?.due_changes ?? "",
      ["aberta", "em_andamento"].includes(a.status) && a.due_date && a.due_date < h ? "Sim" : "",
      dia(a.fx?.validated_at), a.efficacy_result === "eficaz" ? "Eficaz" : a.efficacy_result === "nao_eficaz" ? "Não eficaz" : "",
      dia(a.fx?.efficacy_due), a.fx?.return_reason ?? a.fx?.cancel_reason ?? "",
    ].map(celula).join(";"),
  );
  return "﻿" + [cab.map(celula).join(";"), ...corpo].join("\r\n") + "\r\n";
}
