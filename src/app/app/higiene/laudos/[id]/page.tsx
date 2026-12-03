import Link from "next/link";
import { notFound } from "next/navigation";
import { Erro } from "@/components/Erro";
import { dataBR } from "@/lib/datas";
import { APOSENTADORIA, INSALUBRIDADE, SIM_NAO, TIPOS_LAUDO } from "@/lib/laudos";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { excluirConclusao, excluirLaudo, salvarConclusao, salvarLaudo } from "../actions";
import { CamposLaudo } from "../CamposLaudo";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: string }> };

type Conclusao = {
  id: string;
  group_id: string;
  agents: string | null;
  insalubrity: string;
  hazardous: boolean;
  special_retirement: string;
  epc_effective: boolean | null;
  epi_effective: boolean | null;
  basis: string | null;
  exposure_groups: { name: string } | null;
};

const opcaoSimNao = (v: boolean | null | undefined) => (v == null ? "" : v ? "S" : "N");

function CamposConclusao({ c }: { c?: Conclusao }) {
  return (
    <>
      <label className="sm:col-span-3">
        Agentes e conclusão
        <textarea name="agentes" rows={2} defaultValue={c?.agents ?? ""} className="input mt-1" placeholder="ex.: ruído 88 dB(A) acima do LT; poeira de sílica abaixo do NA" />
      </label>
      <label>
        Insalubridade
        <select name="insalubridade" defaultValue={c?.insalubrity ?? "nao"} className="input mt-1">
          {Object.entries(INSALUBRIDADE).map(([k, n]) => (
            <option key={k} value={k}>{n}</option>
          ))}
        </select>
      </label>
      <label>
        Periculosidade (30%)
        <select name="periculosidade" defaultValue={c?.hazardous ? "S" : "N"} className="input mt-1">
          <option value="N">Não</option>
          <option value="S">Sim</option>
        </select>
      </label>
      <label>
        Aposentadoria especial
        <select name="aposentadoria" defaultValue={c?.special_retirement ?? "nao"} className="input mt-1">
          {Object.entries(APOSENTADORIA).map(([k, n]) => (
            <option key={k} value={k}>{n}</option>
          ))}
        </select>
      </label>
      <label>
        EPC eficaz
        <select name="epc" defaultValue={opcaoSimNao(c?.epc_effective)} className="input mt-1">
          <option value="">Não se aplica</option>
          <option value="S">Sim</option>
          <option value="N">Não</option>
        </select>
      </label>
      <label>
        EPI eficaz
        <select name="epi" defaultValue={opcaoSimNao(c?.epi_effective)} className="input mt-1">
          <option value="">Não se aplica</option>
          <option value="S">Sim</option>
          <option value="N">Não</option>
        </select>
      </label>
      <label>
        Fundamentação
        <input name="fundamentacao" defaultValue={c?.basis ?? ""} className="input mt-1" placeholder="ex.: NR-15 Anexo 1" />
      </label>
    </>
  );
}

