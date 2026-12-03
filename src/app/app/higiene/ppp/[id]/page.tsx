import Link from "next/link";
import { notFound } from "next/navigation";
import { AvisoBanco } from "@/components/AvisoBanco";
import { BotaoImprimir } from "@/components/BotaoImprimir";
import { Erro } from "@/components/Erro";
import { dataBR, hoje } from "@/lib/datas";
import { SIM_NAO, TIPO_AGENTE, TIPOS_LAUDO } from "@/lib/laudos";
import { GFIP, medicoesDoPeriodo, type Medicao } from "@/lib/ppp";
import { requireOrg } from "@/lib/org";
import { RESULTADOS, TIPOS_ASO } from "@/lib/saude";
import { opcoesSetor } from "@/lib/setores";
import { createClient } from "@/lib/supabase/server";
import { adicionarLotacao, excluirLotacao, salvarDadosPpp } from "../actions";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: string }> };

type Lotacao = {
  id: string;
  started_on: string;
  ended_on: string | null;
  function_name: string | null;
  cbo: string | null;
  group_id: string | null;
  activities: string | null;
  sectors: { name: string } | null;
  job_roles: { name: string } | null;
  exposure_groups: { name: string; activities: string | null } | null;
};

type Conclusao = {
  group_id: string;
  special_retirement: string;
  epc_effective: boolean | null;
  epi_effective: boolean | null;
  technical_reports: { issued_on: string | null } | null;
};

type Laudo = {
  id: string;
  kind: string;
  issued_on: string | null;
  valid_until: string | null;
  responsible_name: string | null;
  responsible_council: string | null;
  responsible_nit: string | null;
};

const th = "border border-slate-300 bg-slate-50 px-2 py-1 text-left font-medium";
const td = "border border-slate-300 px-2 py-1 align-top";

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <section className="mt-5 break-inside-avoid">
      <h2 className="bg-slate-800 px-2 py-1 text-xs font-semibold uppercase tracking-wide text-white print:bg-slate-200 print:text-slate-900">
        {titulo}
      </h2>
      <div className="mt-2">{children}</div>
    </section>
  );
}

function Campo({ n, rotulo, valor }: { n: number; rotulo: string; valor: React.ReactNode }) {
  return (
    <div className="border border-slate-300 px-2 py-1">
      <p className="text-[10px] uppercase text-slate-500">{n}. {rotulo}</p>
      <p className="min-h-5">{valor || "—"}</p>
    </div>
  );
}

