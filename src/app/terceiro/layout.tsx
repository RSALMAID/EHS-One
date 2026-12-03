import { redirect } from "next/navigation";
import { sair } from "@/app/entrar/actions";
import { inicioDoPerfil, requireOrg } from "@/lib/org";

export default async function TerceiroLayout({ children }: { children: React.ReactNode }) {
  const org = await requireOrg();
  if (org.role !== "contratada") redirect(inicioDoPerfil(org.role));
  return (
    <div className="mx-auto min-h-screen max-w-3xl pb-16">
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-700 text-xs font-bold text-white">EHS</span>
          <div>
            <p className="text-base font-semibold leading-tight text-slate-900">Portal do terceiro</p>
            <p className="max-w-64 truncate text-xs text-slate-500">{org.name}</p>
          </div>
        </div>
        <div className="text-sm">
          <form action={sair}>
            <button className="text-slate-600">Sair</button>
          </form>
        </div>
      </header>
      <main className="px-4 py-5">{children}</main>
    </div>
  );
}
