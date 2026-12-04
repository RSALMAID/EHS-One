import { ArrowRight, Lock } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { liberado, modulosLiberados } from "@/lib/modulos";
import { ehAdministrador, NAV } from "@/lib/nav";
import { requireOrg } from "@/lib/org";

const DESCRICAO: Record<string, string> = {
  "/app/empresa": "Dados da empresa, CNPJ, grau de risco, unidades e equipe com acesso",
  "/app/setores": "Áreas de cada unidade, base do PGR e dos relatórios",
  "/app/cargos": "Funções, riscos, exames, EPIs e treinamentos exigidos",
  "/app/trabalhadores": "Cadastro, vínculo, líder, convite ao Meu EHS e carteirinha",
  "/app/contratadas": "Empresas terceiras, documentos, funcionários e liberação",
  "/app/permissoes": "Quem aprova e finaliza APR, trata recusas, gere frentes e valida modelos",
};

/** Tela à parte dos cadastros da empresa, só para quem tem perfil administrador. */
export default async function CadastrosPage() {
  const org = await requireOrg();
  if (!ehAdministrador(org.role)) redirect("/app");
  const modulos = await modulosLiberados(org.id);
  const itens = NAV.find((g) => g.title === "Cadastros")?.items.filter((i) => i.href) ?? [];

  return (
    <div>
      <h1 className="titulo">Cadastros</h1>
      <p className="subtitulo">
        Dados de base da {org.name}: empresa, setores, cargos, trabalhadores, terceiros e permissões. Só quem tem perfil
        administrador vê esta tela.
      </p>
      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {itens.map((item) => {
          const Icone = item.icon;
          const aberto = liberado(modulos, item.module);
          return (
            <Link
              key={item.href}
              href={aberto ? item.href! : `/app/plano?modulo=${item.module}`}
              className={`group flex items-start gap-3 rounded-xl border bg-white p-4 shadow-sm transition ${
                aberto
                  ? "border-slate-200 hover:-translate-y-0.5 hover:border-emerald-500 hover:shadow-md"
                  : "border-dashed border-slate-200 opacity-70 hover:opacity-100"
              }`}
            >
              <span
                className={`flex size-11 shrink-0 items-center justify-center rounded-lg ${
                  aberto ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100" : "bg-slate-100 text-slate-400"
                }`}
              >
                <Icone className="size-5" aria-hidden />
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 font-semibold text-slate-900">
                  {item.label}
                  {!aberto && <Lock className="size-3.5 text-slate-400" aria-label="não incluído no plano" />}
                </span>
                <span className="mt-0.5 block text-sm leading-snug text-slate-600">
                  {aberto ? DESCRICAO[item.href!] : "Não incluído no seu plano. Toque para ver."}
                </span>
              </span>
              {aberto && (
                <ArrowRight className="mt-1 size-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-emerald-600" aria-hidden />
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
