import Link from "next/link";
import { redirect } from "next/navigation";
import { AbasMeu } from "@/components/AbasMeu";
import { BotaoSair } from "@/components/meu/BotaoSair";
import { MeuOffline } from "@/components/meu/MeuOffline";
import { liberado, modulosLiberados } from "@/lib/modulos";
import { ehEquipe, empresaBloqueada, exigeMfa, requireOrg } from "@/lib/org";
import { mfaOk, telaMfa } from "@/lib/mfa";
import { LogoSimbolo } from "@/components/Logo";

const ABAS = [
  { href: "/meu", label: "Início", icone: "inicio" },
  { href: "/meu/relatar", label: "Relatar", icone: "relatar", module: "eventos" },
  { href: "/meu/apr", label: "APR/PT", icone: "tarefa", module: "apr_pt" },
  { href: "/meu/acoes", label: "Ações", icone: "acoes", module: "acoes" },
  { href: "/meu/epis", label: "EPIs", icone: "epi", module: "epi" },
];

export default async function MeuLayout({ children }: { children: React.ReactNode }) {
  const org = await requireOrg();
  if (org.role === "executivo") redirect("/painel");
  if (exigeMfa(org.role) && !(await mfaOk())) redirect(telaMfa("/meu"));
  const equipe = ehEquipe(org.role);
  const modulos = await modulosLiberados(org.id);
  const abas = ABAS.filter((a) => liberado(modulos, a.module)).map(({ href, label, icone }) => ({ href, label, icone }));

  return (
    <div className="mx-auto min-h-screen max-w-lg pb-24 md:max-w-4xl xl:max-w-6xl print:max-w-none print:pb-0">
      <header className="sticky top-0 z-20 print:hidden flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-2">
          <LogoSimbolo className="text-slate-700" />
          <div>
            <p className="text-base font-semibold leading-tight text-slate-900">Meu EHS</p>
            <p className="max-w-48 truncate text-xs text-slate-500">{org.name}</p>
          </div>
        </div>
        <div className="flex items-center gap-4 text-sm">
          {equipe && <Link href="/app" className="text-emerald-700">Gestão</Link>}
          <BotaoSair />
        </div>
      </header>
      <main className="px-4 py-5">
        <MeuOffline />
        {empresaBloqueada(org) ? (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            O acesso da empresa está bloqueado no momento. Assim que for liberado, o Meu EHS volta a funcionar e
            tudo o que você registrou continua aqui.
            {equipe && (
              <>
                {" "}
                <Link href="/app/plano" className="font-medium underline">Escolher plano</Link>
              </>
            )}
          </div>
        ) : org.workerId ? (
          children
        ) : (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            Seu login ainda não está ligado a uma ficha de trabalhador.{" "}
            {equipe
              ? "Em Gestão › Trabalhadores, cadastre seu e-mail na sua ficha e clique em “Convidar para o Meu EHS”; depois saia e entre de novo."
              : "Peça ao responsável de segurança da empresa para conferir o seu e-mail no cadastro."}
          </div>
        )}
      </main>
      <AbasMeu abas={abas} />
    </div>
  );
}
