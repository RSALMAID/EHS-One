import { VazioLista } from "@/components/EstadoVazio";
import { Siren } from "lucide-react";
import Link from "next/link";
import { Erro } from "@/components/Erro";
import { FormRelato } from "@/components/FormRelato";
import { NivelFaixa } from "@/components/MatrizRisco";
import { consultarEventos, lerFiltrosEvento } from "@/lib/eventoConsulta";
import { COR_STATUS_EVENTO, numeroEvento, STATUS_EVENTO, TIPOS_EVENTO } from "@/lib/eventos";
import { lerMatriz, matrizPadrao } from "@/lib/matriz";
import { requireOrg } from "@/lib/org";
import { opcoesSetor } from "@/lib/setores";
import { createClient } from "@/lib/supabase/server";

type Props = { searchParams: Promise<Record<string, string | undefined>> };

export default async function EventosPage({ searchParams }: Props) {
  const sp = await searchParams;
  const f = lerFiltrosEvento(sp);
  const org = await requireOrg();
  const supabase = await createClient();
  const [eventos, setores, matriz] = await Promise.all([consultarEventos(supabase, org.id, f), opcoesSetor(org.id), lerMatriz(supabase, org.id)]);
  const chip = (ativo: boolean) =>
    `rounded-full border px-3 py-1 ${ativo ? "border-emerald-700 bg-emerald-50 text-emerald-800" : "border-slate-300"}`;
  const query = (extra: Record<string, string | undefined> = {}) => {
    const p = new URLSearchParams();
    const base = { estado: f.estado, grupo: f.grupo, tipo: f.tipo, de: f.de, ate: f.ate, numero: f.numero, setor: f.setor, ...extra };
    for (const [k, v] of Object.entries(base)) if (v) p.set(k, v);
    return p.toString();
  };

  return (
    <div>
      <h1 className="titulo">Eventos e desvios</h1>
      <p className="mt-1 text-sm text-slate-600">
        Acidentes, incidentes, quase acidentes, eventos ambientais e desvios. Os trabalhadores relatam pelo Meu EHS; aqui
        a equipe classifica na matriz da empresa, investiga e abre as ações. Acidente e incidente só são concluídos com a
        investigação concluída e todas as ações concluídas.
      </p>
      <Erro mensagem={sp.erro} />

      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        {[["todos", "Todos"], ["evento", "Eventos"], ["desvio", "Desvios"]].map(([g, l]) => (
          <Link key={g} href={`/app/eventos?${query({ grupo: g })}`} className={chip(g === f.grupo)}>{l}</Link>
        ))}
        <span className="mx-1 text-slate-300">|</span>
        {[["abertos", "Em aberto"], ["atrasados", "Investigação atrasada"], ["todos", "Todos"]].map(([s, l]) => (
          <Link key={s} href={`/app/eventos?${query({ estado: s })}`} className={chip(s === f.estado)}>{l}</Link>
        ))}
      </div>
      <form className="mt-3 grid gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-sm sm:grid-cols-3 lg:grid-cols-7">
        <input type="hidden" name="grupo" value={f.grupo} />
        <label>
          Situação
          <select name="estado" defaultValue={f.estado} className="input mt-1">
            <option value="abertos">Em aberto</option>
            <option value="atrasados">Investigação atrasada</option>
            <option value="todos">Todas</option>
            {Object.entries(STATUS_EVENTO).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label>
          Tipo
          <select name="tipo" defaultValue={f.tipo ?? ""} className="input mt-1">
            <option value="">Todos</option>
            {Object.entries(TIPOS_EVENTO).map(([k, t]) => <option key={k} value={k}>{t.nome}</option>)}
          </select>
        </label>
        <label>De<input name="de" type="date" defaultValue={f.de} className="input mt-1" /></label>
        <label>Até<input name="ate" type="date" defaultValue={f.ate} className="input mt-1" /></label>
        <label>Nº<input name="numero" inputMode="numeric" defaultValue={f.numero} className="input mt-1" /></label>
        <label>
          Área
          <select name="setor" defaultValue={f.setor ?? ""} className="input mt-1">
            <option value="">Todas</option>
            {setores.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap items-end gap-2">
          <button className="btn">Consultar</button>
          <a href={`/app/eventos/exportar?${query()}`} className="btn-ghost" download>Exportar</a>
        </div>
      </form>

      <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm text-sm">
        {eventos.map((e) => (
          <li key={e.id} className="px-4 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Link href={`/app/eventos/${e.id}`} className="font-medium text-emerald-800 underline">
                {numeroEvento(e.number)} · {TIPOS_EVENTO[e.kind]?.nome ?? e.kind}
              </Link>
              <span className="text-xs text-slate-500">
                {new Date(e.occurred_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} ·{" "}
                <span className={`rounded-full px-2 py-0.5 font-medium ${COR_STATUS_EVENTO[e.status] ?? ""}`}>{STATUS_EVENTO[e.status]}</span>
              </span>
            </div>
            <p className="text-slate-600">
              {e.sectors ? `${e.sectors.name} · ` : ""}
              {e.description.slice(0, 140)}
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-xs">
              {e.potential_level ? (
                <NivelFaixa matriz={e.matrix_size && e.matrix_size !== matriz.size ? matrizPadrao(e.matrix_size) : matriz} nivel={e.potential_level} />
              ) : null}
              {e.investigation_due && ["relatado", "em_analise", "em_investigacao"].includes(e.status) && (
                <span className={e.atrasado ? "font-semibold text-red-700" : "text-slate-500"}>
                  {e.atrasado ? "Investigação atrasada: " : "Investigar até "}
                  {e.investigation_due.split("-").reverse().join("/")}
                </span>
              )}
            </p>
          </li>
        ))}
        {!eventos.length && (
          <VazioLista
            icone={Siren}
            titulo="Nenhum registro neste filtro"
            texto="Registre acidentes, quase acidentes e desvios. Quanto mais relatos de quase acidentes, menos acidentes."
            acao={{ texto: "Registrar evento", href: "/app/eventos#novo" }}
          />
        )}
      </ul>

      <h2 id="novo" className="mt-8 scroll-mt-20 text-lg font-semibold">Registrar</h2>
      <div className="mt-2">
        <FormRelato
          tipos={Object.entries(TIPOS_EVENTO).map(([k, t]) => [k, t.nome])}
          setores={setores}
          voltar="/app/eventos"
        />
      </div>
    </div>
  );
}
