import type { Metadata } from "next";
import { Pictograma } from "@/components/apr/Pictograma";
import { dataHora, numeroApr, PAPEIS } from "@/lib/apr";
import { EPIS_ESPECIFICOS, PERIGOS, rotuloDe } from "@/lib/aprBlocos";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Consulta de APR · EHS One", robots: { index: false, follow: false } };

type Props = { params: Promise<{ token: string }> };

type PerigoPublico = {
  riscos: string[];
  outro_risco?: string | null;
  controles: string[];
  outro_controle?: string | null;
  descricao?: string | null;
  risco_texto?: string | null;
  controle_texto?: string | null;
};
type Consulta = {
  empresa: string;
  numero: number;
  tarefa: string;
  operacao: string | null;
  setor: string | null;
  local: string | null;
  equipamento: string | null;
  inicio: string | null;
  versao: number;
  finalizada_em: string;
  codigo: string;
  situacao: "vigente" | "nova_versao" | "encerrada" | "cancelada" | "expirada";
  valida_ate?: string | null;
  entregue_em: string | null;
  posto_emergencia: string | null;
  perigos: Record<string, PerigoPublico>;
  epis: { nenhum: boolean; selecionados: string[]; outros: string | null; cadastro?: { nome: string; ca: string | null }[] };
  bloqueio: { precisa: boolean; fonte: string | null; executado: boolean };
  assinaturas: { nome: string | null; papel: string; assinada_em: string }[];
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SITUACAO = {
  vigente: { texto: "Versão vigente", cor: "border-emerald-300 bg-emerald-50 text-emerald-800" },
  nova_versao: {
    texto: "Há uma nova versão em elaboração. Confirme com o responsável antes de executar.",
    cor: "border-amber-300 bg-amber-50 text-amber-800",
  },
  encerrada: { texto: "Tarefa encerrada e entregue", cor: "border-slate-300 bg-slate-100 text-slate-700" },
  cancelada: { texto: "APR cancelada: não vale para executar a tarefa.", cor: "border-red-300 bg-red-50 text-red-800" },
  expirada: { texto: "APR expirada: a validade venceu. Não execute a tarefa com esta APR.", cor: "border-red-300 bg-red-50 text-red-800" },
} as const;

/**
 * Consulta pública da APR pelo QR da folha impressa, sem login. Mostra só a última versão finalizada
 * (retrato congelado) e o mínimo para conferir em campo: nada de CPF, telefone, e-mail ou fotos, e os
 * nomes vêm abreviados. A empresa pode desligar a consulta na folha de impressão da APR.
 */
export default async function ConsultaAprPage({ params }: Props) {
  const { token } = await params;
  const supabase = await createClient();
  const { data } = UUID.test(token) ? await supabase.rpc("apr_public_view", { p_token: token }) : { data: null };
  const c = data as Consulta | null;
  // Registra a consulta no histórico da empresa (0054). Sem o SQL, a função não existe e nada acontece.
  if (c) await supabase.rpc("registrar_consulta_publica", { p_token: token });
  const agora = dataHora(new Date().toISOString());

  return (
    <main className="mx-auto min-h-screen max-w-2xl bg-slate-50 p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">EHS One · consulta de APR</p>
      {!c ? (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-red-800">
          <p className="font-semibold">Consulta indisponível</p>
          <p className="mt-1 text-sm">
            O código não existe, a APR ainda não foi finalizada ou a empresa desligou a consulta pública. Peça a APR ao
            responsável pela atividade.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-sm text-slate-600">{c.empresa}</p>
            <h1 className="text-xl font-bold text-slate-900">
              {numeroApr(c.numero)} · {c.tarefa}
            </h1>
            {c.operacao && <p className="mt-1 text-sm text-slate-700">{c.operacao}</p>}
            <dl className="mt-2 grid gap-x-6 gap-y-1 text-sm text-slate-600 sm:grid-cols-2">
              {c.setor && <div><dt className="inline text-slate-400">Setor: </dt><dd className="inline">{c.setor}</dd></div>}
              {c.local && <div><dt className="inline text-slate-400">Local: </dt><dd className="inline">{c.local}</dd></div>}
              {c.equipamento && <div><dt className="inline text-slate-400">Equipamento: </dt><dd className="inline">{c.equipamento}</dd></div>}
              {c.inicio && <div><dt className="inline text-slate-400">Início: </dt><dd className="inline">{dataHora(c.inicio)}</dd></div>}
              {c.posto_emergencia && (
                <div><dt className="inline text-slate-400">Posto de emergência: </dt><dd className="inline">{c.posto_emergencia}</dd></div>
              )}
            </dl>
          </div>

          <div className={`mt-3 rounded-xl border p-4 ${SITUACAO[c.situacao].cor}`}>
            <p className="font-semibold">{SITUACAO[c.situacao].texto}</p>
            <p className="mt-1 text-sm">
              Versão R{c.versao} finalizada em {dataHora(c.finalizada_em)} · código de verificação {c.codigo}
              {c.entregue_em ? ` · entregue em ${dataHora(c.entregue_em)}` : ""}
              {c.valida_ate && c.situacao === "vigente" ? ` · válida até ${dataHora(c.valida_ate)}` : ""}
            </p>
          </div>

          <section className="mt-3 rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="font-semibold text-slate-900">Perigos e controles</h2>
            <ul className="mt-2 space-y-3">
              {PERIGOS.filter((p) => c.perigos[p.id]).map((p) => {
                const v = c.perigos[p.id];
                const riscos = p.livre ? [v.risco_texto] : [...v.riscos.map((r) => rotuloDe(p.riscos, r)), v.outro_risco];
                const controles = p.livre ? [v.controle_texto] : [...v.controles.map((r) => rotuloDe(p.controles, r)), v.outro_controle];
                return (
                  <li key={p.id} className="flex gap-3">
                    <Pictograma id={p.icone} tamanho="size-9" />
                    <div className="min-w-0 text-sm">
                      <p className="font-medium text-slate-900">{p.livre && v.descricao ? v.descricao : p.nome}</p>
                      <p className="text-slate-600">Riscos: {riscos.filter(Boolean).join("; ") || "—"}</p>
                      <p className="text-slate-600">Controles: {controles.filter(Boolean).join("; ") || "—"}</p>
                    </div>
                  </li>
                );
              })}
              {!Object.keys(c.perigos).length && <li className="text-sm text-slate-500">Nenhum perigo marcado.</li>}
            </ul>
          </section>

          <section className="mt-3 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
              <h2 className="font-semibold text-slate-900">EPI específico</h2>
              <p className="mt-1 text-slate-700">
                {c.epis.nenhum
                  ? "Não requer além do EPI básico."
                  : [
                      ...(c.epis.cadastro ?? []).map((e) => (e.ca ? `${e.nome} (CA ${e.ca})` : e.nome)),
                      ...c.epis.selecionados.map((e) => rotuloDe(EPIS_ESPECIFICOS, e)),
                      c.epis.outros,
                    ].filter(Boolean).join("; ") || "—"}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
              <h2 className="font-semibold text-slate-900">Bloqueio de energias</h2>
              <p className="mt-1 text-slate-700">
                {!c.bloqueio.precisa
                  ? "Não precisa de bloqueio."
                  : `${c.bloqueio.fonte ?? "Energia"}: ${c.bloqueio.executado ? "bloqueio executado" : "bloqueio NÃO executado"}`}
              </p>
            </div>
          </section>

          <section className="mt-3 rounded-xl border border-slate-200 bg-white p-4 text-sm">
            <h2 className="font-semibold text-slate-900">Assinaturas desta versão</h2>
            <ul className="mt-2 divide-y divide-slate-100">
              {c.assinaturas.map((s, i) => (
                <li key={i} className="flex flex-wrap justify-between gap-2 py-1.5">
                  <span>
                    <span className="font-medium text-slate-900">{s.nome ?? "—"}</span>
                    <span className="text-slate-500"> · {PAPEIS[s.papel] ?? s.papel}</span>
                  </span>
                  <span className="text-slate-500">{dataHora(s.assinada_em)}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      <p className="mt-4 text-xs text-slate-500">
        Consultado em {agora}. Vale sempre a versão do sistema. Esta página mostra só o necessário para conferência em
        campo, sem dados pessoais.
      </p>
    </main>
  );
}
