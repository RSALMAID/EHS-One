import type { Metadata } from "next";
import { Erro } from "@/components/Erro";
import { Moldura } from "@/components/site/Moldura";
import { catalogo } from "@/lib/planos";
import { pedirContratacao } from "./actions";

export const metadata: Metadata = { title: "Contratar · EHS One" };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ plano?: string; erro?: string }> };

export default async function ContratarPage({ searchParams }: Props) {
  const { plano, erro } = await searchParams;
  const { planos } = await catalogo();
  const lista = planos.filter((p) => p.listed);
  const escolhido = lista.find((p) => p.code === plano)?.code ?? "";

  return (
    <Moldura>
      <section className="mx-auto max-w-2xl px-4 py-12">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900">Contratar o EHS One</h1>
        <p className="mt-2 text-slate-600">
          Deixe seus dados e o plano de interesse. A equipe EHS One responde em até um dia útil para confirmar valores e
          combinar a implantação.
        </p>
        <Erro mensagem={erro} />

        <form action={pedirContratacao} className="mt-6 grid gap-4 rounded-xl border border-slate-200 bg-white p-5 text-sm shadow-sm sm:grid-cols-2">
          <label className="sm:col-span-2">
            Plano
            <select name="plano" defaultValue={escolhido} className="input mt-1">
              <option value="">Ainda não sei, quero ajuda para escolher</option>
              {lista.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                  {p.price_label ? ` · ${p.price_label}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className="sm:col-span-2">
            Empresa
            <input name="empresa" required minLength={2} maxLength={200} className="input mt-1" autoComplete="organization" />
          </label>
          <label>
            CNPJ (opcional)
            <input name="cnpj" maxLength={20} inputMode="numeric" className="input mt-1" />
          </label>
          <label>
            Número de funcionários
            <input name="funcionarios" type="number" min={1} className="input mt-1" />
          </label>
          <label>
            Seu nome
            <input name="nome" required minLength={2} maxLength={120} className="input mt-1" autoComplete="name" />
          </label>
          <label>
            E-mail
            <input name="email" type="email" required maxLength={200} className="input mt-1" autoComplete="email" />
          </label>
          <label className="sm:col-span-2">
            Telefone ou WhatsApp (opcional)
            <input name="telefone" maxLength={40} inputMode="tel" className="input mt-1" autoComplete="tel" />
          </label>
          <label className="sm:col-span-2">
            Mensagem (opcional)
            <textarea name="mensagem" rows={3} maxLength={2000} className="input mt-1" placeholder="Conte um pouco da sua operação ou tire uma dúvida" />
          </label>
          <label className="hidden" aria-hidden>
            Não preencha
            <input name="site" tabIndex={-1} autoComplete="off" />
          </label>
          <p className="text-xs text-slate-500 sm:col-span-2">
            Usamos estes dados só para responder ao seu pedido de contratação.
          </p>
          <div className="sm:col-span-2">
            <button className="btn w-full py-3 sm:w-auto sm:px-8">Enviar pedido</button>
          </div>
        </form>
      </section>
    </Moldura>
  );
}
