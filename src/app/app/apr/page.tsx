import { VazioLista } from "@/components/EstadoVazio";
import { FileWarning } from "lucide-react";
import Link from "next/link";
import { NovaApr } from "@/components/apr/Formularios";
import { Erro } from "@/components/Erro";
import { salvarValidadeApr } from "./actions";
import { COR_STATUS_APR, numeroApr, STATUS_APR } from "@/lib/apr";
import { expirarAprs, validadeAprHoras } from "@/lib/aprFluxo";
import { consultarAprs, lerFiltros } from "@/lib/aprConsulta";
import { dataBR } from "@/lib/datas";
import { requireOrg, usuarioLogado } from "@/lib/org";
import { opcoesSetor } from "@/lib/setores";
import { createClient } from "@/lib/supabase/server";

type Props = { searchParams: Promise<Record<string, string | undefined>> };

const ABAS: [string, string][] = [
  ["minhas", "Minhas APRs"],
  ["pendencias", "Minhas pendências"],
  ["todas", "Outras pesquisas"],
];

export default async function AprsPage({ searchParams }: Props) {
  const sp = await searchParams;
  const erro = sp.erro;
  const f = lerFiltros(sp);
  const org = await requireOrg();
  const supabase = await createClient();
  const [user] = await Promise.all([usuarioLogado(), expirarAprs(supabase, org.id)]);
  const admin = ["proprietario", "admin_ehs"].includes(org.role);
  const [aprs, setores, horas] = await Promise.all([
    consultarAprs(supabase, org.id, user?.id ?? "", org.workerId, f),
    opcoesSetor(org.id),
    validadeAprHoras(supabase, org.id),
  ]);
  const chip = (ativo: boolean) =>
    `rounded-full border px-3 py-1 ${ativo ? "border-emerald-700 bg-emerald-50 text-emerald-800" : "border-slate-300"}`;
  const query = (extra: Record<string, string | undefined> = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ aba: f.aba, de: f.de, ate: f.ate, numero: f.numero, setor: f.setor, estado: f.estado, ...extra })) if (v) p.set(k, v);
    return p.toString();
  };

  return (
    <div>
      <h1 className="titulo">APR digital</h1>
      <p className="mt-1 text-sm text-slate-600">
        Análise Preliminar de Risco, montada por abas. Vale com a assinatura do Emissor e do Responsável pela
        atividade. Os trabalhadores também criam APR pelo Meu EHS. Depois de aprovada, vale por {horas} h a partir do início da vigência.
      </p>
      {admin && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-medium text-emerald-800">Validade da APR nesta empresa: {horas} h</summary>
          <form action={salvarValidadeApr} className="mt-2 flex flex-wrap items-end gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
            <input type="hidden" name="voltar" value="/app/apr" />
            <label>
              Horas a partir do início da vigência
              <input name="horas" type="number" min={1} max={720} required defaultValue={horas} className="input mt-1 w-32" />
            </label>
            <button className="btn">Salvar</button>
            <p className="w-full text-xs text-slate-500">
              Passado esse prazo, a APR aprovada ou em execução fica Expirada e precisa de nova versão. A mudança vale para as APRs
              finalizadas daqui em diante.
            </p>
          </form>
        </details>
      )}
      <Erro mensagem={erro} />

      <details id="novo" className="mt-4 scroll-mt-20">
        <summary className="cursor-pointer text-sm font-medium text-emerald-800">+ Nova APR</summary>
        <div className="mt-2">
          <NovaApr setores={setores} voltar="/app/apr" />
        </div>
      </details>

      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        {ABAS.map(([k, l]) => (
          <Link key={k} href={`/app/apr?${query({ aba: k })}`} className={chip(k === f.aba)}>{l}</Link>
        ))}
      </div>
      <form className="mt-3 grid gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-sm sm:grid-cols-3 lg:grid-cols-6">
        <input type="hidden" name="aba" value={f.aba} />
        <label>De<input name="de" type="date" defaultValue={f.de} className="input mt-1" /></label>
        <label>Até<input name="ate" type="date" defaultValue={f.ate} className="input mt-1" /></label>
        <label>Nº da APR<input name="numero" inputMode="numeric" defaultValue={f.numero} className="input mt-1" /></label>
        <label>
          Área
          <select name="setor" defaultValue={f.setor ?? ""} className="input mt-1">
            <option value="">Todas</option>
            {setores.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <label>
          Estado
          <select name="estado" defaultValue={f.estado ?? ""} className="input mt-1">
            <option value="">Todos</option>
            {Object.entries(STATUS_APR).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap items-end gap-2">
          <button className="btn">Consultar</button>
          <a href={`/app/apr/exportar?${query()}`} className="btn-ghost" download>Exportar</a>
        </div>
      </form>
      <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm text-sm">
        {aprs.map((a) => (
          <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3">
            <Link href={`/app/apr/${a.id}`} className="font-medium text-emerald-800 underline">
              {numeroApr(a.number)} · {a.title}
            </Link>
            <span className="text-xs text-slate-500">
              {dataBR(a.planned_on)}
              {a.sectors ? ` · ${a.sectors.name}` : ""}
              {a.revision ? ` · R${a.revision}` : ""} ·{" "}
              <span className={`rounded-full px-2 py-0.5 font-medium ${COR_STATUS_APR[a.status] ?? ""}`}>{STATUS_APR[a.status] ?? a.status}</span>
            </span>
          </li>
        ))}
        {!aprs.length && (
          <VazioLista
            icone={FileWarning}
            titulo="Nenhuma APR aqui"
            texto="A APR lista as etapas de uma tarefa, os perigos e as medidas de controle, e é assinada por quem vai executar."
            acao={{ texto: "Criar APR", href: "/app/apr#novo" }}
          />
        )}
      </ul>
    </div>
  );
}
