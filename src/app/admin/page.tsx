import Link from "next/link";
import { Erro } from "@/components/Erro";
import { dataBR, hoje } from "@/lib/datas";
import { catalogo } from "@/lib/planos";
import { createClient } from "@/lib/supabase/server";
import { NOME_STATUS } from "@/lib/org";
import { mudarPlano, mudarSituacao, responderPedido, salvarModulos, salvarPlanoSite, situacaoContratacao } from "./actions";

type Props = { searchParams: Promise<{ erro?: string; ok?: string }> };

type Lead = {
  id: string;
  plan_code: string | null;
  company: string;
  cnpj: string | null;
  contact_name: string;
  email: string;
  phone: string | null;
  employees: number | null;
  message: string | null;
  status: string;
  created_at: string;
};

const SITUACAO_LEAD: Record<string, string> = {
  novo: "Novo",
  em_contato: "Em contato",
  fechado: "Fechado (empresa cadastrada)",
  descartado: "Descartado",
};

type Empresa = {
  id: string;
  name: string;
  plan: string;
  trial_ends_at: string;
  created_at: string;
  members: number;
  workers: number;
  pending_requests: number;
  extra_modules: string[];
  removed_modules: string[];
  /** Do 0051 em diante. */
  status?: string;
  status_reason?: string | null;
  situacao?: string;
};

