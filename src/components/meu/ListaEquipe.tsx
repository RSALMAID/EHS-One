import Link from "next/link";
import { dataBR } from "@/lib/datas";
import { pendencias, ROTULO_ASO, ROTULO_ITEM, type MembroEquipe } from "@/lib/equipe";

/** Lista da equipe do líder, com quem tem pendência primeiro. */
export function ListaEquipe({ equipe }: { equipe: MembroEquipe[] }) {
  const emDia = equipe.filter((m) => pendencias(m) === 0).length;
  // Quem tem pendência aparece primeiro.
  const lista = [...equipe].sort((a, b) => pendencias(b) - pendencias(a) || a.full_name.localeCompare(b.full_name));

  return (
    <div>
      <h1 className="text-xl font-bold">Minha equipe</h1>
      {equipe.length ? (
        <p className="mt-1 text-sm text-slate-600">
          {emDia === equipe.length
            ? `Todas as ${equipe.length} pessoas em dia`
            : `${equipe.length - emDia} de ${equipe.length} pessoas com algo para resolver`}
        </p>
      ) : (
        <p className="mt-3 rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
          Ninguém está ligado a você como líder. A equipe de segurança define isso no cadastro de cada trabalhador.
        </p>
      )}

      <ul className="mt-4 space-y-3">
        {lista.map((m) => {
          const problemas = m.trainings.filter((t) => t.situacao !== "ok");
          const ok = pendencias(m) === 0;
          return (
            <li key={m.worker_id} className={`rounded-xl border bg-white p-4 shadow-sm ${ok ? "border-slate-200" : "border-amber-300"}`}>
              <p className="font-semibold">{m.full_name}</p>
              <p className="text-sm text-slate-600">
                {m.job_role ?? "Sem cargo"}
                {m.sector ? ` · ${m.sector}` : ""}
              </p>
              <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                <span className={`rounded px-1.5 py-0.5 ${ROTULO_ASO[m.aso].classe}`}>
                  {ROTULO_ASO[m.aso].texto}
                  {m.aso_due && (m.aso === "a_vencer" || m.aso === "vencido") ? ` (${dataBR(m.aso_due)})` : ""}
                </span>
                {m.trainings.length > 0 && !problemas.length && (
                  <span className={`rounded px-1.5 py-0.5 ${ROTULO_ITEM.ok.classe}`}>
                    Treinamentos em dia ({m.trainings.length})
                  </span>
                )}
                {m.ppe_unconfirmed > 0 && (
                  <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-800">
                    {m.ppe_unconfirmed} EPI sem confirmar
                  </span>
                )}
              </div>
              {problemas.length > 0 && (
                <ul className="mt-2 space-y-1 text-sm">
                  {problemas.map((t) => (
                    <li key={t.nome} className="flex flex-wrap items-center gap-2">
                      <span className={`rounded px-1.5 py-0.5 text-xs ${ROTULO_ITEM[t.situacao].classe}`}>
                        {ROTULO_ITEM[t.situacao].texto}
                      </span>
                      <span>
                        {t.nome}
                        {t.vence && t.situacao !== "falta" ? ` · ${dataBR(t.vence)}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-slate-500">Última entrega de EPI: {dataBR(m.ppe_last)}</p>
            </li>
          );
        })}
      </ul>

      <Link href="/meu" className="mt-6 inline-block text-sm text-emerald-700">Voltar ao início</Link>
    </div>
  );
}
