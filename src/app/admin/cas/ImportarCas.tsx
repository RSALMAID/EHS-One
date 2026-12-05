"use client";

import { useState } from "react";
import { casDoRelatorio } from "@/lib/caepi";
import { createClient } from "@/lib/supabase/client";

const LOTE = 500;

/** Carrega o relatório de CAs do CAEPI (CSV) no catálogo, em lotes, direto do navegador. */
export function ImportarCas() {
  const [estado, setEstado] = useState<"parado" | "lendo" | "enviando" | "pronto" | "erro">("parado");
  const [msg, setMsg] = useState("");
  const [feito, setFeito] = useState(0);
  const [total, setTotal] = useState(0);

  async function carregar(arquivo: File) {
    setEstado("lendo");
    setMsg("Lendo o arquivo…");
    setFeito(0);
    try {
      const cas = casDoRelatorio(await arquivo.text());
      if (!cas.length) throw new Error("Nenhum CA encontrado no arquivo.");
      setTotal(cas.length);
      setEstado("enviando");
      const supabase = createClient();
      for (let i = 0; i < cas.length; i += LOTE) {
        const lote = cas.slice(i, i + LOTE);
        let tentativa = 0;
        for (;;) {
          const { error } = await supabase.rpc("importar_cas", { p_linhas: lote });
          if (!error) break;
          if (++tentativa >= 3) throw new Error(`Parou no CA ${lote[0].ca}: ${error.message}`);
          await new Promise((r) => setTimeout(r, 1500 * tentativa));
        }
        setFeito(Math.min(i + LOTE, cas.length));
      }
      setEstado("pronto");
      setMsg(`${cas.length.toLocaleString("pt-BR")} CAs carregados ou atualizados.`);
    } catch (e) {
      setEstado("erro");
      setMsg(e instanceof Error ? e.message : String(e));
    }
  }

  const ocupado = estado === "lendo" || estado === "enviando";
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <label className="text-sm font-medium">
        Relatório de CAs do CAEPI (.csv, separado por ponto e vírgula)
        <input
          type="file"
          accept=".csv,text/csv"
          disabled={ocupado}
          className="mt-2 block text-sm"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void carregar(f);
          }}
        />
      </label>
      {estado === "enviando" && (
        <div className="mt-4">
          <div className="h-2 w-full overflow-hidden rounded bg-slate-100">
            <div className="h-2 bg-emerald-600" style={{ width: `${total ? (feito / total) * 100 : 0}%` }} />
          </div>
          <p className="mt-1 text-sm text-slate-600">
            Enviando {feito.toLocaleString("pt-BR")} de {total.toLocaleString("pt-BR")} CAs. Não feche esta página.
          </p>
        </div>
      )}
      {msg && estado !== "enviando" && (
        <p className={`mt-3 text-sm ${estado === "erro" ? "text-red-700" : estado === "pronto" ? "text-emerald-800" : "text-slate-600"}`}>
          {msg}
        </p>
      )}
    </div>
  );
}
