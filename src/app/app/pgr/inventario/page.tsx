import Link from "next/link";
import { BotaoImprimir } from "@/components/BotaoImprimir";
import { STATUS_ACAO } from "@/lib/acoes";
import { inventarioAtual } from "@/lib/inventarioPgr";
import { AVISO_PGR, faixaDe, SITUACAO_RISCO, textoFaixas } from "@/lib/matriz";
import { requireOrg } from "@/lib/org";
import { TIPOS_RISCO } from "@/lib/risco";
import { createClient } from "@/lib/supabase/server";

export default async function InventarioPage() {
  const org = await requireOrg();
  const supabase = await createClient();
  const { matriz: m, riscos: linhas } = await inventarioAtual(supabase, org.id);
  const { data: ultima } = await supabase
    .from("pgr_revisions")
    .select("number, published_at")
    .eq("organization_id", org.id)
    .order("number", { ascending: false })
    .limit(1)
    .maybeSingle();

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <Link href="/app/pgr" className="text-sm text-emerald-700 underline">← GRO / PGR</Link>
        <div className="flex gap-2">
          <Link href="/app/pgr/revisoes" className="btn-ghost">Revisões</Link>
          <a href="/app/pgr/exportar" className="btn-ghost">Excel</a>
          <BotaoImprimir />
        </div>
      </div>
      <h1 className="mt-3 text-2xl font-bold">Inventário de Riscos</h1>
      <p className="text-sm text-slate-600">
        {org.name} · gerado em {new Date().toLocaleDateString("pt-BR")} · {linhas.length} riscos ·{" "}
        {linhas.filter((l) => l.validado_em).length} validados ·{" "}
        {ultima
          ? `última revisão publicada: Rev. ${String(ultima.number).padStart(2, "0")} em ${new Date(ultima.published_at).toLocaleDateString("pt-BR")}`
          : "nenhuma revisão publicada"}
      </p>
      <p className="mt-2 rounded-md border border-slate-200 bg-slate-50 p-2 text-xs text-slate-700">{AVISO_PGR}</p>

      <div className="mt-4 overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-300 bg-slate-100">
              {["Local", "Atividade", "Tipo", "Perigo", "Fonte", "Agravos", "Expostos", "S", "P", "Nível", "Controles existentes",
                "Controles adicionais", "Residual", "Ações", "Situação", "Validado"].map((h) => (
                <th key={h} className="px-2 py-1 font-semibold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l) => {
              const residual = l.severidade_residual && l.probabilidade_residual ? l.severidade_residual * l.probabilidade_residual : null;
              return (
                <tr key={l.id} className="border-b border-slate-200 align-top">
                  <td className="px-2 py-1">{l.unidade} › {l.setor} › {l.processo}</td>
                  <td className="px-2 py-1">{l.atividade}</td>
                  <td className="px-2 py-1">{TIPOS_RISCO[l.tipo]}</td>
                  <td className="px-2 py-1">{l.perigo}</td>
                  <td className="px-2 py-1">{l.fonte ?? ""}</td>
                  <td className="px-2 py-1">{l.dano ?? ""}</td>
                  <td className="px-2 py-1">{l.funcoes.join(", ")}{l.expostos != null && ` (${l.expostos})`}</td>
                  <td className="px-2 py-1">{l.severidade}</td>
                  <td className="px-2 py-1">{l.probabilidade}</td>
                  <td className="px-2 py-1">
                    {faixaDe(m, l.nivel).nome} ({l.nivel})
                    {l.matriz !== m.size && <span className="block font-medium text-amber-700">Reavaliar</span>}
                  </td>
                  <td className="px-2 py-1">{l.controles_existentes ?? ""}</td>
                  <td className="px-2 py-1">{l.controles_adicionais ?? ""}</td>
                  <td className="px-2 py-1">{residual ? `${faixaDe(m, residual).nome} (${residual})` : ""}</td>
                  <td className="px-2 py-1">
                    {l.acoes.map((a) => (
                      <span key={a.numero} className="block">
                        #{String(a.numero).padStart(4, "0")} {a.acao} · {STATUS_ACAO[a.situacao] ?? a.situacao}
                        {a.prazo && ` · ${new Date(`${a.prazo}T12:00:00`).toLocaleDateString("pt-BR")}`}
                      </span>
                    ))}
                  </td>
                  <td className="px-2 py-1">{SITUACAO_RISCO[l.situacao] ?? l.situacao}</td>
                  <td className="px-2 py-1">{l.validado_em ? new Date(l.validado_em).toLocaleDateString("pt-BR") : "Pendente"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-xs text-slate-500">
        Matriz {m.size}x{m.size} (nível = severidade × probabilidade): {textoFaixas(m)}.
      </p>
    </div>
  );
}