export default async function PppPage({ params, searchParams }: Props) {
  const [{ id }, { erro }] = await Promise.all([params, searchParams]);
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ data: empresa }, { data: w }, { data: lot, error: falha }, setores, { data: cargos }, { data: ghes }] = await Promise.all([
    supabase.from("organizations").select("*").eq("id", org.id).single(),
    supabase.from("workers").select("*, sectors(name), job_roles(name)").eq("id", id).maybeSingle(),
    supabase
      .from("worker_assignments")
      .select("id, started_on, ended_on, function_name, cbo, group_id, activities, sectors(name), job_roles(name), exposure_groups(name, activities)")
      .eq("worker_id", id)
      .order("started_on"),
    opcoesSetor(org.id),
    supabase.from("job_roles").select("id, name").eq("organization_id", org.id).order("name"),
    supabase.from("exposure_groups").select("id, name").eq("organization_id", org.id).order("name"),
  ]);
  if (!w) notFound();
  // LGPD: o PPP mostra ASOs, então o acesso fica registrado (sem o script 0028 a chamada só falha).
  await supabase.rpc("log_health_access", { p_worker: id, p_area: "ppp" });
  const lotacoes = (lot ?? []) as unknown as Lotacao[];
  const grupos = [...new Set(lotacoes.map((l) => l.group_id).filter((g): g is string => !!g))];
  const semGrupo = ["00000000-0000-0000-0000-000000000000"];

  const [{ data: med }, { data: conc }, { data: laudos }, { data: epis }, { data: asos }, { data: cats }] = await Promise.all([
    supabase
      .from("exposure_assessments")
      .select("group_id, agent, agent_type, method, measured_on, result, unit, evaluator")
      .in("group_id", grupos.length ? grupos : semGrupo),
    supabase
      .from("report_findings")
      .select("group_id, special_retirement, epc_effective, epi_effective, technical_reports(issued_on)")
      .in("group_id", grupos.length ? grupos : semGrupo),
    supabase
      .from("technical_reports")
      .select("id, kind, issued_on, valid_until, responsible_name, responsible_council, responsible_nit")
      .eq("organization_id", org.id)
      .in("kind", ["ltcat", "insalubridade", "periculosidade"])
      .order("issued_on"),
    supabase.from("ppe_deliveries").select("delivered_on, ca_number, ppe_items(name)").eq("worker_id", id),
    supabase
      .from("asos")
      .select("issued_on, kind, result, physician_name, physician_crm")
      .eq("worker_id", id)
      .order("issued_on"),
    supabase.from("events").select("occurred_at, cat_number").eq("injured_worker_id", id).not("cat_number", "is", null),
  ]);
  const medicoes = (med ?? []) as Medicao[];
  const conclusoes = (conc ?? []) as unknown as Conclusao[];
  const entregas = (epis ?? []) as unknown as { delivered_on: string; ca_number: string | null; ppe_items: { name: string } | null }[];
  const h = hoje();

  /** Conclusão do laudo mais recente para o GHE. */
  const conclusao = (grupo: string | null) =>
    conclusoes
      .filter((c) => c.group_id === grupo)
      .sort((a, b) => (b.technical_reports?.issued_on ?? "").localeCompare(a.technical_reports?.issued_on ?? ""))[0];

  // Sem lotação cadastrada, usa o setor e o cargo atuais desde a admissão.
  const periodos: Lotacao[] = lotacoes.length
    ? lotacoes
    : [
        {
          id: "atual",
          started_on: w.hired_at ?? "",
          ended_on: null,
          function_name: null,
          cbo: null,
          group_id: null,
          activities: null,
          sectors: w.sectors as { name: string } | null,
          job_roles: w.job_roles as { name: string } | null,
          exposure_groups: null,
        },
      ];
  const periodo = (l: Lotacao) => `${l.started_on ? dataBR(l.started_on) : "—"} a ${l.ended_on ? dataBR(l.ended_on) : "atual"}`;
  const medicos = [
    ...new Map(
      (asos ?? []).filter((a) => a.physician_name).map((a) => [a.physician_name, a] as const),
    ).values(),
  ];

  return (
    <div>
      <div className="print:hidden">
        <Link href="/app/higiene/ppp" className="text-sm text-emerald-700 underline">← PPP</Link>
        <Erro mensagem={erro} />
        <AvisoBanco erros={[falha]} script="0027_laudos_ppp.sql" />
        {!falha && (
          <div className="mt-3 grid gap-3 lg:grid-cols-2">
            <form action={salvarDadosPpp} className="grid gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-3">
              <p className="font-semibold sm:col-span-3">Dados do trabalhador para o PPP</p>
              <input type="hidden" name="trabalhador" value={id} />
              <label>
                NIT / PIS
                <input name="nit" defaultValue={w.nit ?? ""} className="input mt-1" />
              </label>
              <label>
                Nascimento
                <input name="nascimento" type="date" defaultValue={w.birth_date ?? ""} className="input mt-1" />
              </label>
              <label>
                Sexo
                <select name="sexo" defaultValue={w.sex ?? ""} className="input mt-1">
                  <option value="">—</option>
                  <option value="M">Masculino</option>
                  <option value="F">Feminino</option>
                </select>
              </label>
              <div className="sm:col-span-3">
                <button className="btn">Salvar</button>
              </div>
            </form>

            <details className="rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm" open={!lotacoes.length}>
              <summary className="cursor-pointer font-semibold">Lotação e GHE por período ({lotacoes.length})</summary>
              <ul className="mt-2 space-y-1">
                {lotacoes.map((l) => (
                  <li key={l.id} className="flex items-start justify-between gap-2 text-xs">
                    <span>
                      {periodo(l)} · {[l.sectors?.name, l.job_roles?.name, l.exposure_groups?.name].filter(Boolean).join(" · ")}
                    </span>
                    <form action={excluirLotacao}>
                      <input type="hidden" name="trabalhador" value={id} />
                      <input type="hidden" name="id" value={l.id} />
                      <button className="text-red-700 underline">Excluir</button>
                    </form>
                  </li>
                ))}
              </ul>
              <form action={adicionarLotacao} className="mt-3 grid gap-2 sm:grid-cols-2">
                <input type="hidden" name="trabalhador" value={id} />
                <label>
                  Início
                  <input name="inicio" type="date" required defaultValue={lotacoes.length ? "" : (w.hired_at ?? "")} className="input mt-1" />
                </label>
                <label>
                  Fim (vazio se atual)
                  <input name="fim" type="date" className="input mt-1" />
                </label>
                <label>
                  Setor
                  <select name="setor" defaultValue={w.sector_id ?? ""} className="input mt-1">
                    <option value="">—</option>
                    {setores.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Cargo
                  <select name="cargo" defaultValue={w.job_role_id ?? ""} className="input mt-1">
                    <option value="">—</option>
                    {(cargos ?? []).map((c) => (
                      <option key={c.id} value={c.id}>{c.name}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Função
                  <input name="funcao" className="input mt-1" />
                </label>
                <label>
                  CBO
                  <input name="cbo" className="input mt-1" placeholder="ex.: 7842-05" />
                </label>
                <label className="sm:col-span-2">
                  GHE
                  <select name="ghe" defaultValue="" className="input mt-1">
                    <option value="">—</option>
                    {(ghes ?? []).map((g) => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                </label>
                <label className="sm:col-span-2">
                  Atividades (vazio usa as do GHE)
                  <textarea name="atividades" rows={2} className="input mt-1" />
                </label>
                <div className="sm:col-span-2">
                  <button className="btn">Adicionar período</button>
                </div>
              </form>
            </details>
          </div>
        )}
        <div className="mt-4 flex justify-end">
          <BotaoImprimir />
        </div>
      </div>

      <article className="mt-4 rounded-xl border border-slate-200 bg-white p-5 text-xs shadow-sm print:mt-0 print:border-0 print:p-0 print:shadow-none">
        <h1 className="text-center text-base font-bold">PERFIL PROFISSIOGRÁFICO PREVIDENCIÁRIO (PPP)</h1>

        <Secao titulo="Seção I · Dados administrativos">
          <div className="grid grid-cols-2 sm:grid-cols-4">
            <Campo n={1} rotulo="CNPJ" valor={empresa?.cnpj} />
            <div className="col-span-2">
              <Campo n={2} rotulo="Nome empresarial" valor={empresa?.name} />
            </div>
            <Campo n={3} rotulo="CNAE" valor={empresa?.cnae} />
            <div className="col-span-2">
              <Campo n={4} rotulo="Nome do trabalhador" valor={w.full_name} />
            </div>
            <Campo n={5} rotulo="BR/PDH" valor="" />
            <Campo n={6} rotulo="NIT" valor={w.nit} />
            <Campo n={7} rotulo="Data de nascimento" valor={w.birth_date ? dataBR(w.birth_date) : ""} />
            <Campo n={8} rotulo="Sexo" valor={w.sex} />
            <Campo n={9} rotulo="CTPS" valor="" />
            <Campo n={10} rotulo="Data de admissão" valor={w.hired_at ? dataBR(w.hired_at) : ""} />
            <Campo n={11} rotulo="Regime de revezamento" valor="" />
            <div className="col-span-2 sm:col-span-3">
              <Campo
                n={12}
                rotulo="CAT registrada"
                valor={(cats ?? []).map((c) => `${dataBR(c.occurred_at.slice(0, 10))} nº ${c.cat_number}`).join("; ")}
              />
            </div>
          </div>

          <p className="mt-3 font-semibold">13. Lotação e atribuição</p>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={th}>Período</th>
                  <th className={th}>CNPJ</th>
                  <th className={th}>Setor</th>
                  <th className={th}>Cargo</th>
                  <th className={th}>Função</th>
                  <th className={th}>CBO</th>
                  <th className={th}>Cód. GFIP</th>
                </tr>
              </thead>
              <tbody>
                {periodos.map((l) => (
                  <tr key={l.id}>
                    <td className={td}>{periodo(l)}</td>
                    <td className={td}>{empresa?.cnpj ?? "—"}</td>
                    <td className={td}>{l.sectors?.name ?? "—"}</td>
                    <td className={td}>{l.job_roles?.name ?? "—"}</td>
                    <td className={td}>{l.function_name ?? "—"}</td>
                    <td className={td}>{l.cbo ?? "—"}</td>
                    <td className={td}>{l.group_id ? (GFIP[conclusao(l.group_id)?.special_retirement ?? ""] ?? "—") : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <p className="mt-3 font-semibold">14. Profissiografia</p>
          <table className="w-full border-collapse">
            <tbody>
              {periodos.map((l) => (
                <tr key={l.id}>
                  <td className={`${td} w-40`}>{periodo(l)}</td>
                  <td className={td}>{l.activities ?? l.exposure_groups?.activities ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Secao>

        <Secao titulo="Seção II · Registros ambientais">
          <p className="font-semibold">15. Exposição a fatores de riscos</p>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={th}>Período</th>
                  <th className={th}>Tipo</th>
                  <th className={th}>Fator de risco</th>
                  <th className={th}>Intensidade</th>
                  <th className={th}>Técnica</th>
                  <th className={th}>EPC eficaz</th>
                  <th className={th}>EPI eficaz</th>
                  <th className={th}>CA EPI</th>
                </tr>
              </thead>
              <tbody>
                {periodos.flatMap((l) => {
                  if (!l.group_id) return [];
                  const fim = l.ended_on ?? h;
                  const c = conclusao(l.group_id);
                  const cas = [
                    ...new Set(
                      entregas
                        .filter((e) => e.ca_number && e.delivered_on >= l.started_on && e.delivered_on <= fim)
                        .map((e) => e.ca_number as string),
                    ),
                  ].join(", ");
                  return medicoesDoPeriodo(medicoes, l.group_id, fim).map((m) => (
                    <tr key={`${l.id}-${m.agent}`}>
                      <td className={td}>{periodo(l)}</td>
                      <td className={td}>{TIPO_AGENTE[m.agent_type] ?? m.agent_type}</td>
                      <td className={td}>{m.agent}</td>
                      <td className={td}>{`${m.result.toLocaleString("pt-BR")} ${m.unit}`}</td>
                      <td className={td}>{m.method ?? "—"}</td>
                      <td className={td}>{SIM_NAO(c?.epc_effective)}</td>
                      <td className={td}>{SIM_NAO(c?.epi_effective)}</td>
                      <td className={td}>{cas || "—"}</td>
                    </tr>
                  ));
                })}
              </tbody>
            </table>
          </div>
          {!periodos.some((l) => l.group_id && medicoes.some((m) => m.group_id === l.group_id)) && (
            <p className="mt-1 text-slate-500">
              Nenhuma medição ligada a este trabalhador. Informe o GHE na lotação e registre as medições em Higiene ocupacional.
            </p>
          )}

          <p className="mt-3 font-semibold">16. Responsável pelos registros ambientais</p>
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={th}>Período</th>
                <th className={th}>NIT</th>
                <th className={th}>Registro no conselho</th>
                <th className={th}>Nome</th>
                <th className={th}>Laudo</th>
              </tr>
            </thead>
            <tbody>
              {((laudos ?? []) as Laudo[]).map((r) => (
                <tr key={r.id}>
                  <td className={td}>
                    {r.issued_on ? dataBR(r.issued_on) : "—"} a {r.valid_until ? dataBR(r.valid_until) : "atual"}
                  </td>
                  <td className={td}>{r.responsible_nit ?? "—"}</td>
                  <td className={td}>{r.responsible_council ?? "—"}</td>
                  <td className={td}>{r.responsible_name ?? "—"}</td>
                  <td className={td}>{TIPOS_LAUDO[r.kind]}</td>
                </tr>
              ))}
              {!laudos?.length && (
                <tr>
                  <td className={td} colSpan={5}>Cadastre o LTCAT em Higiene ocupacional → Laudos.</td>
                </tr>
              )}
            </tbody>
          </table>
        </Secao>

        <Secao titulo="Seção III · Resultados de monitoração biológica">
          <p className="font-semibold">17. Exames médicos (ASO)</p>
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={th}>Data</th>
                <th className={th}>Natureza</th>
                <th className={th}>Resultado</th>
              </tr>
            </thead>
            <tbody>
              {(asos ?? []).map((a, i) => (
                <tr key={i}>
                  <td className={td}>{dataBR(a.issued_on)}</td>
                  <td className={td}>{TIPOS_ASO[a.kind] ?? a.kind}</td>
                  <td className={td}>{RESULTADOS[a.result]?.texto ?? a.result}</td>
                </tr>
              ))}
              {!asos?.length && (
                <tr>
                  <td className={td} colSpan={3}>Nenhum ASO visível para o seu perfil.</td>
                </tr>
              )}
            </tbody>
          </table>
          <p className="mt-3 font-semibold">18. Responsável pela monitoração biológica</p>
          <p>
            {medicos.length
              ? medicos.map((m) => `${m.physician_name}${m.physician_crm ? ` (CRM ${m.physician_crm})` : ""}`).join("; ")
              : "—"}
          </p>
        </Secao>

        <Secao titulo="Seção IV · Responsáveis pelas informações">
          <p>
            Declaramos, para todos os fins de direito, que as informações prestadas neste documento são verídicas e foram
            transcritas fielmente dos registros administrativos, das demonstrações ambientais e dos programas médicos de
            responsabilidade da empresa.
          </p>
          <div className="mt-8 grid grid-cols-2 gap-6">
            <div>
              <p>19. Data de emissão: {dataBR(h)}</p>
            </div>
            <div className="border-t border-slate-400 pt-1 text-center">
              20. Representante legal da empresa (nome, NIT e assinatura)
            </div>
          </div>
        </Secao>
      </article>
    </div>
  );
}
