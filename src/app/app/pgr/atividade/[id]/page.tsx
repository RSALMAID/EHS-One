import Link from "next/link";
import { notFound } from "next/navigation";
import { Erro } from "@/components/Erro";
import { type ConteudoRisco, modelosDaBiblioteca, porCategoria } from "@/lib/biblioteca";
import { requireOrg } from "@/lib/org";
import { MatrizRisco } from "@/components/MatrizRisco";
import { STATUS_ACAO } from "@/lib/acoes";
import { extrasDosRiscos, faixaDe, lerMatriz, type Matriz, SITUACAO_RISCO } from "@/lib/matriz";
import { TIPOS_RISCO } from "@/lib/risco";
import { createClient } from "@/lib/supabase/server";
import { criarAcaoDoRisco, removerRisco, salvarRisco, validarRisco } from "@/app/app/pgr/actions";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ erro?: string; editar?: string; modelo?: string }>;
};

function Nivel({ m, nivel }: { m: Matriz; nivel: number | null | undefined }) {
  const c = faixaDe(m, nivel);
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${c.cor}`}>
      {c.nome} ({nivel ?? "—"})
    </span>
  );
}

type Risco = {
  id: string;
  risk_type: string;
  hazard: string;
  source: string | null;
  possible_harm: string | null;
  exposed_count: number | null;
  severity: number;
  probability: number;
  level: number;
  existing_controls: string | null;
  residual_severity: number | null;
  residual_probability: number | null;
  validated_at: string | null;
  status?: string;
  additional_controls?: string | null;
  matrix_size?: number;
};

export default async function AtividadePage({ params, searchParams }: Props) {
  const { id } = await params;
  const { erro, editar, modelo } = await searchParams;
  const org = await requireOrg();
  const supabase = await createClient();

  const { data: atividade } = await supabase
    .from("activities")
    .select("id, name, description, processes(name, sectors(name, units(name)))")
    .eq("id", id)
    .eq("organization_id", org.id)
    .maybeSingle();
  if (!atividade) notFound();

  const [{ data: riscosBase }, { data: cargos }, { data: vinculos }, { data: acoes }, matriz, extras] = await Promise.all([
    supabase
      .from("risks")
      .select("id, risk_type, hazard, source, possible_harm, exposed_count, severity, probability, level, existing_controls, residual_severity, residual_probability, validated_at")
      .eq("activity_id", id)
      .order("level", { ascending: false }),
    supabase.from("job_roles").select("id, name").eq("organization_id", org.id).order("name"),
    supabase.from("risk_job_roles").select("risk_id, job_role_id").eq("organization_id", org.id),
    supabase.from("actions").select("number, action, status, due_date, origin_ref, workers(full_name), action_evidences(count)").eq("organization_id", org.id).eq("origin", "pgr").order("number"),
    lerMatriz(supabase, org.id),
    extrasDosRiscos(supabase, org.id),
  ]);
  // EPI x risco (SQL 0056): sem a tabela, a lista fica vazia.
  const [{ data: epis }, { data: episRisco }] = await Promise.all([
    supabase.from("ppe_items").select("id, name, ca_number").eq("organization_id", org.id).eq("active", true).order("name"),
    supabase.from("ppe_risks").select("risk_id, ppe_item_id").eq("organization_id", org.id),
  ]);
  const temEpiRisco = episRisco !== null;
  const episDo = (riscoId: string) => (episRisco ?? []).filter((v) => v.risk_id === riscoId).map((v) => v.ppe_item_id);
  const nomeEpi = (eid: string) => epis?.find((e) => e.id === eid)?.name ?? "";
  const riscos = ((riscosBase ?? []) as Risco[]).map((r) => ({ ...r, ...extras.get(r.id) }));
  const notas = Array.from({ length: matriz.size }, (_, i) => i + 1);
  const cabe = (n: number | null | undefined) => (n && n <= matriz.size ? n : "");

  const proc = atividade.processes as unknown as { name: string; sectors: { name: string; units: { name: string } } } | null;
  const caminho = proc ? `${proc.sectors.units.name} › ${proc.sectors.name} › ${proc.name}` : "";
  const cargosDo = (riscoId: string) => (vinculos ?? []).filter((v) => v.risk_id === riscoId).map((v) => v.job_role_id);
  const nomeCargo = (cid: string) => cargos?.find((c) => c.id === cid)?.name ?? "";
  const emEdicao = riscos.find((r) => r.id === editar);
  const biblioteca = await modelosDaBiblioteca<ConteudoRisco>("pgr_risco");
  const escolhido = biblioteca.find((m) => m.code === modelo)?.content;
  // Risco da biblioteca preenche o formulário de "Novo risco"; nada é salvo até clicar em Salvar.
  const sug: Partial<Risco> | undefined = escolhido && {
    risk_type: escolhido.tipo,
    hazard: escolhido.perigo,
    source: escolhido.fonte,
    possible_harm: escolhido.dano,
    severity: escolhido.severidade,
    probability: escolhido.probabilidade,
    existing_controls: escolhido.controles,
  };

  const Formulario = ({ r }: { r?: Risco }) => (
    <form action={salvarRisco} className="grid gap-3 rounded-xl border border-slate-200 bg-white shadow-sm p-4 sm:grid-cols-2">
      <input type="hidden" name="atividade" value={id} />
      {r && <input type="hidden" name="id" value={r.id} />}
      <p className="font-semibold sm:col-span-2">{r ? "Editar risco" : "Novo risco"}</p>
      <label className="text-sm">
        Tipo
        <select name="tipo" defaultValue={(r ?? sug)?.risk_type ?? "fisico"} className="input mt-1">
          {Object.entries(TIPOS_RISCO).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Perigo / fator de risco
        <input name="perigo" required defaultValue={(r ?? sug)?.hazard ?? ""} className="input mt-1" placeholder="Ruído, fumos metálicos, queda de altura…" />
      </label>
      <label className="text-sm">
        Fonte ou circunstância
        <input name="fonte" defaultValue={(r ?? sug)?.source ?? ""} className="input mt-1" placeholder="Esmerilhadeira, máquina de solda…" />
      </label>
      <label className="text-sm">
        Possíveis lesões ou agravos
        <input name="dano" defaultValue={(r ?? sug)?.possible_harm ?? ""} className="input mt-1" placeholder="PAIR, queimaduras…" />
      </label>
      <label className="text-sm">
        Severidade
        <select name="severidade" required defaultValue={cabe((r ?? sug)?.severity)} className="input mt-1">
          <option value="" disabled>Escolha</option>
          {notas.map((n) => (
            <option key={n} value={n}>{n} · {matriz.severity_labels[n - 1]}</option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Probabilidade
        <select name="probabilidade" required defaultValue={cabe((r ?? sug)?.probability)} className="input mt-1">
          <option value="" disabled>Escolha</option>
          {notas.map((n) => (
            <option key={n} value={n}>{n} · {matriz.probability_labels[n - 1]}</option>
          ))}
        </select>
      </label>
      <label className="text-sm sm:col-span-2">
        Controles existentes
        <textarea name="controles" defaultValue={(r ?? sug)?.existing_controls ?? ""} rows={2} className="input mt-1" placeholder="Exaustão local, protetor auricular, rodízio…" />
      </label>
      <label className="text-sm sm:col-span-2">
        Controles adicionais (o que ainda falta implantar)
        <textarea name="controles_adicionais" defaultValue={r?.additional_controls ?? ""} rows={2} className="input mt-1" placeholder="Enclausuramento, guarda-corpo, troca de produto…" />
      </label>
      <label className="text-sm">
        Severidade residual (com controles)
        <select name="sev_residual" defaultValue={cabe((r ?? sug)?.residual_severity)} className="input mt-1">
          <option value="">—</option>
          {notas.map((n) => (
            <option key={n} value={n}>{n} · {matriz.severity_labels[n - 1]}</option>
          ))}
        </select>
      </label>
      <label className="text-sm">
        Probabilidade residual
        <select name="prob_residual" defaultValue={cabe((r ?? sug)?.residual_probability)} className="input mt-1">
          <option value="">—</option>
          {notas.map((n) => (
            <option key={n} value={n}>{n} · {matriz.probability_labels[n - 1]}</option>
          ))}
        </select>
      </label>
      <fieldset className="text-sm sm:col-span-2">
        <legend>Cargos expostos</legend>
        <div className="mt-1 flex flex-wrap gap-3">
          {(cargos ?? []).map((c) => (
            <label key={c.id} className="flex items-center gap-1">
              <input type="checkbox" name="cargos" value={c.id} defaultChecked={r ? cargosDo(r.id).includes(c.id) : false} /> {c.name}
            </label>
          ))}
          {!cargos?.length && <span className="text-slate-500">Cadastre cargos em Cargos e funções.</span>}
        </div>
      </fieldset>
      <label className="text-sm">
        Situação do risco
        <select name="situacao" defaultValue={r?.status ?? "ativo"} className="input mt-1">
          {Object.entries(SITUACAO_RISCO).map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
      </label>
      {temEpiRisco && (
        <fieldset className="text-sm sm:col-span-2">
          <legend>EPIs que controlam este risco</legend>
          <input type="hidden" name="epis_ok" value="1" />
          <div className="mt-1 flex flex-wrap gap-3">
            {(epis ?? []).map((e) => (
              <label key={e.id} className="flex items-center gap-1">
                <input type="checkbox" name="epis" value={e.id} defaultChecked={r ? episDo(r.id).includes(e.id) : false} /> {e.name}
                {e.ca_number && <span className="text-xs text-slate-500">CA {e.ca_number}</span>}
              </label>
            ))}
            {!epis?.length && <span className="text-slate-500">Cadastre EPIs no módulo EPI.</span>}
          </div>
        </fieldset>
      )}
      <label className="text-sm">
        Nº de trabalhadores expostos
        <input name="expostos" type="number" min={0} defaultValue={(r ?? sug)?.exposed_count ?? ""} className="input mt-1" />
      </label>
      <details className="text-sm sm:col-span-2">
        <summary className="cursor-pointer text-emerald-700">Ver a matriz {matriz.size}x{matriz.size} da empresa</summary>
        <div className="mt-2"><MatrizRisco matriz={matriz} severidade={r?.severity} probabilidade={r?.probability} /></div>
      </details>
      <div className="flex flex-wrap items-end gap-2">
        <button className="btn">Salvar risco</button>
        {r && <Link href={`/app/pgr/atividade/${id}`} className="btn-ghost">Cancelar</Link>}
      </div>
    </form>
  );

  return (
    <div>
      <Link href="/app/pgr" className="text-sm text-emerald-700 underline">← GRO / PGR</Link>
      <p className="mt-3 text-xs text-slate-500">{caminho}</p>
      <h1 className="titulo">{atividade.name}</h1>
      {atividade.description && <p className="mt-1 text-sm text-slate-600">{atividade.description}</p>}
      <Erro mensagem={erro} />

      <ul className="mt-6 space-y-3">
        {riscos.map((r) => {
          const residual = r.residual_severity && r.residual_probability ? r.residual_severity * r.residual_probability : null;
          const acoesDoRisco = (acoes ?? []).filter((a) => a.origin_ref === r.id);
          return (
            <li key={r.id} className="rounded-xl border border-slate-200 bg-white shadow-sm p-4 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs text-slate-500">{TIPOS_RISCO[r.risk_type]}</p>
                  <p className="font-medium">{r.hazard}</p>
                  <p className="text-slate-600">
                    {r.source && <>Fonte: {r.source}. </>}
                    {r.possible_harm && <>Agravos: {r.possible_harm}.</>}
                  </p>
                </div>
                <div className="text-right">
                  <Nivel m={matriz} nivel={r.level} />
                  <p className="mt-1 text-xs text-slate-500">S{r.severity} × P{r.probability}</p>
                  {residual && <p className="mt-1 text-xs">Residual: <Nivel m={matriz} nivel={residual} /></p>}
                  <p className="mt-1 text-xs text-slate-600">{SITUACAO_RISCO[r.status ?? "ativo"]}</p>
                  {r.matrix_size !== undefined && r.matrix_size !== matriz.size && (
                    <p className="mt-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-900">
                      Reavaliar (avaliado na {r.matrix_size}x{r.matrix_size})
                    </p>
                  )}
                </div>
              </div>
              {r.existing_controls && <p className="mt-2"><span className="text-slate-500">Controles existentes:</span> {r.existing_controls}</p>}
              {r.additional_controls && <p className="mt-1"><span className="text-slate-500">Controles adicionais:</span> {r.additional_controls}</p>}
              <p className="mt-1 text-slate-600">
                <span className="text-slate-500">Expostos:</span>{" "}
                {cargosDo(r.id).map(nomeCargo).join(", ") || "—"}
                {r.exposed_count != null && ` (${r.exposed_count} pessoas)`}
              </p>
              {episDo(r.id).length > 0 && (
                <p className="mt-1 text-slate-600">
                  <span className="text-slate-500">EPIs:</span> {episDo(r.id).map(nomeEpi).join(", ")}
                </p>
              )}
              {acoesDoRisco.length > 0 && (
                <div className="mt-1 text-slate-600">
                  <span className="text-slate-500">Ações:</span>
                  <ul className="mt-1 space-y-0.5">
                    {acoesDoRisco.map((a) => (
                      <li key={a.number}>
                        #{String(a.number).padStart(4, "0")} {a.action} ·{" "}
                        <span className="font-medium">{STATUS_ACAO[a.status] ?? a.status}</span>
                        {a.due_date && ` · prazo ${new Date(`${a.due_date}T12:00:00`).toLocaleDateString("pt-BR")}`}
                        {` · responsável: ${(a.workers as unknown as { full_name: string } | null)?.full_name ?? "a definir"}`}
                        {` · ${(a.action_evidences as unknown as { count: number }[] | null)?.[0]?.count ?? 0} evidência(s)`}
                      </li>
                    ))}
                  </ul>
                  <Link href="/app/acoes/todas" className="text-xs text-emerald-700 underline">Abrir no Plano de ação</Link>
                </div>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
                <Link href={`/app/pgr/atividade/${id}?editar=${r.id}`} className="text-xs text-emerald-700 underline">Editar</Link>
                {r.validated_at ? (
                  <span className="text-xs text-emerald-700">Validado em {new Date(r.validated_at).toLocaleDateString("pt-BR")}</span>
                ) : (
                  <form action={validarRisco}>
                    <input type="hidden" name="id" value={r.id} />
                    <input type="hidden" name="atividade" value={id} />
                    <button className="text-xs text-emerald-700 underline">Validar (profissional)</button>
                  </form>
                )}
                <form action={removerRisco}>
                  <input type="hidden" name="id" value={r.id} />
                  <input type="hidden" name="atividade" value={id} />
                  <button className="text-xs text-red-600 hover:underline">Remover</button>
                </form>
                <form action={criarAcaoDoRisco} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="risco" value={r.id} />
                  <input type="hidden" name="atividade" value={id} />
                  <input type="hidden" name="problema" value={`${r.hazard} em ${atividade.name}`} />
                  <input name="acao" required placeholder="Ação de controle" className="input w-56 py-1 text-xs" />
                  <input name="prazo" type="date" className="input w-36 py-1 text-xs" />
                  <button className="btn-ghost px-2 py-1 text-xs">Criar ação</button>
                </form>
              </div>
            </li>
          );
        })}
        {!riscos.length && (
          <li className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
            Nenhum risco nesta atividade ainda.
          </li>
        )}
      </ul>

      {!emEdicao && biblioteca.length > 0 && (
        <form method="get" className="mt-6 flex flex-wrap items-end gap-2 text-sm">
          <label className="min-w-64 flex-1">
            Preencher com um risco da Biblioteca EHS One
            <select name="modelo" defaultValue={modelo ?? ""} className="input mt-1">
              <option value="">—</option>
              {porCategoria(biblioteca).map(([cat, lista]) => (
                <optgroup key={cat} label={cat}>
                  {lista.map((m) => (
                    <option key={m.code} value={m.code}>{m.title}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <button className="btn-ghost">Preencher</button>
        </form>
      )}
      {sug && !emEdicao && (
        <p className="mt-2 text-xs text-slate-500">
          Formulário preenchido com o modelo. Ajuste fonte, nota e controles à realidade desta atividade antes de salvar.
        </p>
      )}
      <div className="mt-3">
        <Formulario key={emEdicao?.id ?? modelo ?? "novo"} r={emEdicao} />
      </div>
    </div>
  );
}