export default async function LaudoPage({ params, searchParams }: Props) {
  const [{ id }, { erro }] = await Promise.all([params, searchParams]);
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ data: l }, { data: conc }, { data: ghes }, { data: documentos }] = await Promise.all([
    supabase.from("technical_reports").select("*, documents(title)").eq("id", id).maybeSingle(),
    supabase
      .from("report_findings")
      .select("id, group_id, agents, insalubrity, hazardous, special_retirement, epc_effective, epi_effective, basis, exposure_groups(name)")
      .eq("report_id", id),
    supabase.from("exposure_groups").select("id, name").eq("organization_id", org.id).eq("active", true).order("name"),
    supabase.from("documents").select("id, title").eq("organization_id", org.id).order("title"),
  ]);
  if (!l) notFound();
  const lista = ((conc ?? []) as unknown as Conclusao[]).sort((a, b) =>
    (a.exposure_groups?.name ?? "").localeCompare(b.exposure_groups?.name ?? ""),
  );
  const usados = new Set(lista.map((c) => c.group_id));
  const livres = (ghes ?? []).filter((g) => !usados.has(g.id));
  const arquivo = l.documents as { title: string } | null;

  return (
    <div>
      <Link href="/app/higiene/laudos" className="text-sm text-emerald-700 underline">← Laudos</Link>
      <h1 className="titulo mt-3">{l.title}</h1>
      <p className="subtitulo">
        {TIPOS_LAUDO[l.kind] ?? l.kind}
        {l.issued_on ? ` · emitido em ${dataBR(l.issued_on)}` : ""}
        {l.valid_until ? ` · revisar até ${dataBR(l.valid_until)}` : ""}
      </p>
      <p className="mt-1 text-sm text-slate-600">
        Responsável: {l.responsible_name ?? "—"}
        {l.responsible_council ? ` (${l.responsible_council})` : ""}
        {l.art_number ? ` · ART ${l.art_number}` : ""}
        {arquivo && (
          <>
            {" · "}
            <Link href="/app/documentos" className="text-emerald-700 underline">arquivo: {arquivo.title}</Link>
          </>
        )}
      </p>
      <Erro mensagem={erro} />

      <h2 className="mt-6 text-lg font-semibold">Conclusão por GHE</h2>
      <ul className="mt-2 space-y-2">
        {lista.map((c) => (
          <li key={c.id} className="rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="font-medium">{c.exposure_groups?.name ?? "GHE"}</p>
              <p className="text-xs text-slate-600">
                {INSALUBRIDADE[c.insalubrity]}
                {c.hazardous ? " · periculoso" : ""}
                {c.special_retirement !== "nao" ? ` · aposentadoria especial ${APOSENTADORIA[c.special_retirement]}` : ""}
                {` · EPC eficaz ${SIM_NAO(c.epc_effective)} · EPI eficaz ${SIM_NAO(c.epi_effective)}`}
              </p>
            </div>
            {c.agents && <p className="mt-1 text-slate-700">{c.agents}</p>}
            {c.basis && <p className="text-xs text-slate-500">Fundamentação: {c.basis}</p>}
            <details className="mt-2">
              <summary className="cursor-pointer text-emerald-700 underline">Editar</summary>
              <form action={salvarConclusao} className="mt-2 grid gap-2 sm:grid-cols-3">
                <input type="hidden" name="laudo" value={id} />
                <input type="hidden" name="ghe" value={c.group_id} />
                <CamposConclusao c={c} />
                <div className="sm:col-span-3">
                  <button className="btn">Salvar</button>
                </div>
              </form>
              <form action={excluirConclusao} className="mt-2">
                <input type="hidden" name="laudo" value={id} />
                <input type="hidden" name="id" value={c.id} />
                <button className="text-xs text-red-700 underline">Tirar este GHE do laudo</button>
              </form>
            </details>
          </li>
        ))}
        {!lista.length && <li className="text-sm text-slate-500">Nenhum GHE incluído ainda.</li>}
      </ul>

      {livres.length > 0 ? (
        <form action={salvarConclusao} className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-3">
          <p className="font-semibold sm:col-span-3">Incluir GHE</p>
          <input type="hidden" name="laudo" value={id} />
          <label className="sm:col-span-3">
            GHE
            <select name="ghe" required className="input mt-1">
              {livres.map((g) => (
                <option key={g.id} value={g.id}>{g.name}</option>
              ))}
            </select>
          </label>
          <CamposConclusao />
          <div className="sm:col-span-3">
            <button className="btn">Incluir</button>
          </div>
        </form>
      ) : (
        !ghes?.length && (
          <p className="mt-4 text-sm text-slate-600">
            Cadastre os GHE em <Link href="/app/higiene" className="text-emerald-700 underline">Higiene ocupacional</Link> para incluir as conclusões.
          </p>
        )
      )}

      <details className="mt-8 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
        <summary className="cursor-pointer font-semibold">Editar dados do laudo</summary>
        <form action={salvarLaudo} className="mt-3 grid gap-3 sm:grid-cols-3">
          <input type="hidden" name="id" value={id} />
          <CamposLaudo documentos={documentos ?? []} v={l} />
          <div className="sm:col-span-3">
            <button className="btn">Salvar</button>
          </div>
        </form>
        <form action={excluirLaudo} className="mt-3">
          <input type="hidden" name="id" value={id} />
          <button className="text-sm text-red-700 underline">Excluir este laudo e as conclusões</button>
        </form>
      </details>
    </div>
  );
}
