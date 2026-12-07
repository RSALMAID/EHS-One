import { cookies, headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { sair } from "@/app/entrar/actions";
import { Sidebar } from "@/components/Sidebar";
import { BotaoTema } from "@/components/Tema";
import { type Aviso, Topbar } from "@/components/Topbar";
import { hoje } from "@/lib/datas";
import { liberado, modulosLiberados } from "@/lib/modulos";
import { ehAdministrador } from "@/lib/nav";
import { ehEquipe, empresaBloqueada, exigeMfa, inicioDoPerfil, requireOrg, situacao } from "@/lib/org";
import { FaixaSituacao } from "@/components/FaixaSituacao";
import { mfaOk, telaMfa } from "@/lib/mfa";
import { createClient } from "@/lib/supabase/server";

/** Contagens do sino de avisos. Uma falha (tabela ausente) só zera o aviso. */
async function avisos(orgId: string, modulos: string[]): Promise<Aviso[]> {
  const supabase = await createClient();
  const h = hoje();
  const conta = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;
  const base = (t: string) => supabase.from(t).select("id", { count: "exact", head: true }).eq("organization_id", orgId);
  const [atrasadas, aprs, pts] = await Promise.all([
    liberado(modulos, "acoes")
      ? conta(base("actions").not("status", "in", "(concluida,cancelada)").lt("due_date", h))
      : 0,
    liberado(modulos, "apr_pt") ? conta(base("aprs").eq("status", "aguardando_aprovacao")) : 0,
    liberado(modulos, "apr_pt") ? conta(base("work_permits").eq("status", "solicitada")) : 0,
  ]);
  return [
    { texto: "ações atrasadas", href: "/app/acoes/todas", n: atrasadas, grave: true },
    { texto: "APRs aguardando aprovação", href: "/app/apr", n: aprs },
    { texto: "PTs aguardando liberação", href: "/app/pt", n: pts },
  ];
}

const MOTIVO: Record<string, string> = {
  vencido: "O período de teste terminou.",
  suspenso: "Empresa suspensa: o sistema fica bloqueado até a reativação; os dados estão guardados.",
  cancelado: "Empresa cancelada: o sistema fica bloqueado; os dados estão guardados.",
};

function Bloqueada({ motivo }: { motivo: string }) {
  return (
    <div className="mx-auto max-w-xl rounded-xl border border-amber-300 bg-amber-50 p-6 text-sm text-amber-900">
      <h1 className="text-lg font-bold">Acesso bloqueado</h1>
      <p className="mt-2">{MOTIVO[motivo] ?? "O acesso da empresa está bloqueado."}</p>
      {/* <a> e não <Link>: a navegação precisa recarregar o layout, que guarda o bloqueio. */}
      <a href="/app/plano" className="btn mt-4 inline-flex">Ver plano e módulos</a>
    </div>
  );
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const org = await requireOrg();
  if (!ehEquipe(org.role)) redirect(inicioDoPerfil(org.role));
  const vencido = empresaBloqueada(org);
  // Empresa bloqueada: mostra um aviso no lugar da página pedida. Um redirect aqui
  // deixava a tela em branco quando vinha do login (o Next achava que o layout já estava montado).
  const trocarPorPlano = vencido && (await headers()).get("x-caminho") !== "/app/plano";
  const supabase = await createClient();
  const [modulos, { data: adminPlataforma }, jar] = await Promise.all([
    modulosLiberados(org.id),
    supabase.rpc("is_platform_admin"),
    cookies(),
  ]);
  // Administrador da empresa ou da plataforma só entra com a verificação em duas etapas.
  if ((exigeMfa(org.role) || adminPlataforma === true) && !(await mfaOk())) redirect(telaMfa("/app"));
  const ativos = vencido ? [] : modulos;
  const lista = vencido ? [] : await avisos(org.id, modulos);
  const painel = liberado(ativos, "dashboard");
  const administrador = ehAdministrador(org.role);

  return (
    <div className="min-h-screen md:flex">
      <Sidebar modulos={ativos} admin={administrador || org.role === "auditor"} empresa={org.name} recolhidoInicial={jar.get("menu")?.value === "recolhido"} />
      <div className="min-w-0 flex-1">
        <FaixaSituacao org={org} />
        <Topbar modulos={ativos} administrador={administrador} avisos={lista} painel={painel} meu={!!org.workerId} admin={adminPlataforma === true} />
        <main className="mx-auto w-full max-w-[1800px] px-4 py-6 sm:px-6 sm:py-8 xl:px-10">{trocarPorPlano ? <Bloqueada motivo={situacao(org)} /> : children}</main>
        <footer className="flex items-center justify-center gap-5 border-t border-slate-200 py-4 text-sm md:hidden print:hidden">
          {painel && <Link href="/painel" className="text-emerald-700">Painel</Link>}
          {org.workerId && <Link href="/meu" className="text-emerald-700">Meu EHS</Link>}
          <BotaoTema className="rounded-md p-2 text-slate-600" />
          <form action={sair}>
            <button className="text-slate-500">Sair</button>
          </form>
        </footer>
      </div>
    </div>
  );
}
