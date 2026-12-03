import Link from "next/link";
import { notFound } from "next/navigation";
import { Erro } from "@/components/Erro";
import { dataBR, hoje } from "@/lib/datas";
import { COR_BADGE, FREQUENCIAS, situacaoLicenca, situacaoPrazo, TIPOS_LICENCA } from "@/lib/licencas";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import {
  adicionarCondicionante,
  cumprirCondicionante,
  excluirCondicionante,
  excluirLicenca,
  salvarLicenca,
} from "../actions";
import { CamposLicenca } from "../CamposLicenca";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: string }> };

type Condicionante = {
  id: string;
  code: string | null;
  description: string;
  frequency: string;
  next_due_on: string | null;
  done: boolean;
  workers: { full_name: string } | null;
  condition_fulfillments: { id: string; done_on: string; due_on: string | null; protocol: string | null; notes: string | null }[];
};

export default async function LicencaPage({ params, searchParams }: Props) {
  const [{ id }, { erro }] = await Promise.all([params, searchParams]);
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ data: l }, { data: conds }, { data: unidades }, { data: trabalhadores }] = await Promise.all([
    supabase.from("env_licenses").select("*, units(name)").eq("id", id).maybeSingle(),
    supabase
      .from("license_conditions")
      .select("id, code, description, frequency, next_due_on, done, workers(full_name), condition_fulfillments(id, done_on, due_on, protocol, notes)")
      .eq("license_id", id)
      .order("done")
      .order("next_due_on", { ascending: true, nullsFirst: false }),
    supabase.from("units").select("id, name").eq("organization_id", org.id).order("name"),
    supabase.from("workers").select("id, full_name").eq("organization_id", org.id).eq("active", true).order("full_name"),
  ]);
  if (!l) notFound();
  const lista = (conds ?? []) as unknown as Condicionante[];
  const s = situacaoLicenca(l.valid_until, l.renewal_days, l.renewal_requested_on);
  const titulo = `${TIPOS_LICENCA[l.kind] ?? l.kind}${l.number ? ` nº ${l.number}` : ""}`;

  return (
    <div>
      <Link href="/app/ambiente/licencas" className="text-sm text-emerald-700 underline">← Licenças</Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="titulo">{titulo}</h1>
          <p className="subtitulo">
            {[l.agency, (l.units as { name: string } | null)?.name ?? "Empresa toda", l.activity].filter(Boolean).join(" · ")}
          </p>
        </div>
        <span className={`rounded-full border px-3 py-1 text-sm ${COR_BADGE[s.cor]}`}>{s.rotulo}</span>
      </div>
      <Erro mensagem={erro} />

      <dl className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-4">
        <div>
          <dt className="text-slate-500">Emitida em</dt>
          <dd>{l.issued_on ? dataBR(l.issued_on) : "—"}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Válida até</dt>
          <dd>{l.valid_until ? dataBR(l.valid_until) : "—"}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Pedir renovação até</dt>
          <dd>{s.renovarAte ? `${dataBR(s.renovarAte)} (${l.renewal_days} dias antes)` : "—"}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Renovação pedida em</dt>
          <dd>{l.renewal_requested_on ? dataBR(l.renewal_requested_on) : "ainda não"}</dd>
        </div>
        {l.notes && <p className="text-slate-600 sm:col-span-4">{l.notes}</p>}
      </dl>

      <h2 className="mt-8 text-lg font-semibold">Condicionantes</h2>
      <p className="text-sm text-slate-600">
        Ao registrar o cumprimento, o próximo prazo é calculado pela periodicidade. As de uma vez só ficam como cumpridas.
      </p>
      <ul className="mt-3 space-y-2">
        {lista.map((c) => {
          const p = situacaoPrazo(c.next_due_on, c.done);
          const historico = [...c.condition_fulfillments].sort((a, b) => b.done_on.localeCompare(a.done_on));
          return (
            <li key={c.id} className="rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">
                    {c.code ? `${c.code}. ` : ""}
                    {c.description}
                  </p>
                  <p className="text-xs text-slate-500">
                    {FREQUENCIAS[c.frequency] ?? c.frequency}
                    {c.next_due_on ? ` · próximo prazo ${dataBR(c.next_due_on)}` : ""}
                    {c.workers ? ` · responsável ${c.workers.full_name}` : ""}
                  </p>
                </div>
                <span className={`rounded-full border px-2 py-0.5 text-xs ${COR_BADGE[p.cor]}`}>{p.rotulo}</span>
              </div>

              {!c.done && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-emerald-700 underline">Registrar cumprimento</summary>
                  <form action={cumprirCondicionante} className="mt-2 grid gap-2 sm:grid-cols-4">
                    <input type="hidden" name="id" value={c.id} />
                    <input type="hidden" name="licenca" value={id} />
                    <label>
                      Cumprida em
                      <input name="data" type="date" defaultValue={hoje()} required className="input mt-1" />
                    </label>
                    <label>
                      Protocolo no órgão
                      <input name="protocolo" className="input mt-1" />
                    </label>
                    <label className="sm:col-span-2">
                      Observação
                      <input name="obs" className="input mt-1" />
                    </label>
                    <div className="sm:col-span-4">
                      <button className="btn">Registrar</button>
                    </div>
                  </form>
                </details>
              )}

              {historico.length > 0 && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-slate-600">Histórico ({historico.length})</summary>
                  <ul className="mt-1 space-y-1 text-xs text-slate-600">
                    {historico.map((h) => (
                      <li key={h.id}>
                        {dataBR(h.done_on)}
                        {h.due_on ? ` (prazo ${dataBR(h.due_on)})` : ""}
                        {h.protocol ? ` · protocolo ${h.protocol}` : ""}
                        {h.notes ? ` · ${h.notes}` : ""}
                      </li>
                    ))}
                  </ul>
                </details>
              )}

              <form action={excluirCondicionante} className="mt-2">
                <input type="hidden" name="id" value={c.id} />
                <input type="hidden" name="licenca" value={id} />
                <button className="text-xs text-red-700 underline">Excluir condicionante</button>
              </form>
            </li>
          );
        })}
        {!lista.length && <li className="text-sm text-slate-500">Nenhuma condicionante cadastrada ainda.</li>}
      </ul>

      <form action={adicionarCondicionante} className="mt-4 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-4">
        <p className="font-semibold sm:col-span-4">Nova condicionante</p>
        <input type="hidden" name="licenca" value={id} />
        <label>
          Nº na licença
          <input name="codigo" className="input mt-1" placeholder="ex.: 7" />
        </label>
        <label className="sm:col-span-3">
          O que a licença exige
          <input name="descricao" required className="input mt-1" placeholder="ex.: Enviar relatório de monitoramento de efluentes" />
        </label>
        <label>
          Periodicidade
          <select name="frequencia" defaultValue="anual" className="input mt-1">
            {Object.entries(FREQUENCIAS).map(([k, n]) => (
              <option key={k} value={k}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Primeiro prazo
          <input name="prazo" type="date" className="input mt-1" />
        </label>
        <label className="sm:col-span-2">
          Responsável
          <select name="responsavel" defaultValue="" className="input mt-1">
            <option value="">—</option>
            {(trabalhadores ?? []).map((t) => (
              <option key={t.id} value={t.id}>{t.full_name}</option>
            ))}
          </select>
        </label>
        <div className="sm:col-span-4">
          <button className="btn">Adicionar condicionante</button>
        </div>
      </form>

      <details className="mt-8 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
        <summary className="cursor-pointer font-semibold">Editar dados da licença</summary>
        <form action={salvarLicenca} className="mt-3 grid gap-3 sm:grid-cols-3">
          <input type="hidden" name="id" value={id} />
          <CamposLicenca unidades={unidades ?? []} v={l} />
          <div className="sm:col-span-3">
            <button className="btn">Salvar</button>
          </div>
        </form>
        <form action={excluirLicenca} className="mt-3">
          <input type="hidden" name="id" value={id} />
          <button className="text-sm text-red-700 underline">Excluir esta licença, as condicionantes e o histórico</button>
        </form>
      </details>
    </div>
  );
}
