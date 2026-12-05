import Link from "next/link";
import { Erro } from "@/components/Erro";
import { MatrizRisco } from "@/components/MatrizRisco";
import { lerMatriz, matrizPadrao } from "@/lib/matriz";
import { ehAdministrador } from "@/lib/nav";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { salvarMatriz } from "../actions";

type Props = { searchParams: Promise<{ erro?: string; ok?: string; tamanho?: string }> };

/** Matriz de risco da empresa: tamanho (3x3, 4x4, 5x5), nomes e faixas de nível. */
export default async function MatrizPage({ searchParams }: Props) {
  const { erro, ok, tamanho } = await searchParams;
  const org = await requireOrg();
  const supabase = await createClient();
  const atual = await lerMatriz(supabase, org.id);
  const admin = ehAdministrador(org.role);
  const escolhido = Number(tamanho);
  // Trocar o tamanho no seletor mostra a matriz padrão daquele tamanho para ajustar antes de salvar.
  const m = [3, 4, 5].includes(escolhido) && escolhido !== atual.size ? matrizPadrao(escolhido) : atual;
  const trocando = m.size !== atual.size;
  const { count: reavaliar } = await supabase
    .from("risks")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", org.id)
    .neq("matrix_size", atual.size);

  return (
    <div>
      <Link href="/app/pgr" className="text-sm text-emerald-700 underline">← GRO / PGR</Link>
      <h1 className="titulo mt-3">Matriz de risco</h1>
      <p className="mt-1 text-sm text-slate-600">
        Nível do risco = severidade × probabilidade. A empresa escolhe o tamanho da matriz, os nomes e onde começa cada faixa.
        {!atual.configurada && " Esta empresa ainda usa a matriz padrão 5x5."}
      </p>
      <Erro mensagem={erro} />
      {ok && <p className="mt-3 rounded-md bg-emerald-50 p-3 text-sm text-emerald-900">Matriz salva.</p>}
      {(reavaliar ?? 0) > 0 && (
        <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {reavaliar} risco(s) foram avaliados em outra matriz e estão marcados <strong>Reavaliar</strong>. Abra cada um no PGR,
          ajuste severidade e probabilidade e salve.
        </p>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="font-semibold">{trocando ? `Prévia ${m.size}x${m.size}` : `Matriz atual ${m.size}x${m.size}`}</h2>
          <div className="mt-3"><MatrizRisco matriz={m} /></div>
        </section>

        {admin ? (
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <form method="get" className="flex flex-wrap items-end gap-2 text-sm">
              <label>
                Tamanho
                <select name="tamanho" defaultValue={m.size} className="input mt-1">
                  {[3, 4, 5].map((t) => <option key={t} value={t}>{t}x{t}</option>)}
                </select>
              </label>
              <button className="btn-ghost">Ver</button>
            </form>
            {trocando && (
              <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
                Ao salvar em {m.size}x{m.size}, todos os riscos avaliados na matriz {atual.size}x{atual.size} ficam marcados
                &quot;Reavaliar&quot; até alguém revisar severidade e probabilidade. As revisões já publicadas não mudam.
              </p>
            )}
            <form action={salvarMatriz} className="mt-4 space-y-4 text-sm">
              <input type="hidden" name="tamanho" value={m.size} />
              <fieldset>
                <legend className="font-medium">Severidade (1 = menor)</legend>
                <div className="mt-1 grid gap-2 sm:grid-cols-2">
                  {m.severity_labels.map((l, i) => (
                    <label key={`s${m.size}${i}`} className="flex items-center gap-2">
                      <span className="w-4 text-slate-500">{i + 1}</span>
                      <input name={`sev${i + 1}`} defaultValue={l} required className="input py-1" />
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend className="font-medium">Probabilidade (1 = menor)</legend>
                <div className="mt-1 grid gap-2 sm:grid-cols-2">
                  {m.probability_labels.map((l, i) => (
                    <label key={`p${m.size}${i}`} className="flex items-center gap-2">
                      <span className="w-4 text-slate-500">{i + 1}</span>
                      <input name={`prob${i + 1}`} defaultValue={l} required className="input py-1" />
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend className="font-medium">Faixas de nível (de 2 a 4, da mais baixa para a mais alta)</legend>
                <p className="text-xs text-slate-500">
                  A primeira começa no nível 1. Nível máximo nesta matriz: {m.size * m.size}. Deixe o nome em branco para não usar a faixa.
                </p>
                <div className="mt-1 space-y-2">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={`f${m.size}${i}`} className="flex flex-wrap items-center gap-2">
                      <input name={`faixa_nome${i}`} defaultValue={m.bands[i]?.nome ?? ""} placeholder="Nome (ex.: Alto)" className="input w-40 py-1" />
                      <label className="flex items-center gap-1 text-xs text-slate-600">
                        a partir do nível
                        <input
                          name={`faixa_min${i}`}
                          type="number"
                          min={1}
                          max={m.size * m.size}
                          defaultValue={m.bands[i]?.min ?? ""}
                          className="input w-20 py-1"
                        />
                      </label>
                    </div>
                  ))}
                </div>
              </fieldset>
              <button className="btn">Salvar matriz</button>
            </form>
          </section>
        ) : (
          <p className="text-sm text-slate-600">Só o Proprietário ou o Profissional EHS muda a matriz.</p>
        )}
      </div>
    </div>
  );
}
