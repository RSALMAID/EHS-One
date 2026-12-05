import Link from "next/link";
import { notFound } from "next/navigation";
import { consultaPublicaApr } from "@/app/app/apr/actions";
import { BotaoImprimir } from "@/components/BotaoImprimir";
import { Erro } from "@/components/Erro";
import { dataHora, numeroApr, PAPEIS, STATUS_APR } from "@/lib/apr";
import { origemDoSite, qrSvg } from "@/lib/qr";
import { dataBR } from "@/lib/datas";
import { urlLogo } from "@/lib/logo";
import { requireOrg } from "@/lib/org";
import { NivelFaixa } from "@/components/MatrizRisco";
import { lerFluxoApr, matrizDaApr } from "@/lib/aprFluxo";
import { createClient } from "@/lib/supabase/server";
import type { Blocos } from "@/lib/aprBlocos";
import { ResumoBlocos } from "./AprMontar";

/** Folha da APR para imprimir ou salvar em PDF (pelo navegador), com logo, revisão, código de verificação e QR de consulta. */
export async function AprImpressao({ id, base, erro }: { id: string; base: "/app" | "/meu"; erro?: string }) {
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ data: apr }, { data: etapas }, { data: assinaturas }, { data: pessoas }, { data: revs }, { data: empresa }] = await Promise.all([
    supabase
      .from("aprs")
      .select("id, number, title, location, planned_on, description, status, equipment_tag, window_start, window_end, simultaneous_activities, interfaces, revision, blocos, sectors(name), contractors(name)")
      .eq("id", id)
      .maybeSingle(),
    supabase.from("apr_steps").select("id, step, hazard, harm, level, controls, additional_controls, residual_level, stop_condition").eq("apr_id", id).order("position"),
    supabase.from("task_signatures").select("id, worker_id, role, signed_at").eq("apr_id", id).order("created_at"),
    supabase.rpc("worker_directory", { p_org: org.id }),
    supabase.from("apr_revisions").select("revision, approved_at, hash").eq("apr_id", id).order("revision", { ascending: false }).limit(1),
    supabase.from("organizations").select("name").eq("id", org.id).single(),
  ]);
  if (!apr) notFound();
  const logo = await urlLogo(supabase, org.id);
  const matriz = await matrizDaApr(supabase, org.id, (await lerFluxoApr(supabase, [id])).get(id)?.matrix_size ?? 5);
  const site = await origemDoSite();
  // Consulta pública pelo QR (SQL 0048). Sem o SQL, o QR continua levando à APR com login.
  const [linkRes, { data: podeEditar }, { data: podeFinalizar }] = await Promise.all([
    supabase.rpc("apr_public_link", { p_id: id }),
    supabase.rpc("can_edit_apr", { p: id }),
    supabase.rpc("can_finalize_apr", { p_id: id }),
  ]);
  const link = linkRes.error ? null : ((linkRes.data ?? [])[0] as { token: string; enabled: boolean } | undefined) ?? null;
  const podeLigar = !!link && (podeEditar === true || podeFinalizar === true);
  const nome = new Map<string, string>(((pessoas ?? []) as { id: string; full_name: string }[]).map((p) => [p.id, p.full_name]));
  const rev = revs?.[0];
  const vigente = ["aprovada", "em_execucao", "encerrada", "expirada"].includes(apr.status) && !!rev;
  const setor = (apr.sectors as unknown as { name: string } | null)?.name;
  const publica = !!link?.enabled && vigente;
  const consulta = publica ? `${site}/consulta/apr/${link!.token}` : `${site}/meu/apr/${id}`;
  const exec = (apr.contractors as unknown as { name: string } | null)?.name;

  return (
    <div className="mx-auto max-w-[210mm]">
      <div className="mb-3 flex items-center justify-between print:hidden">
        <Link href={`${base}/apr/${id}`} className="text-sm text-emerald-700 underline">← Voltar para a APR</Link>
        <BotaoImprimir />
      </div>
      <div className="print:hidden">
        <Erro mensagem={erro} />
      </div>
      {link && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm print:hidden">
          <p className="text-slate-700">
            <strong>Consulta pública pelo QR:</strong>{" "}
            {link.enabled
              ? vigente
                ? "ligada. Quem ler o QR vê a última versão finalizada, sem login e sem dados pessoais."
                : "ligada, mas só aparece depois que a APR for finalizada. Até lá o QR pede login."
              : "desligada. O QR leva à APR no sistema, com login."}
          </p>
          {podeLigar && (
            <form action={consultaPublicaApr}>
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="base" value={base} />
              <input type="hidden" name="ligar" value={link.enabled ? "nao" : "sim"} />
              <button className="btn-ghost">{link.enabled ? "Desligar consulta pública" : "Ligar consulta pública"}</button>
            </form>
          )}
        </div>
      )}
      <article className="relative rounded-lg border border-slate-300 bg-white p-6 text-[13px] leading-snug text-slate-900 print:border-0 print:p-0">
        {!vigente && (
          <p className="pointer-events-none absolute right-6 top-24 -rotate-6 rounded border-4 border-red-300 px-3 py-1 text-xl font-black uppercase text-red-300 print:right-0">
            Sem aprovação vigente
          </p>
        )}
        <header className="flex items-center justify-between gap-4 border-b-4 border-[#279683] pb-3">
          <div className="flex items-center gap-3">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={logo} alt="Logo" className="max-h-14 max-w-40 object-contain" />
            ) : (
              <span className="text-base font-bold">{empresa?.name}</span>
            )}
          </div>
          <div className="text-right">
            <p className="text-lg font-bold">Análise Prévia de Riscos</p>
            <p className="text-sm">{numeroApr(apr.number)} · {apr.revision ? `Revisão R${apr.revision}` : "sem revisão aprovada"} · {STATUS_APR[apr.status]}</p>
          </div>
        </header>

        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-1">
          <div className="col-span-2"><dt className="inline text-slate-500">Tarefa: </dt><dd className="inline font-semibold">{apr.title}</dd></div>
          <div><dt className="inline text-slate-500">Elaboração: </dt><dd className="inline">{dataBR(apr.planned_on)}</dd></div>
          <div><dt className="inline text-slate-500">Início da vigência: </dt><dd className="inline">{apr.window_start ? dataHora(apr.window_start) : "não informada"}</dd></div>
          <div><dt className="inline text-slate-500">Área: </dt><dd className="inline">{setor ?? "—"}</dd></div>
          <div><dt className="inline text-slate-500">Local: </dt><dd className="inline">{apr.location ?? "—"}</dd></div>
          <div><dt className="inline text-slate-500">Equipamento: </dt><dd className="inline">{apr.equipment_tag ?? "—"}</dd></div>
          <div><dt className="inline text-slate-500">Executante: </dt><dd className="inline">{exec ?? "Própria empresa"}</dd></div>
          {apr.description && <div className="col-span-2"><dt className="inline text-slate-500">Descrição: </dt><dd className="inline">{apr.description}</dd></div>}
          {apr.simultaneous_activities && <div className="col-span-2"><dt className="inline text-slate-500">Atividades simultâneas: </dt><dd className="inline">{apr.simultaneous_activities}</dd></div>}
          {apr.interfaces && <div className="col-span-2"><dt className="inline text-slate-500">Interfaces: </dt><dd className="inline">{apr.interfaces}</dd></div>}
        </dl>

        <h2 className="mt-4 border-b border-slate-300 pb-1 font-semibold">Perigos e preparo</h2>
        <div className="mt-2"><ResumoBlocos blocos={(apr.blocos ?? {}) as Blocos} /></div>

        <h2 className="mt-4 border-b border-slate-300 pb-1 font-semibold">Etapas, perigos e controles</h2>
        <table className="mt-2 w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100 text-left">
              <th className="border border-slate-300 p-1">Etapa</th>
              <th className="border border-slate-300 p-1">Perigo e dano</th>
              <th className="border border-slate-300 p-1">Risco</th>
              <th className="border border-slate-300 p-1">Controles</th>
              <th className="border border-slate-300 p-1">Residual</th>
            </tr>
          </thead>
          <tbody>
            {(etapas ?? []).map((e, i) => (
              <tr key={e.id} className="align-top">
                <td className="border border-slate-300 p-1">{i + 1}. {e.step}</td>
                <td className="border border-slate-300 p-1">{e.hazard}{e.harm ? ` — ${e.harm}` : ""}</td>
                <td className="border border-slate-300 p-1"><NivelFaixa matriz={matriz} nivel={e.level} /></td>
                <td className="border border-slate-300 p-1">
                  {e.controls}
                  {e.additional_controls ? ` · Adicionais: ${e.additional_controls}` : ""}
                  {e.stop_condition ? ` · Parar se: ${e.stop_condition}` : ""}
                </td>
                <td className="border border-slate-300 p-1">{e.residual_level != null ? <NivelFaixa matriz={matriz} nivel={e.residual_level} /> : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2 className="mt-4 border-b border-slate-300 pb-1 font-semibold">Equipe e assinaturas</h2>
        <table className="mt-2 w-full border-collapse text-xs">
          <thead>
            <tr className="bg-slate-100 text-left">
              <th className="border border-slate-300 p-1">Nome</th>
              <th className="border border-slate-300 p-1">Papel</th>
              <th className="border border-slate-300 p-1">Assinatura registrada</th>
            </tr>
          </thead>
          <tbody>
            {(assinaturas ?? []).map((s) => (
              <tr key={s.id}>
                <td className="border border-slate-300 p-1">{nome.get(s.worker_id) ?? "—"}</td>
                <td className="border border-slate-300 p-1">{PAPEIS[s.role] ?? s.role}</td>
                <td className="h-7 border border-slate-300 p-1">{s.signed_at ? dataHora(s.signed_at) : ""}</td>
              </tr>
            ))}
            {!assinaturas?.length && (
              <tr><td colSpan={3} className="border border-slate-300 p-2 text-slate-500">Nenhum participante incluído.</td></tr>
            )}
          </tbody>
        </table>

        <footer className="mt-5 flex items-center gap-4 border-t border-slate-300 pt-3">
          <div className="size-24 shrink-0" dangerouslySetInnerHTML={{ __html: qrSvg(consulta) }} />
          <div className="text-xs text-slate-600">
            <p className="font-semibold text-slate-800">Consulta e conferência</p>
            <p>
              {publica
                ? "Leia o QR com o celular para conferir a última versão finalizada desta APR, sem login. Vale sempre a versão do sistema."
                : "Leia o QR com o celular e entre no EHS One para ver a versão vigente desta APR. Vale sempre a versão do sistema."}
            </p>
            {vigente && rev ? (
              <p className="mt-1">Revisão R{rev.revision} aprovada em {dataHora(rev.approved_at)} · código de verificação {rev.hash.slice(0, 16)}</p>
            ) : (
              <p className="mt-1">Esta APR ainda não tem revisão aprovada: não vale para execução.</p>
            )}
            <p>Impressa em {dataHora(new Date().toISOString())}. Critérios de risco requerem validação local.</p>
          </div>
        </footer>
      </article>
    </div>
  );
}
