import { BookOpen } from "lucide-react";

type Item = { code: string; titulo: string; detalhe: string; grupo: string; jaTem: boolean };

/** Lista de modelos da Biblioteca EHS One com caixas para adicionar vários de uma vez. */
export function AdicionarDaBiblioteca({
  acao,
  itens,
  rotulo,
}: {
  acao: (formData: FormData) => Promise<void>;
  itens: Item[];
  rotulo: string;
}) {
  if (!itens.length) return null;
  const grupos = [...new Set(itens.map((i) => i.grupo))];
  const faltam = itens.filter((i) => !i.jaTem).length;
  return (
    <details className="mt-4 rounded-xl border border-slate-200 bg-white shadow-sm">
      <summary className="flex cursor-pointer items-center gap-2 px-4 py-3 text-sm font-medium text-emerald-800">
        <BookOpen className="size-4" aria-hidden />
        {rotulo} ({faltam} disponíveis)
      </summary>
      <form action={acao} className="border-t border-slate-100 p-4 text-sm">
        <p className="text-xs text-slate-500">
          Marque os que a empresa usa. Eles entram no seu cadastro e você pode editar à vontade; os que já existem com o mesmo
          nome ficam de fora.
        </p>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {grupos.map((g) => (
            <fieldset key={g}>
              <legend className="text-xs font-semibold uppercase tracking-wide text-slate-500">{g}</legend>
              <ul className="mt-1 space-y-1">
                {itens
                  .filter((i) => i.grupo === g)
                  .map((i) => (
                    <li key={i.code}>
                      <label className={`flex gap-2 ${i.jaTem ? "text-slate-400" : ""}`}>
                        <input type="checkbox" name="modelo" value={i.code} disabled={i.jaTem} className="mt-1" />
                        <span>
                          {i.titulo}
                          <span className="block text-xs text-slate-500">{i.jaTem ? "já cadastrado" : i.detalhe}</span>
                        </span>
                      </label>
                    </li>
                  ))}
              </ul>
            </fieldset>
          ))}
        </div>
        <button className="btn mt-4">Adicionar os marcados</button>
      </form>
    </details>
  );
}
