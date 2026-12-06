"use client";

import Link from "next/link";
import { useState } from "react";
import { sincronizarChecklists } from "@/components/meu/sincronizarChecklists";
import { type ChecklistGuardado, guardarChecklist, type RespostaCampo } from "@/lib/filaOffline";

type Item = { id: string; position: number; question: string; allow_na: boolean; critical: boolean; photo_required: boolean };
type Opcao = { id: string; label: string };
type Resp = { answer?: RespostaCampo["answer"]; comment: string; na_reason: string; foto?: File };
type Estado =
  | { fase: "preenchendo" }
  | { fase: "enviando" }
  | { fase: "recebido"; desvios: number }
  | { fase: "pendente" }
  | { fase: "revisao"; erro: string };

const BOTOES: { v: RespostaCampo["answer"]; rotulo: string; ativo: string }[] = [
  { v: "sim", rotulo: "Sim", ativo: "border-emerald-700 bg-emerald-700 text-white" },
  { v: "nao", rotulo: "Não", ativo: "border-red-700 bg-red-700 text-white" },
  { v: "na", rotulo: "N/A", ativo: "border-slate-600 bg-slate-600 text-white" },
];

function agoraBR() {
  const d = new Date();
  return {
    data: d.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }),
    hora: d.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }),
  };
}

/** Mesmas regras que o banco confere ao concluir (o banco continua sendo quem decide). */
function pendencias(itens: Item[], r: Record<string, Resp>) {
  const falta: string[] = [];
  for (const it of itens) {
    const x = r[it.id];
    if (!x?.answer) falta.push(`item ${it.position}: sem resposta`);
    else if (x.answer === "na" && !x.na_reason.trim()) falta.push(`item ${it.position}: justifique o N/A`);
    else if (x.answer === "nao" && !x.comment.trim()) falta.push(`item ${it.position}: descreva a condição observada`);
    else if (x.answer === "nao" && it.photo_required && !x.foto) falta.push(`item ${it.position}: foto obrigatória`);
  }
  return falta;
}

