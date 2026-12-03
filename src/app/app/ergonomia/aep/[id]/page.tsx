import Link from "next/link";
import { notFound } from "next/navigation";
import { BotaoImprimir } from "@/components/BotaoImprimir";
import { Erro } from "@/components/Erro";
import { numero as numeroAcao, prazo, STATUS_ACAO } from "@/lib/acoes";
import { dataBR } from "@/lib/datas";
import {
  AET_DEC,
  CATS,
  classificarAep,
  corNivel,
  CRIT,
  ENC,
  GAT,
  NIVEIS,
  numeroErgo,
  OBS,
  PART,
  pendenciasAep,
  PRIOF,
  rotuloNivel,
  rotuloPrioridade,
  STATUS_AVAL,
  type DadosAep,
} from "@/lib/ergonomia";
import { requireOrg } from "@/lib/org";
import { opcoesSetor } from "@/lib/setores";
import { createClient } from "@/lib/supabase/server";
import { aprovarAep, criarAcaoDaAep, enviarRevisao, excluirAep, reabrirAep, salvarAep } from "../../actions";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: string; salvo?: string }> };

type Aep = {
  id: string;
  number: number;
  status: string;
  version: number;
  assessed_on: string;
  evaluators: string | null;
  workstation_id: string | null;
  sector_id: string | null;
  aet_decision: string | null;
  level: number | null;
  priority: number | null;
  approved_at: string | null;
  data: DadosAep;
};

function Bloco({ titulo, aberto, children }: { titulo: string; aberto?: boolean; children: React.ReactNode }) {
  return (
    <details open={aberto} className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <summary className="cursor-pointer px-4 py-3 font-medium text-slate-900">{titulo}</summary>
      <div className="border-t border-slate-100 px-4 py-3">{children}</div>
    </details>
  );
}

function Texto({ nome, rotulo, valor, linhas = 2 }: { nome: string; rotulo: string; valor?: string; linhas?: number }) {
  return (
    <label className="block">
      {rotulo}
      <textarea name={nome} rows={linhas} defaultValue={valor ?? ""} className="input mt-1" />
    </label>
  );
}

