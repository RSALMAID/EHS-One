import {
  BadgeCheck,
  ClipboardCheck,
  GraduationCap,
  HardHat,
  HeartPulse,
  ListChecks,
  ShieldAlert,
  Siren,
  Smartphone,
} from "lucide-react";
import Link from "next/link";
import { LogoSimbolo } from "@/components/Logo";
import { Moldura } from "@/components/site/Moldura";

const MODULOS = [
  { icone: ShieldAlert, titulo: "GRO/PGR", texto: "Inventário de riscos, matriz e plano de ação do PGR num lugar só." },
  { icone: ListChecks, titulo: "Plano de ação", texto: "Toda pendência com responsável, prazo e evidência, venha de onde vier." },
  { icone: HardHat, titulo: "EPI", texto: "Estoque, CA e ficha de entrega assinada no celular do trabalhador." },
  { icone: GraduationCap, titulo: "Treinamentos", texto: "Matriz por cargo, turmas, certificados e aviso de vencimento." },
  { icone: HeartPulse, titulo: "Saúde ocupacional", texto: "ASO e exames por cargo, com acesso restrito e registro LGPD." },
  { icone: ClipboardCheck, titulo: "Inspeções", texto: "Checklist com foto e assinatura; cada “Não” vira uma ação." },
  { icone: Siren, titulo: "Eventos e desvios", texto: "Relato em um minuto, investigação de causas e taxas TF e TG." },
  { icone: BadgeCheck, titulo: "APR e PT", texto: "Análise de risco e permissão de trabalho assinadas em campo." },
];

const PASSOS = [
  ["Escolha o plano", "Veja o que cada plano inclui e envie o pedido de contratação."],
  ["A gente implanta", "Cadastramos a sua empresa, unidades, setores e cargos e liberamos os módulos."],
  ["Sua equipe usa", "A gestão trabalha no computador e cada trabalhador no celular, com o Meu EHS."],
];

export default function Home() {
  return (
    <Moldura>
      <section className="bg-white">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-14 sm:py-20 lg:grid-cols-[1.3fr_1fr]">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wider text-emerald-700">Saúde, segurança e meio ambiente</p>
            <h1 className="mt-3 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
              Toda a gestão de SST da sua empresa num sistema só.
            </h1>
            <p className="mt-4 max-w-xl text-lg text-slate-600">
              PGR, EPI, treinamentos, saúde, inspeções, APR e PT, eventos e indicadores, com o trabalhador participando pelo
              celular, até sem internet.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/planos" className="btn px-6 py-3 text-base">Ver planos e preços</Link>
              <Link href="/contratar" className="btn-ghost px-6 py-3 text-base">Falar com a gente</Link>
            </div>
          </div>
          <div className="hidden justify-center lg:flex">
            <LogoSimbolo className="size-64 text-slate-700" />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-14">
        <h2 className="text-2xl font-bold tracking-tight text-slate-900">O que vem no sistema</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {MODULOS.map(({ icone: Icone, titulo, texto }) => (
            <div key={titulo} className="card">
              <span className="flex size-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100">
                <Icone className="size-5" aria-hidden />
              </span>
              <h3 className="mt-3 font-semibold text-slate-900">{titulo}</h3>
              <p className="mt-1 text-sm text-slate-600">{texto}</p>
            </div>
          ))}
        </div>
        <div className="mt-6 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          <Smartphone className="mt-0.5 size-5 shrink-0" aria-hidden />
          <p>
            <strong>Meu EHS no celular:</strong> o trabalhador relata desvios com foto, assina APR, PT e entrega de EPI, vê
            os próprios treinamentos e mostra a carteirinha com QR na portaria.
          </p>
        </div>
      </section>

      <section className="bg-white">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Como funciona a contratação</h2>
          <ol className="mt-6 grid gap-4 sm:grid-cols-3">
            {PASSOS.map(([titulo, texto], i) => (
              <li key={titulo} className="card">
                <span className="flex size-8 items-center justify-center rounded-full bg-emerald-700 text-sm font-bold text-white">
                  {i + 1}
                </span>
                <h3 className="mt-3 font-semibold text-slate-900">{titulo}</h3>
                <p className="mt-1 text-sm text-slate-600">{texto}</p>
              </li>
            ))}
          </ol>
          <Link href="/planos" className="btn mt-8 px-6 py-3 text-base">Escolher meu plano</Link>
        </div>
      </section>
    </Moldura>
  );
}