/** Checklist de campo: um item por cartão, Sim/Não/N/A, foto pela câmera, funciona sem internet. */
export function ChecklistCampo({
  modelo,
  itens,
  setores,
  inspetor,
  empresa,
}: {
  modelo: { id: string; nome: string; equipamento: string | null };
  itens: Item[];
  setores: Opcao[];
  inspetor?: string;
  empresa?: string;
}) {
  // O id nasce no aparelho e vai junto ao banco: reenviar o mesmo checklist não cria outro.
  const [id] = useState(() => crypto.randomUUID());
  const [inicio] = useState(agoraBR);
  const [resp, setResp] = useState<Record<string, Resp>>({});
  const [cab, setCab] = useState({ tag: "", setor: "", local: "", inspetor: inspetor ?? "", documento: "", obs: "" });
  const [avisos, setAvisos] = useState<string[]>([]);
  const [estado, setEstado] = useState<Estado>({ fase: "preenchendo" });

  const muda = (item: string, d: Partial<Resp>) =>
    setResp((r) => ({ ...r, [item]: { ...(r[item] ?? { comment: "", na_reason: "" }), ...d } }));
  const respondidos = itens.filter((it) => resp[it.id]?.answer).length;

  async function concluir() {
    const falta = pendencias(itens, resp);
    if (modelo.equipamento && !cab.tag.trim()) falta.unshift("informe a TAG do equipamento");
    if (!cab.inspetor.trim()) falta.unshift("informe o nome do inspetor");
    setAvisos(falta);
    if (falta.length) return;

    const c: ChecklistGuardado = {
      id,
      criado: new Date().toISOString(),
      modelo: modelo.nome,
      estado: "pendente",
      payload: {
        id,
        template_id: modelo.id,
        sector_id: cab.setor || undefined,
        location: cab.local || undefined,
        equipment_tag: cab.tag || undefined,
        inspected_on: inicio.data,
        inspected_at: inicio.hora,
        inspector: cab.inspetor,
        inspector_document: cab.documento || undefined,
        company_name: empresa,
        notes: cab.obs || undefined,
        answers: itens.map((it) => {
          const x = resp[it.id]!;
          return {
            item_id: it.id,
            answer: x.answer!,
            comment: x.comment.trim() || undefined,
            na_reason: x.answer === "na" ? x.na_reason.trim() : undefined,
          };
        }),
      },
      fotos: itens
        .filter((it) => resp[it.id]?.answer === "nao" && resp[it.id]?.foto)
        .map((it) => {
          const f = resp[it.id]!.foto!;
          return [it.id, f.slice(0, f.size, f.type), f.name] as [string, Blob, string];
        }),
    };
    setEstado({ fase: "enviando" });
    try {
      await guardarChecklist(c);
    } catch {
      setEstado({ fase: "revisao", erro: "Não foi possível salvar neste aparelho (memória cheia ou navegador em modo privado)." });
      return;
    }
    const r = (await sincronizarChecklists().catch(() => [])).find((x) => x.id === id);
    if (r?.estado === "recebido") setEstado({ fase: "recebido", desvios: r.desvios ?? 0 });
    else if (r?.estado === "revisao") setEstado({ fase: "revisao", erro: r.erro ?? "O sistema recusou o envio." });
    else setEstado({ fase: "pendente" });
  }

  if (estado.fase === "recebido") {
    return (
      <div className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-900">
        <p className="font-semibold">Recebido pelo sistema.</p>
        <p className="mt-1">
          {estado.desvios
            ? `${estado.desvios} item(ns) com “Não” viraram desvios para a equipe de segurança validar.`
            : "Nenhum item com “Não”."}
        </p>
        <Link href={`/meu/inspecoes/${id}`} className="mt-3 inline-block underline">Ver o checklist</Link>
      </div>
    );
  }
  if (estado.fase === "pendente") {
    return (
      <div className="mt-4 rounded-xl border border-sky-300 bg-sky-50 p-4 text-sm text-sky-900">
        <p className="font-semibold">Salvo neste aparelho. Pendente de envio.</p>
        <p className="mt-1">
          Sem conexão com o sistema agora. O envio acontece sozinho quando a internet voltar, com o Meu EHS aberto. Não
          apague os dados do navegador antes disso.
        </p>
        <Link href="/meu/inspecoes" className="mt-3 inline-block underline">Voltar aos checklists</Link>
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-3 text-sm">
      {estado.fase === "revisao" && (
        <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-red-800">
          Precisa de revisão: {estado.erro} Corrija abaixo e conclua de novo.
        </p>
      )}

      <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <p className="text-xs text-slate-500">
          Início: {inicio.data.split("-").reverse().join("/")} às {inicio.hora}
        </p>
        <label>
          TAG do equipamento{modelo.equipamento ? " (obrigatória)" : " (se houver)"}
          <input value={cab.tag} onChange={(e) => setCab({ ...cab, tag: e.target.value })} className="input mt-1" />
        </label>
        <label>
          Setor (opcional)
          <select value={cab.setor} onChange={(e) => setCab({ ...cab, setor: e.target.value })} className="input mt-1">
            <option value="">—</option>
            {setores.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </label>
        <label>
          Local exato (opcional)
          <input value={cab.local} onChange={(e) => setCab({ ...cab, local: e.target.value })} className="input mt-1" />
        </label>
        <label>
          Inspetor
          <input value={cab.inspetor} onChange={(e) => setCab({ ...cab, inspetor: e.target.value })} className="input mt-1" />
        </label>
        <label>
          Matrícula ou documento (opcional)
          <input value={cab.documento} onChange={(e) => setCab({ ...cab, documento: e.target.value })} className="input mt-1" />
        </label>
      </section>

      <ol className="space-y-3">
        {itens.map((it) => {
          const x = resp[it.id];
          return (
            <li key={it.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <p className="font-medium">
                {it.position}. {it.question}
              </p>
              {(it.critical || it.photo_required) && (
                <p className="mt-1 flex flex-wrap gap-2 text-[11px]">
                  {it.critical && <span className="rounded bg-red-100 px-1.5 py-0.5 font-medium text-red-800">crítico</span>}
                  {it.photo_required && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">foto no “Não”</span>}
                </p>
              )}
              <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label={`Resposta do item ${it.position}`}>
                {BOTOES.filter((b) => b.v !== "na" || it.allow_na).map((b) => (
                  <button
                    key={b.v}
                    type="button"
                    role="radio"
                    aria-checked={x?.answer === b.v}
                    onClick={() => muda(it.id, { answer: b.v })}
                    className={`min-h-12 rounded-lg border text-base font-semibold ${
                      x?.answer === b.v ? b.ativo : "border-slate-300 bg-white text-slate-700"
                    }`}
                  >
                    {b.rotulo}
                  </button>
                ))}
              </div>
              {x?.answer === "nao" && (
                <>
                  <label className="mt-3 block">
                    Condição observada (obrigatória)
                    <textarea
                      value={x.comment}
                      onChange={(e) => muda(it.id, { comment: e.target.value })}
                      rows={2}
                      className="input mt-1"
                    />
                  </label>
                  <label className="mt-2 block">
                    Foto{it.photo_required ? " (obrigatória)" : " (opcional)"}
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      onChange={(e) => muda(it.id, { foto: e.target.files?.[0] })}
                      className="mt-1 block w-full text-xs file:mr-3 file:min-h-10 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700"
                    />
                  </label>
                  {x.foto && <p className="mt-1 text-xs text-slate-500">Foto: {x.foto.name}</p>}
                </>
              )}
              {x?.answer === "na" && (
                <label className="mt-3 block">
                  Por que não se aplica? (obrigatório)
                  <input value={x.na_reason} onChange={(e) => muda(it.id, { na_reason: e.target.value })} className="input mt-1" />
                </label>
              )}
            </li>
          );
        })}
      </ol>

      <label className="block rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        Observações gerais (opcional)
        <textarea value={cab.obs} onChange={(e) => setCab({ ...cab, obs: e.target.value })} rows={2} className="input mt-1" />
      </label>

      {avisos.length > 0 && (
        <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
          <p className="font-medium">Antes de concluir:</p>
          <ul className="mt-1 list-disc pl-5">
            {avisos.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
        <span className="text-xs text-slate-500">
          {respondidos}/{itens.length} respondidos
        </span>
        <button type="button" onClick={concluir} disabled={estado.fase === "enviando"} className="btn ml-auto">
          {estado.fase === "enviando" ? "Salvando…" : "Concluir checklist"}
        </button>
      </div>
    </div>
  );
}
