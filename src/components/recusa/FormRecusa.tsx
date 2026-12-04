"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { sincronizarRecusas } from "@/components/meu/sincronizarRecusas";
import { apagarRecusa, EVENTO_FILA, guardarRecusa, type RecusaGuardada, recusasGuardadas } from "@/lib/filaOffline";
import { numeroRecusa, SITUACAO_ATIVIDADE, VISIBILIDADE } from "@/lib/recusas";

type Opcao = { id: string; label: string };
type Estado =
  | { fase: "preenchendo" }
  | { fase: "enviando" }
  | { fase: "recebido"; numero?: number; aviso?: string }
  | { fase: "pendente" }
  | { fase: "revisao"; erro: string };

const vazio = {
  activity_description: "",
  location: "",
  condition_reason: "",
  activity_situation: "",
  situation_evidence: "",
  immediate_measure_reported: "",
  executor_contractor_id: "",
  executor_name: "",
  identity_visibility: "",
  sector_id: "",
  front_id: "",
};

/** Recusa de atividade no celular: 4 campos obrigatórios, foto opcional, envio na hora ou pela fila do aparelho. */
export function FormRecusa({
  setores,
  contratadas,
  frentes,
}: {
  setores: Opcao[];
  contratadas: Opcao[];
  frentes: Opcao[];
}) {
  const router = useRouter();
  const [id, setId] = useState(() => crypto.randomUUID());
  const [d, setD] = useState(vazio);
  const [fotos, setFotos] = useState<File[]>([]);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [estado, setEstado] = useState<Estado>({ fase: "preenchendo" });
  const [fila, setFila] = useState<RecusaGuardada[]>([]);

  // Ao abrir e quando a internet volta: envia o que ficou guardado neste aparelho.
  useEffect(() => {
    const contar = () => recusasGuardadas().then(setFila).catch(() => {});
    const enviar = () =>
      sincronizarRecusas()
        .then((r) => {
          if (r.some((x) => x.estado === "recebido")) router.refresh();
        })
        .catch(() => {})
        .finally(contar);
    enviar();
    window.addEventListener("online", enviar);
    window.addEventListener(EVENTO_FILA, contar);
    return () => {
      window.removeEventListener("online", enviar);
      window.removeEventListener(EVENTO_FILA, contar);
    };
  }, [router]);

  const muda = (k: keyof typeof vazio) => (e: { target: { value: string } }) => setD({ ...d, [k]: e.target.value });

  async function registrar() {
    const falta: string[] = [];
    if (!d.activity_description.trim()) falta.push("o que estava sendo feito ou preparado");
    if (!d.location.trim()) falta.push("o local");
    if (!d.condition_reason.trim()) falta.push("a condição que motivou a recusa");
    if (!d.activity_situation) falta.push("a situação da atividade");
    if (d.activity_situation === "paralisada_com_evidencia" && !d.situation_evidence.trim())
      falta.push("a evidência da paralisação");
    if (!d.identity_visibility) falta.push("quem pode ver o seu nome");
    setAvisos(falta);
    if (falta.length) return;

    const payload: Record<string, string> = { id };
    for (const [k, v] of Object.entries(d)) if (v.trim()) payload[k] = v.trim();
    const r: RecusaGuardada = {
      id,
      criado: new Date().toISOString(),
      estado: "pendente",
      payload,
      fotos: fotos.map((f) => [f.slice(0, f.size, f.type), f.name] as [Blob, string]),
    };
    setEstado({ fase: "enviando" });
    try {
      await guardarRecusa(r);
    } catch {
      setEstado({ fase: "revisao", erro: "Não foi possível salvar neste aparelho (memória cheia ou navegador em modo privado)." });
      return;
    }
    const res = (await sincronizarRecusas().catch(() => [])).find((x) => x.id === id);
    if (res?.estado === "recebido") setEstado({ fase: "recebido", numero: res.numero, aviso: res.erro });
    else if (res?.estado === "revisao") setEstado({ fase: "revisao", erro: res.erro ?? "O sistema recusou o envio." });
    else setEstado({ fase: "pendente" });
  }

  function nova() {
    setId(crypto.randomUUID());
    setD(vazio);
    setFotos([]);
    setAvisos([]);
    setEstado({ fase: "preenchendo" });
  }

  const pendentes = fila.filter((f) => f.estado === "pendente" && f.id !== id);
  const revisao = fila.filter((f) => f.estado === "revisao" && f.id !== id);

  return (
    <div className="space-y-3 text-sm">
      {pendentes.length > 0 && (
        <p className="rounded-md border border-sky-300 bg-sky-50 px-3 py-2 text-sky-900">
          {pendentes.length} recusa(s) salva(s) neste aparelho. A equipe ainda não foi avisada: o envio acontece quando
          houver internet, com esta tela aberta.
        </p>
      )}
      {revisao.map((f) => (
        <div key={f.id} className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-red-800">
          <p>Uma recusa guardada precisa de revisão: {f.erro}</p>
          <div className="mt-1 flex gap-4 text-xs">
            <button type="button" className="underline" onClick={() => guardarRecusa({ ...f, estado: "pendente", erro: undefined }).then(() => sincronizarRecusas())}>
              Tentar de novo
            </button>
            <button
              type="button"
              className="underline"
              onClick={() => {
                if (window.confirm("Descartar esta recusa? Ela ainda não chegou ao sistema e será perdida.")) apagarRecusa(f.id);
              }}
            >
              Descartar
            </button>
          </div>
        </div>
      ))}

      {estado.fase === "recebido" ? (
        <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-emerald-900">
          <p className="font-semibold">Recusa registrada{estado.numero ? ` (${numeroRecusa(estado.numero)})` : ""}.</p>
          <p className="mt-1">Ela já aparece na fila da equipe de segurança, que registra a devolutiva. Você acompanha logo abaixo.</p>
          {estado.aviso && <p className="mt-1 text-amber-800">{estado.aviso}</p>}
          <button type="button" onClick={nova} className="mt-3 underline">Registrar outra</button>
        </div>
      ) : estado.fase === "pendente" ? (
        <div className="rounded-xl border border-sky-300 bg-sky-50 p-4 text-sky-900">
          <p className="font-semibold">Salvo neste aparelho. A equipe ainda não foi avisada.</p>
          <p className="mt-1">
            Sem conexão com o sistema agora. O envio acontece sozinho quando a internet voltar, com esta tela aberta. Se
            o risco é imediato, use o canal de emergência.
          </p>
          <button type="button" onClick={nova} className="mt-3 underline">Registrar outra</button>
        </div>
      ) : (
        <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          {estado.fase === "revisao" && (
            <p role="alert" className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-red-800">
              Precisa de revisão: {estado.erro} Corrija e registre de novo.
            </p>
          )}
          <label>
            O que estava sendo feito ou preparado *
            <textarea value={d.activity_description} onChange={muda("activity_description")} rows={2} className="input mt-1" />
          </label>
          <label>
            Local *
            <input value={d.location} onChange={muda("location")} className="input mt-1" placeholder="Ex.: doca 3, correia C-12" />
          </label>
          <label>
            Condição que motivou a recusa *
            <textarea value={d.condition_reason} onChange={muda("condition_reason")} rows={3} className="input mt-1" />
          </label>
          <fieldset>
            <legend>Situação da atividade agora *</legend>
            <div className="mt-1 grid gap-1">
              {Object.entries(SITUACAO_ATIVIDADE).map(([v, l]) => (
                <label key={v} className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-2">
                  <input type="radio" name={`situacao-${id}`} value={v} checked={d.activity_situation === v} onChange={muda("activity_situation")} />
                  {l}
                </label>
              ))}
            </div>
          </fieldset>
          {d.activity_situation === "paralisada_com_evidencia" && (
            <label>
              Evidência da paralisação * <span className="text-xs text-slate-500">(o que mostra que parou e quem informou)</span>
              <input value={d.situation_evidence} onChange={muda("situation_evidence")} className="input mt-1" />
            </label>
          )}
          <fieldset>
            <legend>Quem pode ver o seu nome *</legend>
            <div className="mt-1 grid gap-1">
              {Object.entries(VISIBILIDADE).map(([v, o]) => (
                <label key={v} className="flex items-start gap-2 rounded-md border border-slate-200 px-3 py-2">
                  <input type="radio" className="mt-1" name={`ident-${id}`} value={v} checked={d.identity_visibility === v} onChange={muda("identity_visibility")} />
                  <span>
                    {o.rotulo}
                    <span className="block text-xs text-slate-500">{o.explica}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <details>
            <summary className="cursor-pointer text-emerald-800">Mais detalhes (opcional)</summary>
            <div className="mt-2 grid gap-3">
              <label>
                Medida imediata tomada (como você informa)
                <input value={d.immediate_measure_reported} onChange={muda("immediate_measure_reported")} className="input mt-1" />
              </label>
              {contratadas.length > 0 && (
                <label>
                  Empresa que executa
                  <select value={d.executor_contractor_id} onChange={muda("executor_contractor_id")} className="input mt-1">
                    <option value="">—</option>
                    {contratadas.map((c) => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Empresa que executa (se não está na lista)
                <input value={d.executor_name} onChange={muda("executor_name")} className="input mt-1" />
              </label>
              {setores.length > 0 && (
                <label>
                  Setor
                  <select value={d.sector_id} onChange={muda("sector_id")} className="input mt-1">
                    <option value="">—</option>
                    {setores.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                </label>
              )}
              {frentes.length > 0 && (
                <label>
                  Frente de serviço
                  <select value={d.front_id} onChange={muda("front_id")} className="input mt-1">
                    <option value="">—</option>
                    {frentes.map((f) => (
                      <option key={f.id} value={f.id}>{f.label}</option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Fotos (até 6)
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  multiple
                  onChange={(e) => setFotos(Array.from(e.target.files ?? []).slice(0, 6))}
                  className="mt-1 block w-full text-xs"
                />
              </label>
              {fotos.length > 0 && <p className="text-xs text-slate-500">{fotos.length} foto(s) escolhida(s)</p>}
            </div>
          </details>

          {avisos.length > 0 && (
            <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
              Falta informar: {avisos.join("; ")}.
            </div>
          )}
          <button type="button" onClick={registrar} disabled={estado.fase === "enviando"} className="btn">
            {estado.fase === "enviando" ? "Salvando…" : "Registrar recusa"}
          </button>
        </div>
      )}
    </div>
  );
}
