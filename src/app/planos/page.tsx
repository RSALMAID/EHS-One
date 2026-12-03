import { Check, Minus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Moldura } from "@/components/site/Moldura";
import { catalogo } from "@/lib/planos";

export const metadata: Metadata = { title: "Planos e preços · EHS One" };
export const dynamic = "force-dynamic";

export default async function PlanosPage() {
  const { planos, modulos, inclui } = await catalogo();
  const lista = planos.filter((p) => p.listed);
  const destaque = "profissional";

  return (
    <Moldura>
      <section className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">Planos e preços</h1>
        <p className="mt-2 max-w-2xl text-slate-600">
          Escolha o plano e envie o pedido. A equipe EHS One entra em contato, confirma os detalhes e implanta o sistema
          para a sua empresa.
        </p>

        {!lista.length ? (
          <p className="mt-8 rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-500">
            Os planos estarão aqui em breve. <Link href="/contratar" className="text-emerald-700 underline">Fale com a gente</Link>.
          </p>
        ) : (
          <div className="mt-8 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {lista.map((p) => {
              const itens = modulos.filter((m) => inclui(p.code, m.code));
              const forte = p.code === destaque;
              return (
                <div
                  key={p.code}
                  className={`flex flex-col rounded-xl border bg-white p-5 shadow-sm ${forte ? "border-emerald-500 ring-2 ring-emerald-500/20" : "border-slate-200"}`}
                >
                  {forte && <span className="mb-2 self-start rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">Mais escolhido</span>}
                  <h2 className="text-lg font-semibold text-slate-900">{p.name}</h2>
                  <p className="mt-1 text-2xl font-bold text-slate-900">{p.price_label || "Sob consulta"}</p>
                  {p.description && <p className="mt-2 text-sm text-slate-600">{p.description}</p>}
                  <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-slate-500">{itens.length} módulos</p>
                  <ul className="mt-2 flex-1 space-y-1 text-sm">
                    {modulos.map((m) => {
                      const tem = inclui(p.code, m.code);
                      return (
                        <li key={m.code} className={`flex items-start gap-2 ${tem ? "text-slate-700" : "text-slate-400"}`}>
                          {tem ? (
                            <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-label="incluído" />
                          ) : (
                            <Minus className="mt-0.5 size-4 shrink-0" aria-label="não incluído" />
                          )}
                          {m.name}
                        </li>
                      );
                    })}
                  </ul>
                  <Link href={`/contratar?plano=${p.code}`} className={`mt-5 ${forte ? "btn" : "btn-ghost"}`}>
                    Contratar o {p.name}
                  </Link>
                </div>
              );
            })}
          </div>
        )}
        <p className="mt-6 text-sm text-slate-500">
          Dúvida sobre qual escolher? <Link href="/contratar" className="text-emerald-700 underline">Fale com a gente</Link>{" "}
          e indicamos o plano certo para o tamanho da sua empresa.
        </p>
      </section>
    </Moldura>
  );
}
