import { VazioLista } from "@/components/EstadoVazio";
import { FileKey } from "lucide-react";
import Link from "next/link";
import { NovaPt } from "@/components/apr/Formularios";
import { Erro } from "@/components/Erro";
import { COR_STATUS_PT, dataHora, numeroApr, numeroPt, STATUS_PT, TIPOS_PT } from "@/lib/apr";
import { aprsValidas } from "@/lib/aprFluxo";
import { requireOrg } from "@/lib/org";
import { consultarPts, lerFiltrosPt } from "@/lib/ptConsulta";
import { expirarPts } from "@/lib/ptFluxo";
import { opcoesSetor } from "@/lib/setores";
import { createClient } from "@/lib/supabase/server";

type Props = { searchParams: Promise<Record<string, string | undefined>> };

export default async function PtsPage({ searchParams }: Props) {
  const sp = await searchParams;
  const f = lerFiltrosPt(sp);
  const org = await requireOrg();
  const supabase = await createClient();
  // Marca as vencidas como Expirada e suspende as que perderam a APR válida (SQL 0058).
  await expirarPts(supabase, org.id);
  const [pts, setores, { data: aprs }] = await Promise.all([
    consultarPts(supabase, org.id, f),
    opcoesSetor(org.id),
    aprsValidas(supabase, org.id),
  ]);
  const chip = (ativo: boolean) =>
    `rounded-full border px-3 py-1 ${ativo ? "border-emerald-700 bg-emerald-50 text-emerald-800" : "border-slate-300"}`;
  const query = (extra: Record<string, string | undefined> = {}) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries({ estado: f.estado, tipo: f.tipo, de: f.de, ate: f.ate, numero: f.numero, setor: f.setor, ...extra }))
      if (v) p.set(k, v);
    return p.toString();
  };

  return (
    <div>
      <h1 className="titulo">Permissão de trabalho</h1>
      <p className="mt-1 text-sm text-slate-600">
        PT para serviços de alto risco (altura, espaço confinado, a quente, eletricidade, escavação, içamento). Toda PT fica
        ligada a uma APR válida e não passa da validade dela. O checklist sai pronto conforme o tipo; a equipe libera depois
        que todos assinam (e, em espaço confinado e trabalho a quente, depois da medição de gás).
      </p>
      <Erro mensagem={sp.erro} />

      <details id="novo" className="mt-4 scroll-mt-20">
        <summary className="cursor-pointer text-sm font-medium text-emerald-800">+ Nova PT</summary>
        <div className="mt-2">
          {!aprs?.length && (
            <p className="mb-2 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Não há APR aprovada e válida agora. Finalize uma APR em{" "}
              <Link href="/app/apr" className="underline">APR digital</Link> antes de pedir a PT.
            </p>
          )}
          <NovaPt setores={setores} aprs={aprs ?? []} voltar="/app/pt" />
        </div>
      </details>

      <div className="mt-4 flex flex-wrap gap-2 text-sm">
        {[["abertas", "Em aberto"], ["todas", "Todas"]].map(([s, l]) => (
          <Link key={s} href={`/app/pt?${query({ estado: s })}`} className={chip(s === f.estado)}>{l}</Link>
        ))}
      </div>
      <form className="mt-3 grid gap-2 rounded-xl border border-slate-200 bg-white p-3 text-sm shadow-sm sm:grid-cols-3 lg:grid-cols-7">
        <label>
          Situação
          <select name="estado" defaultValue={f.estado} className="input mt-1">
            <option value="abertas">Em aberto</option>
            <option value="todas">Todas</option>
            {Object.entries(STATUS_PT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </label>
        <label>
          Tipo
          <select name="tipo" defaultValue={f.tipo ?? ""} className="input mt-1">
            <option value="">Todos</option>
            {Object.entries(TIPOS_PT).map(([k, t]) => <option key={k} value={k}>{t.nome}</option>)}
          </select>
        </label>
        <label>Início de<input name="de" type="date" defaultValue={f.de} className="input mt-1" /></label>
        <label>até<input name="ate" type="date" defaultValue={f.ate} className="input mt-1" /></label>
        <label>Nº da PT<input name="numero" inputMode="numeric" defaultValue={f.numero} className="input mt-1" /></label>
        <label>
          Área
          <select name="setor" defaultValue={f.setor ?? ""} className="input mt-1">
            <option value="">Todas</option>
            {setores.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap items-end gap-2">
          <button className="btn">Consultar</button>
          <a href={`/app/pt/exportar?${query()}`} className="btn-ghost" download>Exportar</a>
        </div>
      </form>
      <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm text-sm">
        {pts.map((p) => (
          <li key={p.id} className="px-4 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <Link href={`/app/pt/${p.id}`} className="font-medium text-emerald-800 underline">
                {numeroPt(p.number)} · {TIPOS_PT[p.kind]?.nome}
                {p.version > 1 && <span className="ml-1 text-xs font-normal text-slate-500">versão {p.version}</span>}
              </Link>
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${COR_STATUS_PT[p.status] ?? ""}`}>
                {STATUS_PT[p.status] ?? p.status}
              </span>
            </div>
            <p className="text-slate-600">
              {p.description} · {dataHora(p.valid_from)} até {dataHora(p.valid_until)}
              {p.sectors ? ` · ${p.sectors.name}` : ""}
              {p.aprs ? ` · ${numeroApr(p.aprs.number)}` : ""}
            </p>
            {p.status === "suspensa" && p.suspend_reason && <p className="text-xs text-orange-800">Suspensa: {p.suspend_reason}</p>}
          </li>
        ))}
        {!pts.length && (
          <VazioLista
            icone={FileKey}
            titulo="Nenhuma permissão de trabalho aqui"
            texto="A PT libera serviços de risco (altura, espaço confinado, quente, elétrica) depois do checklist e das assinaturas."
            acao={{ texto: "Solicitar PT", href: "/app/pt#novo" }}
          />
        )}
      </ul>
    </div>
  );
}
