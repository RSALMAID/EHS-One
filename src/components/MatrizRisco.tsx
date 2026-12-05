import { faixaDe, type Matriz, matrizPadrao, textoFaixas } from "@/lib/matriz";

/** Quadro da matriz (severidade × probabilidade), com a célula escolhida marcada. Sem matriz: 5x5 padrão. */
export function MatrizRisco({
  severidade,
  probabilidade,
  matriz,
}: {
  severidade?: number | null;
  probabilidade?: number | null;
  matriz?: Matriz;
}) {
  const m = matriz ?? matrizPadrao(5);
  const passos = Array.from({ length: m.size }, (_, i) => i + 1);
  return (
    <div className="overflow-x-auto">
      <table className="border-collapse text-center text-[11px]">
        <tbody>
          {[...passos].reverse().map((s) => (
            <tr key={s}>
              <th className="pr-2 text-right font-normal text-slate-600">{s} · {m.severity_labels[s - 1]}</th>
              {passos.map((p) => {
                const n = s * p;
                const c = faixaDe(m, n);
                const marcado = s === severidade && p === probabilidade;
                return (
                  <td key={p} className={`h-8 w-10 border border-white ${c.cor} ${marcado ? "ring-2 ring-slate-900" : ""}`}>
                    {n}
                  </td>
                );
              })}
            </tr>
          ))}
          <tr>
            <td />
            {passos.map((p) => (
              <td key={p} className="w-10 pt-1 align-top text-slate-600">{m.probability_labels[p - 1]}</td>
            ))}
          </tr>
        </tbody>
      </table>
      <p className="mt-2 text-xs text-slate-600">
        Severidade (linhas) × probabilidade (colunas). {textoFaixas(m)}.
      </p>
    </div>
  );
}

/** Selo do nível do risco na matriz da empresa: "Alto (6)". */
export function NivelFaixa({ matriz, nivel }: { matriz: Matriz; nivel: number | null | undefined }) {
  const c = faixaDe(matriz, nivel);
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${c.cor}`}>{c.nome} ({nivel ?? "—"})</span>;
}
