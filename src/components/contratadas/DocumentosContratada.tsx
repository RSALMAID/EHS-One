import { dataBR, hoje } from "@/lib/datas";
import { enviarDocumento, excluirDocumento } from "@/app/app/contratadas/actions";

type Doc = { id: string; title: string; valid_until: string | null; file_name: string | null; url?: string | null };

/** Documentos da contratada (PGR, PCMSO, seguro…), com validade. Um vencido bloqueia todos os funcionários. */
export function DocumentosContratada({ docs, contratada, voltar }: { docs: Doc[]; contratada: string; voltar: string }) {
  const h = hoje();
  return (
    <>
      <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm shadow-sm">
        {docs.map((d) => (
          <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
            <span>
              {d.url ? (
                <a href={d.url} target="_blank" rel="noreferrer" className="text-emerald-700 underline">{d.title}</a>
              ) : (
                d.title
              )}
              {d.valid_until && (
                <span className={`ml-2 text-xs ${d.valid_until < h ? "font-medium text-red-700" : "text-slate-500"}`}>
                  {d.valid_until < h ? "venceu em" : "válido até"} {dataBR(d.valid_until)}
                </span>
              )}
            </span>
            <form action={excluirDocumento}>
              <input type="hidden" name="id" value={d.id} />
              <input type="hidden" name="contratada" value={contratada} />
              <input type="hidden" name="voltar" value={voltar} />
              <button className="text-xs text-red-700 underline">Excluir</button>
            </form>
          </li>
        ))}
        {!docs.length && <li className="px-4 py-3 text-slate-500">Nenhum documento enviado.</li>}
      </ul>
      <form action={enviarDocumento} className="mt-3 grid gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-3">
        <input type="hidden" name="contratada" value={contratada} />
        <input type="hidden" name="voltar" value={voltar} />
        <label>
          Documento
          <input name="titulo" required className="input mt-1" placeholder="PGR, PCMSO, seguro de vida…" />
        </label>
        <label>
          Válido até
          <input name="validade" type="date" className="input mt-1" />
        </label>
        <label>
          Arquivo (PDF ou foto)
          <input name="arquivo" type="file" accept="application/pdf,image/*" className="mt-1 block text-xs" />
        </label>
        <div className="sm:col-span-3">
          <button className="btn">Enviar documento</button>
        </div>
      </form>
    </>
  );
}
