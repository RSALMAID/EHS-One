import Link from "next/link";
import { Logo } from "@/components/Logo";

/** Cabeçalho e rodapé do site comercial (páginas abertas, sem login). */
export function Moldura({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <Link href="/" aria-label="EHS One, início">
            <Logo />
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            <Link href="/planos" className="text-slate-700 hover:text-emerald-700">Planos</Link>
            <Link href="/entrar" className="text-slate-700 hover:text-emerald-700">Entrar</Link>
            <Link href="/contratar" className="btn">Contratar</Link>
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-6 text-sm text-slate-500">
          <span>EHS One · Segurança inteligente. Gestão total.</span>
          <span className="flex gap-4">
            <Link href="/planos" className="hover:text-emerald-700">Planos e preços</Link>
            <Link href="/contratar" className="hover:text-emerald-700">Fale com a gente</Link>
          </span>
        </div>
      </footer>
    </div>
  );
}
