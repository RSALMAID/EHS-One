import Link from "next/link";
import { notFound } from "next/navigation";
import { salvarPassoApr } from "@/app/app/apr/actions";
import { Erro } from "@/components/Erro";
import {
  CLIMA, ENERGIAS, EPIS_ESPECIFICOS, LIMITACOES, PASSOS, PERIGOS, rotuloDe, type Blocos,
} from "@/lib/aprBlocos";
import { numeroApr } from "@/lib/apr";
import { urlLogo } from "@/lib/logo";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { Pictograma } from "./Pictograma";

const paraInput = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 16).replace(" ", "T") : "";

const chip = "flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50";

function SimNao({ nome, valor }: { nome: string; valor: boolean | null | undefined }) {
  const v = valor === true ? "sim" : valor === false ? "nao" : "";
  return (
    <div className="flex gap-2">
      {[["sim", "Sim"], ["nao", "Não"]].map(([k, r]) => (
        <label key={k} className={`${chip} min-w-20 justify-center`}>
          <input type="radio" name={nome} value={k} defaultChecked={v === k} className="sr-only" />
          {r}
        </label>
      ))}
    </div>
  );
}

export async function AprMontar({ id, base, passo, erro }: { id: string; base: "/app" | "/meu"; passo?: string; erro?: string }) {
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ data: apr }, { data: setores }, { data: contratadas }] = await Promise.all([
    supabase
      .from("aprs")
      .select("id, number, title, status, planned_on, location, description, sector_id, equipment_tag, contractor_id, window_start, window_end, simultaneous_activities, interfaces, blocos")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("sectors").select("id, name").eq("organization_id", org.id).order("name"),
    supabase.from("contractors").select("id, name").eq("organization_id", org.id).eq("active", true).order("name"),
  ]);
  if (!apr) notFound();
  const logo = await urlLogo(supabase, org.id);
  const n = Math.min(Math.max(Number(passo) || 1, 1), 7);
  const b = (apr.blocos ?? {}) as Blocos;
  const voltar = `${base}/apr/${id}`;
  const travada = ["aprovada", "encerrada"].includes(apr.status);
  const hidden = (
    <>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="base" value={base} />
      <input type="hidden" name="passo" value={n} />
    </>
  );
  const rodape = (
    <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
      {n > 1 ? <Link href={`${voltar}/montar?passo=${n - 1}`} className="btn-ghost">← Voltar</Link> : <span />}
      <button className="btn min-w-40">Salvar e seguir →</button>
    </div>
  );

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex items-center justify-between gap-3">
        <Link href={voltar} className="text-sm text-emerald-700 underline">← {numeroApr(apr.number)}</Link>
        {logo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={logo} alt="Logo da empresa" className="max-h-10 max-w-32 object-contain" />
        )}
      </div>
      <h1 className="mt-3 text-xl font-bold">Montar a {numeroApr(apr.number)}</h1>
      <p className="text-sm text-slate-600">{apr.title}</p>

      <nav aria-label="Passos" className="mt-4 flex gap-1 overflow-x-auto pb-1">
        {PASSOS.map((p) => (
          <Link
            key={p.n}
            href={`${voltar}/montar?passo=${p.n}`}
            aria-current={p.n === n ? "step" : undefined}
            className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${
              p.n === n ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-600"
            }`}
          >
            <span className="font-bold">{p.n}</span> {p.nome}
          </Link>
        ))}
      </nav>
      <Erro mensagem={erro} />
      {travada && (
        <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Esta APR está {apr.status === "aprovada" ? "aprovada" : "encerrada"}. Para mudar, abra uma nova revisão na página da APR.
        </p>
      )}

      {n === 1 && (
        <form action={salvarPassoApr} className="mt-5 grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-2">
          {hidden}
          <h2 className="font-semibold sm:col-span-2">Cabeçalho</h2>
          <label className="text-sm sm:col-span-2">Tarefa<input name="titulo" required defaultValue={apr.title} className="input mt-1" /></label>
          <label className="text-sm">Data de elaboração<input name="data" type="date" defaultValue={apr.planned_on} className="input mt-1" /></label>
          <label className="text-sm">
            Área ou setor
            <select name="setor" defaultValue={apr.sector_id ?? ""} className="input mt-1">
              <option value="">— escolha —</option>
              {(setores ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label className="text-sm">Local exato<input name="local" defaultValue={apr.location ?? ""} className="input mt-1" /></label>
          <label className="text-sm">Equipamento ou ativo (TAG)<input name="ativo" defaultValue={apr.equipment_tag ?? ""} className="input mt-1" /></label>
          <label className="text-sm">Início da vigência<input name="janela_inicio" type="datetime-local" defaultValue={paraInput(apr.window_start)} className="input mt-1" /></label>
          <label className="text-sm">Fim da vigência<input name="janela_fim" type="datetime-local" defaultValue={paraInput(apr.window_end)} className="input mt-1" /></label>
          <label className="text-sm sm:col-span-2">
            Empresa executante
            <select name="executante" defaultValue={apr.contractor_id ?? ""} className="input mt-1">
              <option value="">Própria empresa</option>
              {(contratadas ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          <label className="text-sm sm:col-span-2">Descrição e limites da tarefa<textarea name="descricao" rows={2} defaultValue={apr.description ?? ""} className="input mt-1" /></label>
          <label className="text-sm">Atividades simultâneas<input name="simultaneas" defaultValue={apr.simultaneous_activities ?? ""} className="input mt-1" /></label>
          <label className="text-sm">Interfaces<input name="interfaces" defaultValue={apr.interfaces ?? ""} className="input mt-1" /></label>
          <div className="sm:col-span-2">{rodape}</div>
        </form>
      )}

      {n === 2 && (
        <form action={salvarPassoApr} className="mt-5 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          {hidden}
          <h2 className="font-semibold">Equipe e preparo</h2>
          <p className="text-sm text-slate-600">Responda pela equipe. Se algo preocupar, pare e chame o supervisor antes de começar.</p>
          {LIMITACOES.map((l) => (
            <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-sm">
              <span className="max-w-md">{l.pergunta}</span>
              <SimNao nome={l.id} valor={b.limitacoes?.[l.id] as boolean | null | undefined} />
            </div>
          ))}
          <label className="block text-sm">Observações<textarea name="obs" rows={2} defaultValue={b.limitacoes?.obs ?? ""} className="input mt-1" /></label>
          {rodape}
        </form>
      )}

      {n === 3 && (
        <form action={salvarPassoApr} className="mt-5 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          {hidden}
          <h2 className="font-semibold">Ambiente e clima</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {CLIMA.map((c) => (
              <label key={c.id} className={chip}>
                <input type="checkbox" name="clima" value={c.id} defaultChecked={b.ambiente?.clima?.includes(c.id)} className="accent-emerald-700" />
                {c.rotulo}
              </label>
            ))}
          </div>
          <label className="block text-sm">Observações do local<textarea name="obs" rows={2} defaultValue={b.ambiente?.obs ?? ""} className="input mt-1" /></label>
          {rodape}
        </form>
      )}

      {n === 4 && (
        <form action={salvarPassoApr} className="mt-5 space-y-3">
          {hidden}
          <h2 className="font-semibold">Perigos da tarefa</h2>
          <p className="text-sm text-slate-600">Marque cada perigo que existe nesta tarefa e escolha os riscos e os controles. As opções são sugestões gerais: valide para a sua operação.</p>
          {PERIGOS.map((p) => {
            const marcado = b.perigos?.[p.id];
            return (
              <details key={p.id} open={!!marcado} className="rounded-2xl border border-slate-200 bg-white shadow-sm">
                <summary className="flex cursor-pointer items-center gap-3 p-3">
                  <Pictograma id={p.icone} />
                  <span className="flex-1 font-medium">{p.nome}</span>
                  <label className="flex items-center gap-2 text-sm text-slate-600">
                    <input type="checkbox" name={`perigo_${p.id}`} defaultChecked={!!marcado} className="size-5 accent-emerald-700" />
                    Existe
                  </label>
                </summary>
                <div className="grid gap-4 border-t border-slate-100 p-3 sm:grid-cols-2">
                  <fieldset>
                    <legend className="text-xs font-semibold uppercase text-slate-500">Riscos</legend>
                    <div className="mt-1 space-y-1.5">
                      {p.riscos.map((r) => (
                        <label key={r.id} className={chip}>
                          <input type="checkbox" name={`riscos_${p.id}`} value={r.id} defaultChecked={marcado?.riscos.includes(r.id)} className="accent-emerald-700" />
                          {r.rotulo}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <fieldset>
                    <legend className="text-xs font-semibold uppercase text-slate-500">Controles</legend>
                    <div className="mt-1 space-y-1.5">
                      {p.controles.map((r) => (
                        <label key={r.id} className={chip}>
                          <input type="checkbox" name={`controles_${p.id}`} value={r.id} defaultChecked={marcado?.controles.includes(r.id)} className="accent-emerald-700" />
                          {r.rotulo}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <label className="text-sm sm:col-span-2">
                    Outro risco ou controle
                    <input name={`outro_${p.id}`} defaultValue={marcado?.outro ?? ""} maxLength={300} className="input mt-1" />
                  </label>
                </div>
              </details>
            );
          })}
          {rodape}
        </form>
      )}

      {n === 5 && (
        <form action={salvarPassoApr} className="mt-5 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          {hidden}
          <h2 className="font-semibold">EPIs específicos</h2>
          <p className="text-sm text-slate-600">Além dos EPIs básicos que a sua empresa exige na área.</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {EPIS_ESPECIFICOS.map((e) => (
              <label key={e.id} className={chip}>
                <Pictograma id={e.id === "auricular" ? "auricular" : "epi"} tamanho="size-8" />
                <input type="checkbox" name="epis" value={e.id} defaultChecked={b.epis?.selecionados?.includes(e.id)} className="accent-emerald-700" />
                {e.rotulo}
              </label>
            ))}
          </div>
          <label className="block text-sm">Outros EPIs<input name="outros" defaultValue={b.epis?.outros ?? ""} className="input mt-1" /></label>
          {rodape}
        </form>
      )}

      {n === 6 && (
        <form action={salvarPassoApr} className="mt-5 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          {hidden}
          <h2 className="font-semibold">Energias e bloqueio</h2>
          <div className="flex items-center gap-3"><Pictograma id="energia" /><p className="text-sm text-slate-600">Marque as fontes de energia presentes na tarefa.</p></div>
          <div className="grid gap-2 sm:grid-cols-3">
            {ENERGIAS.map((e) => (
              <label key={e.id} className={chip}>
                <input type="checkbox" name="fontes" value={e.id} defaultChecked={b.energias?.fontes?.includes(e.id)} className="accent-emerald-700" />
                {e.rotulo}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-sm">
            <span>O bloqueio foi aplicado e testado?</span><SimNao nome="bloqueio_efetivo" valor={b.energias?.bloqueio_efetivo} />
          </div>
          <label className="block text-sm">Número do cadeado ou da etiqueta<input name="cadeado_etiqueta" defaultValue={b.energias?.cadeado_etiqueta ?? ""} className="input mt-1" /></label>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>A energia residual foi dissipada?</span><SimNao nome="residual" valor={b.energias?.energia_residual_dissipada} />
          </div>
          <label className="block text-sm">Observações<textarea name="obs" rows={2} defaultValue={b.energias?.obs ?? ""} className="input mt-1" /></label>
          {rodape}
        </form>
      )}

      {n === 7 && (
        <div className="mt-5 space-y-3">
          <ResumoBlocos blocos={b} />
          <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
            <p>Falta detalhar as etapas da tarefa, assinar a equipe e enviar para aprovação. Isso é feito na página da APR.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href={`${voltar}/montar?passo=6`} className="btn-ghost">← Voltar</Link>
              <Link href={voltar} className="btn">Ir para as etapas e o envio →</Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Resumo somente leitura dos blocos (usado no último passo e na página da APR). */
export function ResumoBlocos({ blocos: b }: { blocos: Blocos }) {
  const perigos = Object.entries(b.perigos ?? {});
  const alertas = LIMITACOES.filter((l) => b.limitacoes?.[l.id] === (l.alerta ? true : false));
  const vazio = !b.limitacoes && !b.ambiente && !perigos.length && !b.epis && !b.energias;
  if (vazio) return <p className="text-sm text-slate-500">Os blocos desta APR ainda não foram preenchidos.</p>;
  return (
    <div className="space-y-3 text-sm">
      {alertas.length > 0 && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
          Atenção: {alertas.map((a) => a.pergunta).join(" · ")} — chame o supervisor antes de começar.
        </p>
      )}
      {b.ambiente?.clima && b.ambiente.clima.length > 0 && (
        <p><span className="text-slate-500">Ambiente:</span> {b.ambiente.clima.map((c) => rotuloDe(CLIMA, c)).join(", ")}{b.ambiente.obs ? ` · ${b.ambiente.obs}` : ""}</p>
      )}
      {perigos.length > 0 && (
        <ul className="grid gap-2 sm:grid-cols-2">
          {perigos.map(([pid, v]) => {
            const p = PERIGOS.find((x) => x.id === pid);
            if (!p) return null;
            return (
              <li key={pid} className="flex gap-3 rounded-xl border border-slate-200 bg-white p-3">
                <Pictograma id={p.icone} tamanho="size-9" />
                <div>
                  <p className="font-medium">{p.nome}</p>
                  {v.riscos.length > 0 && <p className="text-xs text-slate-600">Riscos: {v.riscos.map((r) => rotuloDe(p.riscos, r)).join(", ")}</p>}
                  {v.controles.length > 0 && <p className="text-xs text-slate-600">Controles: {v.controles.map((r) => rotuloDe(p.controles, r)).join(", ")}</p>}
                  {v.outro && <p className="text-xs text-slate-600">Outro: {v.outro}</p>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {b.epis && ((b.epis.selecionados?.length ?? 0) > 0 || b.epis.outros) && (
        <p><span className="text-slate-500">EPIs específicos:</span> {[...(b.epis.selecionados ?? []).map((e) => rotuloDe(EPIS_ESPECIFICOS, e)), b.epis.outros].filter(Boolean).join(", ")}</p>
      )}
      {b.energias && (
        <p>
          <span className="text-slate-500">Energias:</span> {(b.energias.fontes ?? []).map((e) => rotuloDe(ENERGIAS, e)).join(", ") || "nenhuma marcada"}
          {b.energias.bloqueio_efetivo != null && ` · bloqueio ${b.energias.bloqueio_efetivo ? "aplicado e testado" : "NÃO confirmado"}`}
          {b.energias.cadeado_etiqueta ? ` · cadeado/etiqueta ${b.energias.cadeado_etiqueta}` : ""}
          {b.energias.energia_residual_dissipada != null && ` · energia residual ${b.energias.energia_residual_dissipada ? "dissipada" : "NÃO dissipada"}`}
        </p>
      )}
    </div>
  );
}
