import { cookies, headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import { sair } from "@/app/entrar/actions";
import { Sidebar } from "@/components/Sidebar";
import { BotaoTema } from "@/components/Tema";
import { type Aviso, Topbar } from "@/components/Topbar";
import { hoje, somarDias } from "@/lib/datas";
import { liberado, modulosLiberados } from "@/lib/modulos";
import { ehAdministrador } from "@/lib/nav";
import { ehEquipe, inicioDoPerfil, requireOrg, testeVencido, trialDaysLeft } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

/** Contagens do sino de avisos. Uma falha (tabela ausente) só zera o aviso. */
async function avisos(orgId: string, modulos: string[]): Promise<Aviso[]> {
  const supabase = await createClient();
  const h = hoje();
  const conta = async (q: PromiseLike<{ count: number | null }>) => (await q).count ?? 0;
  const base = (t: string) => supabase.from(t).select("id", { count: "exact", head: true }).eq("organization_id", orgId);
  const ambiente = liberado(modulos, "meio_ambiente");
  const [atrasadas, docs, aprs, pts, legais, licencas, condicionantes] = await Promise.all([
    liberado(modulos, "acoes")
      ? conta(base("actions").not("status", "in", "(concluida,cancelada)").lt("due_date", h))
      : 0,
    liberado(modulos, "documentos")
      ? conta(base("documents").gte("valid_until", h).lte("valid_until", somarDias(h, 30)))
      : 0,
    liberado(modulos, "apr_pt") ? conta(base("aprs").eq("status", "aguardando_aprovacao")) : 0,
    liberado(modulos, "apr_pt") ? conta(base("work_permits").eq("status", "solicitada")) : 0,
    liberado(modulos, "requisitos_legais")
      ? conta(base("legal_requirements").eq("applicable", true).in("status", ["nao_atende", "atende_parcial"]))
      : 0,
    ambiente
      ? supabase
          .from("env_licenses")
          .select("valid_until, renewal_days")
          .eq("organization_id", orgId)
          .is("renewal_requested_on", null)
          .not("valid_until", "is", null)
          .then(({ data }) => (data ?? []).filter((l) => somarDias(l.valid_until, -l.renewal_days) <= h).length)
      : 0,
    ambiente ? conta(base("license_conditions").eq("done", false).lt("next_due_on", h)) : 0,
  ]);
  return [
    { texto: "ações atrasadas", href: "/app/acoes/todas", n: atrasadas, grave: true },
    { texto: "documentos vencem em 30 dias", href: "/app/documentos", n: docs },
    { texto: "APRs aguardando aprovação", href: "/app/apr", n: aprs },
    { texto: "PTs aguardando liberação", href: "/app/pt", n: pts },
    { texto: "requisitos legais com pendência", href: "/app/requisitos?situacao=nao_atende", n: legais, grave: true },
    { texto: "licenças vencidas ou na hora de pedir renovação", href: "/app/ambiente/licencas", n: licencas, grave: true },
    { texto: "condicionantes atrasadas", href: "/app/ambiente/licencas", n: condicionantes, grave: true },
  ];
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const org = await requireOrg();
  if (!ehEquipe(org.role)) redirect(inicioDoPerfil(org.role));
  const vencido = testeVencido(org);
  if (vencido && (await headers()).get("x-caminho") !== "/app/plano") redirect("/app/plano");
  const supabase = await createClient();
  const [modulos, { data: adminPlataforma }, jar] = await Promise.all([
    modulosLiberados(org.id),
    supabase.rpc("is_platform_admin"),
    cookies(),
  ]);
  const ativos = vencido ? [] : modulos;
  const lista = vencido ? [] : await avisos(org.id, modulos);
  const dias = trialDaysLeft(org.trialEndsAt);
  const painel = liberado(ativos, "dashboard");
  const administrador = ehAdministrador(org.role);

  return (
    <div className="min-h-screen md:flex">
      <Sidebar modulos={ativos} admin={administrador} empresa={org.name} recolhidoInicial={jar.get("menu")?.value === "recolhido"} />
      <div className="min-w-0 flex-1">
        {org.plan === "teste" && (
          <div className={`px-4 py-2 text-center text-sm text-white print:hidden ${dias ? "bg-emerald-700" : "bg-amber-600"}`}>
            {dias
              ? `Seu período de teste termina em ${dias} ${dias === 1 ? "dia" : "dias"}. `
              : "Seu teste grátis terminou. Escolha um plano para voltar a usar o sistema; seus dados estão guardados. "}
            <Link href="/app/plano" className="font-medium underline">Escolher plano</Link>
          </div>
        )}
        <Topbar modulos={ativos} administrador={administrador} avisos={lista} painel={painel} meu={!!org.workerId} admin={adminPlataforma === true} />
        <main className="mx-auto w-full max-w-[1800px] px-4 py-6 sm:px-6 sm:py-8 xl:px-10">{children}</main>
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