export default async function AdminPage({ searchParams }: Props) {
  const { erro, ok } = await searchParams;
  const supabase = await createClient();
  const [{ data: e, error }, { planos, modulos, inclui }, { data: pedidos }, { data: l }] = await Promise.all([
    supabase.rpc("admin_organizations"),
    catalogo(),
    supabase
      .from("plan_requests")
      .select("id, organization_id, requested_plan, note, created_at")
      .eq("status", "pendente")
      .order("created_at"),
    supabase.from("sales_leads").select("*").order("created_at", { ascending: false }).limit(100),
  ]);
  // Sem o script 0033 no banco, a consulta falha e a seção some.
  const leads = (l ?? []) as Lead[];
  const abertos = leads.filter((x) => x.status === "novo" || x.status === "em_contato");
  const empresas = (e ?? []) as Empresa[];
  const nome = new Map(empresas.map((x) => [x.id, x.name]));
  const nomePlano = (c: string) => planos.find((p) => p.code === c)?.name ?? c;
  const h = hoje();

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="titulo">Empresas e planos</h1>
        <Link href="/admin/cas" className="btn-ghost">Catálogo de CAs</Link>
      </div>
      <p className="subtitulo">
        Mude o plano, o prazo do teste e libere ou tire módulos de cada empresa. O cliente não consegue mudar o próprio
        plano; ele faz um pedido, que aparece aqui.
      </p>
      <Erro mensagem={erro ?? error?.message} />
      {ok && <p className="mt-3 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Salvo.</p>}

      <h2 className="mt-6 font-semibold text-slate-900">
        Pedidos de contratação pelo site {abertos.length > 0 && <span className="text-emerald-700">({abertos.length} em aberto)</span>}
      </h2>
      <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm shadow-sm">
        {leads.map((x) => (
          <li key={x.id} className={`px-4 py-3 ${x.status === "novo" ? "bg-emerald-50/50" : ""}`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p>
                  <strong>{x.company}</strong>
                  {x.cnpj ? ` · CNPJ ${x.cnpj}` : ""} · plano <strong>{x.plan_code ? nomePlano(x.plan_code) : "a definir"}</strong>
                  {x.employees ? ` · ${x.employees} funcionários` : ""}
                  <span className="text-slate-500"> · {dataBR(x.created_at.slice(0, 10))}</span>
                </p>
                <p className="text-slate-600">
                  {x.contact_name} · <a href={`mailto:${x.email}`} className="text-emerald-700 underline">{x.email}</a>
                  {x.phone ? ` · ${x.phone}` : ""}
                </p>
                {x.message && <p className="mt-1 whitespace-pre-line text-slate-600">{x.message}</p>}
              </div>
              <form action={situacaoContratacao} className="flex items-center gap-2">
                <input type="hidden" name="id" value={x.id} />
                <select name="status" defaultValue={x.status} className="input w-auto py-1">
                  {Object.entries(SITUACAO_LEAD).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
                <button className="btn-ghost py-1">Salvar</button>
              </form>
            </div>
          </li>
        ))}
        {!leads.length && <li className="px-4 py-4 text-center text-slate-500">Nenhum pedido pelo site ainda.</li>}
      </ul>

      <details className="mt-6 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
        <summary className="cursor-pointer font-semibold text-slate-900">Planos no site: nome, descrição e preço</summary>
        <div className="mt-3 space-y-3">
          {planos.map((p) => (
            <form key={p.code} action={salvarPlanoSite} className="grid gap-2 border-t border-slate-100 pt-3 sm:grid-cols-[1fr_1fr_2fr_auto_auto] sm:items-end">
              <input type="hidden" name="code" value={p.code} />
              <label className="text-xs">
                Nome
                <input name="nome" defaultValue={p.name} className="input mt-1" />
              </label>
              <label className="text-xs">
                Preço (ex.: R$ 299/mês)
                <input name="preco" defaultValue={p.price_label ?? ""} placeholder="Sob consulta" className="input mt-1" />
              </label>
              <label className="text-xs">
                Descrição
                <input name="descricao" defaultValue={p.description ?? ""} className="input mt-1" />
              </label>
              <label className="flex items-center gap-2 text-xs sm:pb-2">
                <input type="checkbox" name="no_site" defaultChecked={p.listed} /> No site
              </label>
              <button className="btn-ghost">Salvar</button>
            </form>
          ))}
        </div>
      </details>

      <h2 className="mt-6 font-semibold text-slate-900">Pedidos de mudança de plano</h2>
      <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm shadow-sm">
        {(pedidos ?? []).map((p) => (
          <li key={p.id} className="px-4 py-3">
            <p>
              <strong>{nome.get(p.organization_id) ?? "Empresa"}</strong> quer o plano <strong>{nomePlano(p.requested_plan)}</strong>
              <span className="text-slate-500"> · {dataBR(p.created_at.slice(0, 10))}</span>
            </p>
            {p.note && <p className="text-slate-600">{p.note}</p>}
            <form action={responderPedido} className="mt-2 flex flex-wrap items-end gap-2">
              <input type="hidden" name="id" value={p.id} />
              <input name="resposta" className="input max-w-md" placeholder="Resposta para o cliente (opcional)" />
              <button name="status" value="atendido" className="btn">Marcar como atendido</button>
              <button name="status" value="cancelado" className="btn-ghost">Cancelar</button>
            </form>
            <p className="mt-1 text-xs text-slate-500">Mude o plano da empresa abaixo antes de marcar como atendido.</p>
          </li>
        ))}
        {!pedidos?.length && <li className="px-4 py-4 text-center text-slate-500">Nenhum pedido aguardando.</li>}
      </ul>

      <h2 className="mt-8 font-semibold text-slate-900">Empresas ({empresas.length})</h2>
      <ul className="mt-2 space-y-3">
        {empresas.map((x) => {
          const fimTeste = x.trial_ends_at.slice(0, 10);
          const sit = (x.situacao ?? (x.plan === "teste" && fimTeste < h ? "vencido" : x.plan === "teste" ? "trial" : "ativo")) as keyof typeof NOME_STATUS;
          const corSit =
            sit === "ativo" || sit === "trial" || sit === "piloto"
              ? "bg-emerald-100 text-emerald-800"
              : sit === "cancelado"
                ? "bg-red-100 text-red-800"
                : "bg-amber-100 text-amber-800";
          const estado = (m: string) =>
            x.extra_modules.includes(m) ? "liberar" : x.removed_modules.includes(m) ? "tirar" : "plano";
          return (
            <li key={x.id} className="card text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{x.name}</span>
                <span className="rounded bg-slate-100 px-2 py-0.5 text-xs">{nomePlano(x.plan)}</span>
                <span className={`rounded px-2 py-0.5 text-xs ${corSit}`}>
                  {NOME_STATUS[sit]}
                  {(x.status === "trial" || x.status === "piloto" || (!x.status && x.plan === "teste")) && ` · até ${dataBR(fimTeste)}`}
                </span>
                {x.pending_requests > 0 && <span className="rounded bg-sky-100 px-2 py-0.5 text-xs text-sky-800">pedido pendente</span>}
              </div>
              <p className="mt-1 text-slate-500">
                Desde {dataBR(x.created_at.slice(0, 10))} · {x.members} login(s) · {x.workers} trabalhador(es) ativo(s)
                {x.extra_modules.length ? ` · extras: ${x.extra_modules.join(", ")}` : ""}
                {x.removed_modules.length ? ` · tirados: ${x.removed_modules.join(", ")}` : ""}
                {x.status_reason ? ` · motivo: ${x.status_reason}` : ""}
              </p>
              {x.status && (
                <form action={mudarSituacao} className="mt-3 flex flex-wrap items-end gap-2">
                  <input type="hidden" name="org" value={x.id} />
                  <label className="text-xs">
                    Situação
                    <select name="situacao" defaultValue={x.status} className="input mt-1">
                      <option value="trial">Teste</option>
                      <option value="piloto">Piloto</option>
                      <option value="ativo">Ativo</option>
                      <option value="suspenso">Suspenso (bloqueado)</option>
                      <option value="cancelado">Cancelado (bloqueado)</option>
                    </select>
                  </label>
                  <label className="text-xs">
                    Até (teste ou piloto)
                    <input name="ate" type="date" defaultValue={fimTeste} className="input mt-1" />
                  </label>
                  <label className="text-xs">
                    Motivo (obrigatório para suspender ou cancelar)
                    <input name="motivo" defaultValue={x.status_reason ?? ""} className="input mt-1 w-64" />
                  </label>
                  <button className="btn">Salvar situação</button>
                </form>
              )}
              <form action={mudarPlano} className="mt-3 flex flex-wrap items-end gap-2">
                <input type="hidden" name="org" value={x.id} />
                <label className="text-xs">
                  Plano
                  <select name="plano" defaultValue={x.plan} className="input mt-1">
                    {planos.map((p) => (
                      <option key={p.code} value={p.code}>{p.name}</option>
                    ))}
                  </select>
                </label>
                <label className="text-xs">
                  {x.status ? "Prazo (opcional)" : "Teste até (só para o plano Teste)"}
                  <input name="teste_ate" type="date" defaultValue={fimTeste} className="input mt-1" />
                </label>
                <button className="btn">Salvar plano</button>
              </form>
              <details className="mt-3">
                <summary className="cursor-pointer text-emerald-800">Módulos desta empresa</summary>
                <form action={salvarModulos} className="mt-2">
                  <input type="hidden" name="org" value={x.id} />
                  <div className="grid gap-1 sm:grid-cols-2 lg:grid-cols-3">
                    {modulos.map((m) => (
                      <label key={m.code} className="flex items-center justify-between gap-2 rounded border border-slate-100 px-2 py-1">
                        <span>
                          {m.name}
                          <span className="ml-1 text-xs text-slate-400">{inclui(x.plan, m.code) ? "(no plano)" : ""}</span>
                        </span>
                        <input type="hidden" name={`a_${m.code}`} value={estado(m.code)} />
                        <select name={`m_${m.code}`} defaultValue={estado(m.code)} className="input w-32 py-1">
                          <option value="plano">Pelo plano</option>
                          <option value="liberar">Liberar</option>
                          <option value="tirar">Tirar</option>
                        </select>
                      </label>
                    ))}
                  </div>
                  <button className="btn mt-3">Salvar módulos</button>
                </form>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