export default async function AepPage({ params, searchParams }: Props) {
  const { id } = await params;
  const { erro, salvo } = await searchParams;
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ data }, postos, setores, acoes, pessoas] = await Promise.all([
    supabase
      .from("ergo_assessments")
      .select("id, number, status, version, assessed_on, evaluators, workstation_id, sector_id, aet_decision, level, priority, approved_at, data")
      .eq("id", id)
      .eq("organization_id", org.id)
      .eq("kind", "aep")
      .maybeSingle(),
    supabase.from("ergo_workstations").select("id, name, active").eq("organization_id", org.id).order("name"),
    opcoesSetor(org.id),
    supabase
      .from("actions")
      .select("id, number, action, status, due_date")
      .eq("organization_id", org.id)
      .eq("origin", "ergonomia")
      .eq("origin_ref", id)
      .order("number"),
    supabase.from("workers").select("id, full_name").eq("organization_id", org.id).eq("active", true).order("full_name"),
  ]);
  if (!data) notFound();
  const aep = data as Aep;
  const d = aep.data ?? {};
  const c = classificarAep(d);
  const travada = aep.status === "aprovada";
  const admin = org.role === "proprietario" || org.role === "admin_ehs";
  const listaAcoes = acoes.data ?? [];
  const falta = pendenciasAep(d, c, {
    temPosto: !!aep.workstation_id,
    temAcao: listaAcoes.length > 0,
    aetDecisao: aep.aet_decision,
  });
  const posto = postos.data?.find((p) => p.id === aep.workstation_id);
  const problemaPadrao = c.cats
    .flatMap((x) => x.itens)
    .slice(0, 3)
    .map((i) => `${i.t} (${NIVEIS[i.n]})`)
    .join("; ");

  return (
    <div>
      <p className="text-sm print:hidden">
        <Link href="/app/ergonomia" className="text-emerald-800 underline">Ergonomia</Link> › AEP
      </p>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
        <h1 className="titulo">
          {numeroErgo("aep", aep.number)} · {posto?.name ?? "posto não vinculado"}
        </h1>
        <div className="print:hidden">
          <BotaoImprimir />
        </div>
      </div>
      <p className="mt-1 text-sm text-slate-600">
        {dataBR(aep.assessed_on)} · v{aep.version} · {STATUS_AVAL[aep.status] ?? aep.status}
        {aep.approved_at ? ` em ${dataBR(aep.approved_at.slice(0, 10))}` : ""}
      </p>
      <Erro mensagem={erro} />
      {salvo && !erro && (
        <p className="mt-3 rounded-md border border-emerald-200 bg-emerald-50 p-2 text-sm text-emerald-900 print:hidden">AEP salva.</p>
      )}

      {/* Resultado */}
      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <span className={`rounded px-3 py-1 text-base font-semibold ${corNivel(c.nivel)}`}>{rotuloNivel(c.nivel)}</span>
          <span className="text-slate-700">Prioridade: <b>{rotuloPrioridade(c.p)}</b></span>
          <span className="text-slate-500">{c.totResp} de {c.tot} fatores avaliados</span>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-5">
          {c.cats.map((x) => (
            <div key={x.id} className="rounded-lg border border-slate-100 p-2">
              <div className="text-xs text-slate-500">{x.nome}</div>
              <span className={`mt-1 inline-block rounded px-2 py-0.5 text-xs ${corNivel(x.pior)}`}>
                {x.resp ? NIVEIS[x.pior] : "não avaliado"}
              </span>
              <div className="text-xs text-slate-400">{x.resp}/{x.total}</div>
            </div>
          ))}
        </div>
        {c.motivos.length > 0 && (
          <ul className="mt-3 list-disc pl-5 text-slate-700">
            {c.motivos.map((m) => <li key={m}>{m}</li>)}
          </ul>
        )}
        {c.gat.length > 0 && (
          <div className="mt-3 rounded-md border border-orange-200 bg-orange-50 p-3 text-orange-900">
            <p className="font-medium">Gatilhos para AET</p>
            <ul className="mt-1 list-disc pl-5">
              {c.gat.map((g) => <li key={g.id}>{g.rot}</li>)}
            </ul>
            <p className="mt-1">Decisão: <b>{aep.aet_decision ?? "sem decisão"}</b></p>
          </div>
        )}
        {c.metodos.length > 0 && (
          <p className="mt-3 text-slate-600">
            Métodos sugeridos para aprofundar: {c.metodos.map((m) => m.m).join(", ")}.
          </p>
        )}
        <p className="mt-3 text-xs text-slate-500">
          Classificação calculada ao salvar: o nível é o pior item avaliado; condição crítica marcada eleva para Alto; a
          prioridade sobe com os fatores adicionais (7 pontos ou mais) ou com 10 ou mais expostos.
        </p>
      </section>

      <form action={salvarAep} className="mt-4 space-y-3 text-sm">
        <input type="hidden" name="id" value={aep.id} />
        <fieldset disabled={travada} className="space-y-3">
          <Bloco titulo="1. Identificação e vínculo" aberto={!aep.workstation_id}>
            <div className="grid gap-3 sm:grid-cols-2">
              <label>
                Posto de trabalho
                <select name="posto" defaultValue={aep.workstation_id ?? ""} className="input mt-1">
                  <option value="">—</option>
                  {(postos.data ?? []).filter((p) => p.active || p.id === aep.workstation_id).map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </label>
              <label>
                Setor
                <select name="setor" defaultValue={aep.sector_id ?? ""} className="input mt-1">
                  <option value="">—</option>
                  {setores.map((s) => (
                    <option key={s.id} value={s.id}>{s.label}</option>
                  ))}
                </select>
              </label>
              <label>
                Data
                <input name="data" type="date" defaultValue={aep.assessed_on} className="input mt-1" />
              </label>
              <label>
                Avaliador(es)
                <input name="avaliadores" defaultValue={aep.evaluators ?? ""} className="input mt-1" />
              </label>
              <label>
                Funções envolvidas
                <input name="funcoes" defaultValue={d.funcoes ?? ""} className="input mt-1" />
              </label>
              <label>
                Turno / jornada
                <input name="turno" defaultValue={d.turno ?? ""} className="input mt-1" />
              </label>
              <label>
                Nº de trabalhadores expostos
                <input name="nExpostos" type="number" min={0} defaultValue={d.nExpostos ?? ""} className="input mt-1" />
              </label>
            </div>
          </Bloco>

          <Bloco titulo="2. Observação da atividade real">
            <div className="grid gap-3 sm:grid-cols-2">
              {OBS.map(([k, r]) => (
                <Texto key={k} nome={`obs.${k}`} rotulo={r} valor={d.obs?.[k]} />
              ))}
            </div>
          </Bloco>

          <Bloco titulo="3. Fatores avaliados" aberto>
            <p className="mb-2 text-slate-600">
              Para cada item: Adequado, Atenção, Alto ou Crítico. Use &quot;Não se aplica&quot; quando o item não existe no posto.
            </p>
            <div className="space-y-3">
              {CATS.map((cat) => (
                <details key={cat.id} className="rounded-lg border border-slate-100">
                  <summary className="cursor-pointer px-3 py-2 font-medium">
                    {cat.nome}{" "}
                    <span className="text-xs font-normal text-slate-500">
                      ({c.cats.find((x) => x.id === cat.id)?.resp ?? 0}/{cat.itens.length})
                    </span>
                  </summary>
                  <div className="grid gap-x-4 gap-y-2 px-3 pb-3 sm:grid-cols-2">
                    {cat.itens.map((i) => (
                      <label key={i.k} className="flex items-center justify-between gap-2">
                        <span>
                          {i.t}
                          {i.m && <span className="block text-xs text-slate-400">{i.m}</span>}
                        </span>
                        <select name={`f.${i.k}`} defaultValue={d.f?.[i.k] ?? ""} className="input w-36 shrink-0">
                          <option value="">—</option>
                          <option value="na">Não se aplica</option>
                          {NIVEIS.map((n, ix) => (
                            <option key={n} value={String(ix)}>{n}</option>
                          ))}
                        </select>
                      </label>
                    ))}
                  </div>
                </details>
              ))}
            </div>
          </Bloco>

          <Bloco titulo="4. Participação do trabalhador">
            <div className="grid gap-3 sm:grid-cols-2">
              {PART.map(([k, r]) => (
                <Texto key={k} nome={`part.${k}`} rotulo={r} valor={d.part?.[k]} />
              ))}
            </div>
          </Bloco>

          <Bloco titulo="5. Condições que se sobrepõem à média">
            <p className="mb-2 text-slate-600">Qualquer uma marcada eleva a classificação para pelo menos Alto.</p>
            <div className="grid gap-1 sm:grid-cols-2">
              {CRIT.map((t, i) => (
                <label key={t} className="flex items-center gap-2">
                  <input type="checkbox" name={`crit.c${i}`} defaultChecked={!!d.crit?.[`c${i}`]} /> {t}
                </label>
              ))}
            </div>
          </Bloco>

          <Bloco titulo="6. Fatores adicionais de priorização">
            <div className="grid gap-3 sm:grid-cols-5">
              {PRIOF.map(([k, r]) => (
                <label key={k}>
                  {r}
                  <select name={`prio.${k}`} defaultValue={d.prio?.[k] ?? "0"} className="input mt-1">
                    <option value="0">0</option>
                    <option value="1">1</option>
                    <option value="2">2</option>
                  </select>
                </label>
              ))}
            </div>
          </Bloco>

          <Bloco titulo="7. Gatilhos, encaminhamentos e conclusão" aberto={c.gat.length > 0}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <p className="font-medium">Gatilhos marcados à mão</p>
                {GAT.map(([k, r]) => (
                  <label key={k} className="flex items-center gap-2">
                    <input type="checkbox" name={`gat.${k}`} defaultChecked={!!d.gat?.[k]} /> {r}
                  </label>
                ))}
              </div>
              <div>
                <p className="font-medium">Encaminhamentos</p>
                {ENC.map(([k, r]) => (
                  <label key={k} className="flex items-center gap-2">
                    <input type="checkbox" name={`enc.${k}`} defaultChecked={!!d.enc?.[k]} /> {r}
                  </label>
                ))}
              </div>
              <label>
                Decisão sobre a AET
                <select name="aetDec" defaultValue={aep.aet_decision ?? ""} className="input mt-1">
                  <option value="">—</option>
                  {AET_DEC.map((x) => (
                    <option key={x} value={x}>{x}</option>
                  ))}
                </select>
              </label>
              <Texto nome="aetJust" rotulo="Justificativa (obrigatória se a AET não for necessária)" valor={d.aetJust} />
              <div className="sm:col-span-2 rounded-lg border border-red-100 bg-red-50/40 p-3">
                <p className="font-medium">Controle provisório (obrigatório se a classificação for Crítica)</p>
                <div className="mt-2 grid gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-3">
                    <Texto nome="provisoria" rotulo="Medida provisória" valor={d.provisoria} />
                  </div>
                  <label>
                    Responsável
                    <input name="provResp" defaultValue={d.provResp ?? ""} className="input mt-1" />
                  </label>
                  <label>
                    Validade
                    <input name="provValidade" type="date" defaultValue={d.provValidade ?? ""} className="input mt-1" />
                  </label>
                </div>
              </div>
              <div className="sm:col-span-2">
                <Texto nome="conclusao" rotulo="Conclusão e encaminhamento" valor={d.conclusao} linhas={3} />
              </div>
              <label>
                Responsável técnico
                <input name="resp.nome" defaultValue={d.resp?.nome ?? ""} className="input mt-1" />
              </label>
              <label>
                Qualificação
                <input name="resp.qualificacao" defaultValue={d.resp?.qualificacao ?? ""} className="input mt-1" />
              </label>
              <label>
                Registro profissional
                <input name="resp.registro" defaultValue={d.resp?.registro ?? ""} className="input mt-1" />
              </label>
            </div>
          </Bloco>
        </fieldset>
        {!travada && (
          <div className="sticky bottom-0 z-10 -mx-1 flex items-center gap-3 border-t border-slate-200 bg-white/95 px-1 py-3 print:hidden">
            <button className="btn">Salvar AEP</button>
            <span className="text-xs text-slate-500">A classificação é recalculada ao salvar.</span>
          </div>
        )}
      </form>

      {/* Ações no Plano de ação */}
      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
        <h2 className="font-semibold">Ações no Plano de ação</h2>
        <ul className="mt-2 divide-y divide-slate-100">
          {listaAcoes.map((a) => {
            const s = prazo(a.due_date, a.status);
            return (
              <li key={a.id} className="flex items-center gap-2 py-2">
                <span className={`size-2.5 rounded-full ${s.cor}`} title={s.texto} />
                <span className="text-slate-500">{numeroAcao(a.number)}</span>
                <span className="flex-1">{a.action}</span>
                <span className="text-xs text-slate-500">
                  {STATUS_ACAO[a.status] ?? a.status}
                  {a.due_date ? ` · ${dataBR(a.due_date)}` : ""}
                </span>
              </li>
            );
          })}
          {!listaAcoes.length && <li className="py-2 text-slate-500">Nenhuma ação ainda.</li>}
        </ul>
        {listaAcoes.length > 0 && (
          <p className="mt-1 text-xs">
            <Link href="/app/acoes" className="text-emerald-800 underline">Abrir o Plano de ação</Link>
          </p>
        )}
        <details className="mt-3 print:hidden">
          <summary className="cursor-pointer font-medium text-emerald-800">+ Nova ação</summary>
          <form action={criarAcaoDaAep} className="mt-2 grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="id" value={aep.id} />
            <label className="sm:col-span-2">
              Problema
              <input
                name="problema"
                defaultValue={`${numeroErgo("aep", aep.number)}${problemaPadrao ? `: ${problemaPadrao}` : ""}`}
                className="input mt-1"
              />
            </label>
            <label className="sm:col-span-2">
              Ação (siga a hierarquia: eliminar, substituir, engenharia, organização, EPI)
              <textarea name="acao" rows={2} required className="input mt-1" />
            </label>
            <label>
              Responsável
              <select name="responsavel" defaultValue="" className="input mt-1">
                <option value="">—</option>
                {(pessoas.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>{p.full_name}</option>
                ))}
              </select>
            </label>
            <label>
              Prazo
              <input name="prazo" type="date" className="input mt-1" />
            </label>
            <div className="sm:col-span-2">
              <button className="btn">Criar ação</button>
            </div>
          </form>
        </details>
      </section>

      {/* Revisão e aprovação */}
      <section className="mt-6 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm print:hidden">
        <h2 className="font-semibold">Revisão e aprovação</h2>
        {!travada && falta.length > 0 && (
          <div className="mt-2 text-slate-700">
            <p>Para aprovar, falta:</p>
            <ul className="list-disc pl-5">
              {falta.map((m) => <li key={m}>{m}</li>)}
            </ul>
          </div>
        )}
        {!travada && !falta.length && <p className="mt-2 text-emerald-800">Tudo pronto para aprovar.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {aep.status === "rascunho" && (
            <form action={enviarRevisao}>
              <input type="hidden" name="id" value={aep.id} />
              <button className="btn-ghost">Enviar para revisão</button>
            </form>
          )}
          {!travada && admin && (
            <form action={aprovarAep}>
              <input type="hidden" name="id" value={aep.id} />
              <button className="btn">Aprovar AEP</button>
            </form>
          )}
          {travada && admin && (
            <form action={reabrirAep}>
              <input type="hidden" name="id" value={aep.id} />
              <button className="btn-ghost">Reabrir (nova versão)</button>
            </form>
          )}
          {!travada && (
            <form action={excluirAep}>
              <input type="hidden" name="id" value={aep.id} />
              <button className="text-red-700 underline">Excluir AEP</button>
            </form>
          )}
        </div>
        {(d.hist ?? []).length > 0 && (
          <ul className="mt-3 text-xs text-slate-500">
            {(d.hist ?? []).map((h, i) => (
              <li key={i}>
                {dataBR(h.em.slice(0, 10))} · {h.acao}
                {h.por ? ` · ${h.por}` : ""}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
