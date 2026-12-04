"use client";

import { enviarRecusa } from "@/app/app/recusas/actions";
import { apagarRecusa, guardarRecusa, recusaParaFormData, recusasGuardadas } from "@/lib/filaOffline";

export type ResultadoRecusa = { id: string; estado: "recebido" | "pendente" | "revisao"; erro?: string; numero?: number };

let emAndamento: Promise<ResultadoRecusa[]> | null = null;

/** Envia as recusas guardadas neste aparelho. Só apaga da fila depois que o banco confirmou. */
export function sincronizarRecusas(): Promise<ResultadoRecusa[]> {
  if (emAndamento) return emAndamento;
  emAndamento = (async () => {
    const resultados: ResultadoRecusa[] = [];
    if (!navigator.onLine) return resultados;
    for (const r of await recusasGuardadas()) {
      if (r.estado === "revisao") continue;
      try {
        const res = await enviarRecusa(recusaParaFormData(r));
        if (res.ok) {
          await apagarRecusa(r.id);
          resultados.push({ id: r.id, estado: "recebido", numero: res.numero, erro: res.erro });
        } else if (res.revisao) {
          await guardarRecusa({ ...r, estado: "revisao", erro: res.erro });
          resultados.push({ id: r.id, estado: "revisao", erro: res.erro });
        } else {
          resultados.push({ id: r.id, estado: "pendente", erro: res.erro });
        }
      } catch {
        resultados.push({ id: r.id, estado: "pendente" });
      }
    }
    return resultados;
  })().finally(() => {
    emAndamento = null;
  });
  return emAndamento;
}
