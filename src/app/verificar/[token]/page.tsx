import type { Metadata } from "next";
import { dataBR, hoje } from "@/lib/datas";
import { type Conferencia, treinamentoValido } from "@/lib/carteirinha";
import { RESULTADOS } from "@/lib/saude";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Conferência de carteirinha · EHS One", robots: { index: false } };

type Props = { params: Promise<{ token: string }> };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function VerificarPage({ params }: Props) {
  const { token } = await params;
  const supabase = await createClient();
  const { data } = UUID.test(token) ? await supabase.rpc("badge_lookup", { p_token: token }) : { data: null };
  const c = data as Conferencia | null;
  const agora = new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

  return (
    <main className="mx-auto min-h-screen max-w-md bg-slate-50 p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">EHS One · conferência de carteirinha</p>
      {!c ? (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          <p className="font-semibold">Carteirinha não encontrada</p>
          <p className="mt-1 text-sm">O código não existe ou foi substituído por um novo. Peça a carteirinha atual.</p>
        </div>
      ) : (
        <>
          <div className={`mt-4 rounded-xl border p-4 ${c.ativo ? "border-emerald-200 bg-white" : "border-red-200 bg-red-50"}`}>
            <p className="text-xl font-bold">{c.nome}</p>
            <p className="text-sm text-slate-600">
              {[c.cargo, c.setor].filter(Boolean).join(" · ") || "—"}
            </p>
            <p className="text-sm text-slate-600">
              {c.empresa}
              {c.contratada ? " · terceiro (contratada)" : ""}
            </p>
            <p className={`mt-2 inline-block rounded-full px-3 py-1 text-sm font-medium ${c.ativo ? "bg-emerald-100 text-emerald-800" : "bg-red-100 text-red-800"}`}>
              {c.ativo ? "Ativo na empresa" : "Inativo: não está mais na empresa"}
            </p>
          </div>

          {typeof c.liberado === "boolean" && (
            <div className={`mt-3 rounded-xl border p-4 ${c.liberado ? "border-emerald-300 bg-emerald-50" : "border-red-300 bg-red-50"}`}>
              <p className={`text-lg font-bold ${c.liberado ? "text-emerald-800" : "text-red-800"}`}>
                {c.liberado ? "🟢 Liberado para entrar" : "🔴 Bloqueado"}
              </p>
              <p className="text-sm text-slate-700">Terceiro da {c.contratada_nome ?? "contratada"}</p>
              {!c.liberado &&
                (c.motivos?.length ? (
                  <p className="mt-1 text-sm text-red-800">{c.motivos.join(" · ")}</p>
                ) : (
                  <p className="mt-1 text-sm text-slate-600">O motivo aparece para a equipe de segurança logada.</p>
                ))}
            </div>
          )}

          <h2 className="mt-5 font-semibold">Treinamentos</h2>
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm">
            {c.treinamentos.map((t) => {
              const ok = treinamentoValido(t.vence);
              return (
                <li key={`${t.nome}-${t.realizado}`} className="flex items-start justify-between gap-2 px-4 py-2">
                  <span>
                    {t.nome}
                    {t.nr ? ` (${t.nr})` : ""}
                    <span className="block text-xs text-slate-500">feito em {dataBR(t.realizado)}</span>
                  </span>
                  <span className={`whitespace-nowrap text-xs font-medium ${ok ? "text-emerald-700" : "text-red-700"}`}>
                    {t.vence ? `${ok ? "válido até" : "venceu em"} ${dataBR(t.vence)}` : "não vence"}
                  </span>
                </li>
              );
            })}
            {!c.treinamentos.length && <li className="px-4 py-3 text-slate-500">Nenhum treinamento registrado.</li>}
          </ul>

          {c.equipe && (
            <div className="mt-5 rounded-xl border border-slate-200 bg-white p-4 text-sm">
              <p className="font-semibold">ASO (só a equipe da empresa vê)</p>
              {c.aso ? (
                <p className="mt-1">
                  <span className={RESULTADOS[c.aso.resultado]?.classe}>{RESULTADOS[c.aso.resultado]?.texto ?? c.aso.resultado}</span>
                  {` · emitido em ${dataBR(c.aso.emitido)}`}
                  {c.aso.proximo && (
                    <span className={c.aso.proximo < hoje() ? "text-red-700" : ""}>{` · próximo ${dataBR(c.aso.proximo)}`}</span>
                  )}
                </p>
              ) : (
                <p className="mt-1 text-slate-500">Nenhum ASO registrado.</p>
              )}
            </div>
          )}
          <p className="mt-5 text-xs text-slate-500">Consultado em {agora}. As informações são as do sistema neste momento.</p>
        </>
      )}
    </main>
  );
}
