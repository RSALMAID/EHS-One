import Link from "next/link";
import { redirect } from "next/navigation";
import { sair } from "@/app/entrar/actions";
import { BotaoTema } from "@/components/Tema";
import { liberado, modulosLiberados } from "@/lib/modulos";
import { ehEquipe, requireOrg, vePainel } from "@/lib/org";

export default async function PainelLayout({ children }: { children: React.ReactNode }) {
  const org = await requireOrg();
  if (!vePainel(org.role)) redirect("/meu");
  const equipe = ehEquipe(org.role);
  const aberto = liberado(await modulosLiberados(org.id), "dashboard");
  if (!aberto && equipe) redirect("/app/plano?modulo=dashboard");
  return (
    <div className="min-h-screen bg-slate-50">
      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 print:hidden">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-xs font-bold text-white">EHS</span>
          <div>
            <p className="font-semibold leading-tight text-slate-900">Painel executivo</p>
            <p className="text-xs text-slate-500">{org.name}</p>
          </div>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <BotaoTema />
          {equipe ? (
            <Link href="/app" className="text-emerald-700 hover:underline">Gestão</Link>
          ) : (
            <form action={sair}>
              <button className="text-slate-600 hover:underline">Sair</button>
            </form>
          )}
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-4 sm:p-8">
        {aberto ? (
          children
        ) : (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            O Painel não está no plano atual da empresa. Fale com o responsável de segurança da empresa.
          </div>
        )}
      </main>
    </div>
  );
}
