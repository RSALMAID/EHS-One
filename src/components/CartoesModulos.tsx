import { ArrowRight, Lock } from "lucide-react";
import Link from "next/link";
import { liberado } from "@/lib/modulos";
import { NAV } from "@/lib/nav";

/** O que cada módulo faz, em uma linha, para os cartões do Início. */
const DESCRICAO: Record<string, string> = {
  "/app/acoes": "Toda pendência com responsável, prazo e evidência",
  "/app/empresa": "Dados da empresa, CNPJ, grau de risco e unidades",
  "/app/setores": "Áreas de cada unidade, base do PGR e do mapa",
  "/app/cargos": "Funções, riscos, exames, EPIs e treinamentos exigidos",
  "/app/equipe": "Incluir, editar e desligar as pessoas da empresa",
  "/app/trabalhadores": "Cadastro, vínculo, líder, convite e carteirinha",
  "/app/contratadas": "Empresas terceiras, documentos e liberação",
  "/app/pgr": "Inventário de riscos e plano de ação do PGR",
  "/app/higiene": "GHE, medições, laudos e PPP",
  "/app/ergonomia": "AEP da NR-17, postos de trabalho e gatilhos de AET",
  "/app/ambiente": "Aspectos e impactos, resíduos e licenças",
  "/app/requisitos": "Legislação aplicável e atendimento",
  "/app/epi": "Estoque, CA e fichas de entrega",
  "/app/treinamentos": "Turmas, presença, certificados e vencimentos",
  "/app/autorizacoes": "NR-10, NR-33, NR-35 e outras autorizações",
  "/app/saude": "ASO, exames por cargo e prontuário",
  "/app/inspecoes": "Checklists com foto, assinatura e ação automática",
  "/app/apr": "Análise preliminar de risco com assinatura",
  "/app/pt": "Permissão de trabalho por tipo, com checklist da NR",
  "/app/eventos": "Acidentes, quase acidentes, desvios e investigação",
  "/app/dds": "Diálogos de segurança e lista de presença",
  "/app/comunicados": "Avisos que chegam no celular de cada trabalhador",
  "/app/documentos": "Procedimentos e programas com controle de versão",
  "/app/cipa": "Mandatos, eleição e reuniões da CIPA",
  "/app/sesmt": "Dimensionamento e equipe do SESMT",
  "/painel": "Indicadores, taxas, pirâmide de Bird e gráficos",
  "/app/hht": "Horas-homem trabalhadas para as taxas",
  "/app/iso": "Objetivos, auditorias e análise crítica",
  "/app/plano": "Plano contratado e módulos liberados",
};

/** Início da Gestão: um cartão por módulo, agrupados como no menu. */
export function CartoesModulos({ modulos, empresa }: { modulos: string[]; empresa: string }) {
  // O Plano de ação (grupo "Início" do menu) entra junto com a Gestão, para não ficar sozinho numa linha.
  const inicio = NAV.find((g) => g.title === "Início")?.items ?? [];
  const grupos = NAV.filter((g) => g.title !== "Início" && !g.oculto && !g.admin)
    .map((g) => ({ titulo: g.title, itens: [...(g.title === "Gestão" ? inicio : []), ...g.items].filter((i) => i.href && i.href !== "/app") }))
    .filter((g) => g.itens.length);

  return (
    <div>
      <h1 className="titulo">Início</h1>
      <p className="subtitulo">{empresa} · escolha um módulo. Os indicadores ficam no Painel e os cadastros em Administração.</p>

      <div className="mt-6 space-y-8">
        {grupos.map((g) => (
          <section key={g.titulo}>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-500">{g.titulo}</h2>
            <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
              {g.itens.map((item) => {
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
                      <ArrowRight
                        className="mt-1 size-4 shrink-0 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-emerald-600"
                        aria-hidden
                      />
                    )}
                  </Link>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
