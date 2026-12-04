import { Construction } from "lucide-react";
import Link from "next/link";
import { AvisoBanco } from "@/components/AvisoBanco";
import { VazioLista } from "@/components/EstadoVazio";
import { Erro } from "@/components/Erro";
import { ABERTAS, dataHoraBR, numeroFrente, STATUS_FRENTE } from "@/lib/frentes";
import { opcoesFrente } from "@/lib/frentesDados";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { criarFrente } from "./actions";
import { CamposFrente } from "./CamposFrente";

type Props = { searchParams: Promise<{ erro?: string; ver?: string }> };

type Linha = {
  id: string;
  number: number;
  title: string;
  order_ref: string | null;
  location: string | null;
  equipment_tag: string | null;
  status: string;
  planned_start: string | null;
  planned_end: string | null;
  contractors: { name: string } | null;
  sectors: { name: string } | null;
};

const FILTROS = [
  { chave: "abertas", rotulo: "Abertas" },
  { chave: "fechadas", rotulo: "Encerradas e canceladas" },
  { chave: "todas", rotulo: "Todas" },
];

export default async function FrentesPage({ searchParams }: Props) {
  const { erro, ver = "abertas" } = await searchParams;
  const org = await requireOrg();
  const supabase = await createClient();
  let consulta = supabase
    .from("work_fronts")
    .select(
      "id, number, title, order_ref, location, equipment_tag, status, planned_start, planned_end, contractors(name), sectors(name)",
    )
    .eq("organization_id", org.id)
    .order("planned_start", { ascending: true, nullsFirst: false })
    .order("number", { ascending: false })
    .limit(200);
  if (ver === "abertas") consulta = consulta.in("status", ABERTAS);
  if (ver === "fechadas") consulta = consulta.in("status", ["encerrada", "cancelada"]);
  const [{ data, error }, opcoes] = await Promise.all([consulta, opcoesFrente(org.id)]);
  const lista = (data ?? []) as unknown as Linha[];

  return (
    <div>
      <h1 className="titulo">Frentes de serviço</h1>
      <p className="subtitulo">
        Cada frente reúne a atividade planejada, a equipe e os registros ligados a ela (APR, PT, inspeções, eventos e
        ações). O dossiê mostra o que falta e por quê, sem copiar os registros.
      </p>
      <Erro mensagem={erro} />
      <AvisoBanco erros={[error]} script="0035_frentes_modelos.sql" />

      <nav className="mt-4 flex flex-wrap gap-2 text-sm" aria-label="Filtro">
        {FILTROS.map((f) => (
          <Link
            key={f.chave}
            href={`/app/frentes?ver=${f.chave}`}
            className={`rounded-full border px-3 py-1 ${
              ver === f.chave ? "border-emerald-700 bg-emerald-50 text-emerald-800" : "border-slate-300 text-slate-600"
            }`}
          >
            {f.rotulo}
          </Link>
        ))}
      </nav>

      <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm shadow-sm">
        {lista.map((f) => {
          const st = STATUS_FRENTE[f.status] ?? { rotulo: f.status, cor: "bg-slate-100 text-slate-700" };
          return (
            <li key={f.id}>
              <Link href={`/app/frentes/${f.id}`} className="block px-4 py-3 hover:bg-slate-50">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-slate-500">{numeroFrente(f.number)}</span>
                  <span className="font-medium text-slate-900">{f.title}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${st.cor}`}>{st.rotulo}</span>
                </div>
                <p className="mt-1 text-slate-500">
                  {[
                    f.order_ref,
                    f.sectors?.name,
                    f.location,
                    f.equipment_tag,
                    f.contractors?.name ?? "Própria empresa",
                    f.planned_start ? `${dataHoraBR(f.planned_start)} a ${dataHoraBR(f.planned_end)}` : "sem janela prevista",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </Link>
            </li>
          );
        })}
        {!lista.length && !error && (
          <VazioLista
            icone={Construction}
            titulo={ver === "abertas" ? "Nenhuma frente aberta" : "Nenhuma frente aqui"}
            texto="Cadastre a atividade planejada: onde, com qual equipe, executada por quem e em qual janela."
          />
        )}
      </ul>

      <details id="nova" className="mt-6" open={!lista.length && ver === "abertas"}>
        <summary className="cursor-pointer text-sm font-medium text-emerald-800">+ Nova frente de serviço</summary>
        <form
          action={criarFrente}
          className="mt-2 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-2"
        >
          <CamposFrente {...opcoes} />
          <div className="sm:col-span-2">
            <button className="btn">Criar frente</button>
          </div>
        </form>
      </details>
    </div>
  );
}
