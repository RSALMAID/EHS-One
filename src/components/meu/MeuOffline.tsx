"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { enviarRelatoGuardado } from "@/app/app/eventos/actions";
import { apagarRelato, EVENTO_FILA, paraFormData, relatosGuardados } from "@/lib/filaOffline";

/** Registra o modo sem internet do Meu EHS, mostra o aviso e envia os relatos guardados. */
export function MeuOffline() {
  const router = useRouter();
  const [online, setOnline] = useState(true);
  const [pendentes, setPendentes] = useState(0);
  const [enviados, setEnviados] = useState(0);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});

    let enviando = false;
    const contar = () => {
      relatosGuardados().then((l) => setPendentes(l.length)).catch(() => {});
    };
    const sincronizar = async () => {
      if (enviando || !navigator.onLine) return;
      enviando = true;
      try {
        let n = 0;
        for (const r of await relatosGuardados()) {
          const res = await enviarRelatoGuardado(paraFormData(r));
          if (res.ok) {
            await apagarRelato(r.id!);
            n++;
            if (res.erro) setErro(`Relato enviado, mas uma foto não subiu: ${res.erro}`);
          } else {
            setErro(res.erro ?? "Não foi possível enviar um relato guardado.");
            break;
          }
        }
        if (n) {
          setEnviados((v) => v + n);
          router.refresh();
        }
      } catch {
        // Ainda sem conexão de verdade: tenta de novo quando o aparelho avisar que voltou.
      } finally {
        enviando = false;
        contar();
      }
    };
    const mudou = () => {
      setOnline(navigator.onLine);
      sincronizar();
    };

    setOnline(navigator.onLine);
    contar();
    sincronizar();
    window.addEventListener("online", mudou);
    window.addEventListener("offline", mudou);
    window.addEventListener(EVENTO_FILA, contar);
    return () => {
      window.removeEventListener("online", mudou);
      window.removeEventListener("offline", mudou);
      window.removeEventListener(EVENTO_FILA, contar);
    };
  }, [router]);

  if (online && !pendentes && !enviados && !erro) return null;
  return (
    <div className="mb-3 space-y-2 text-sm">
      {!online && (
        <p className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
          Sem internet. Você está vendo a última versão salva destas telas.
        </p>
      )}
      {pendentes > 0 && (
        <p className="rounded-md border border-sky-300 bg-sky-50 px-3 py-2 text-sky-900">
          {pendentes} relato(s) guardado(s) neste celular, esperando internet para enviar.
        </p>
      )}
      {enviados > 0 && (
        <p className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-emerald-800">
          {enviados} relato(s) guardado(s) foram enviados.
        </p>
      )}
      {erro && <p className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-red-800">{erro}</p>}
    </div>
  );
}
