"use client";

import { enviarChecklistGuardado } from "@/app/app/inspecoes/actions";
import { apagarChecklist, checklistParaFormData, checklistsGuardados, guardarChecklist } from "@/lib/filaOffline";

export type ResultadoEnvio = { id: string; estado: "recebido" | "pendente" | "revisao"; erro?: string; desvios?: number };

let emAndamento: Promise<ResultadoEnvio[]> | null = null;

/**
 * Envia os checklists guardados neste aparelho. Só apaga da fila depois que o banco confirmou.
 * Sem conexão: continua pendente. Recusado pelo banco: fica marcado "precisa de revisão".
 */
export function sincronizarChecklists(): Promise<ResultadoEnvio[]> {
  if (emAndamento) return emAndamento;
  emAndamento = (async () => {
    const resultados: ResultadoEnvio[] = [];
    if (!navigator.onLine) return resultados;
    for (const c of await checklistsGuardados()) {
      if (c.estado === "revisao") continue;
      try {
        const r = await enviarChecklistGuardado(checklistParaFormData(c));
        if (r.ok) {
          await apagarChecklist(c.id);
          resultados.push({ id: c.id, estado: "recebido", desvios: r.desvios });
        } else if (r.revisao) {
          await guardarChecklist({ ...c, estado: "revisao", erro: r.erro });
          resultados.push({ id: c.id, estado: "revisao", erro: r.erro });
        } else {
          resultados.push({ id: c.id, estado: "pendente", erro: r.erro });
        }
      } catch {
        // Sem conexão de verdade: fica para a próxima.
        resultados.push({ id: c.id, estado: "pendente" });
      }
    }
    return resultados;
  })().finally(() => {
    emAndamento = null;
  });
  return emAndamento;
}
