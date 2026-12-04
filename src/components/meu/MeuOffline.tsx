"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { enviarRelatoGuardado } from "@/app/app/eventos/actions";
import {
  apagarChecklist,
  apagarRelato,
  type ChecklistGuardado,
  checklistsGuardados,
  EVENTO_FILA,
  guardarChecklist,
  paraFormData,
  relatosGuardados,
} from "@/lib/filaOffline";
import { sincronizarChecklists } from "./sincronizarChecklists";
import { sincronizarRecusas } from "./sincronizarRecusas";

/** Registra o modo sem internet do Meu EHS, mostra o aviso e envia relatos e checklists guardados. */
export function MeuOffline() {
  const router = useRouter();
  const [online, setOnline] = useState(true);
  const [pendentes, setPendentes] = useState(0);
  const [enviados, setEnviados] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [checklists, setChecklists] = useState<ChecklistGuardado[]>([]);
  const [recebidos, setRecebidos] = useState(0);
  const [versao, setVersao] = useState(0);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});

    let enviando = false;
    const contar = () => {
      relatosGuardados().then((l) => setPendentes(l.length)).catch(() => {});
      checklistsGuardados().then(setChecklists).catch(() => {});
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
        const rec = await sincronizarRecusas();
        if (rec.some((r) => r.estado === "recebido")) router.refresh();
        const chk = await sincronizarChecklists();
        const ok = chk.filter((r) => r.estado === "recebido").length;
        if (ok) {
          setRecebidos((v) => v + ok);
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
  }, [router, versao]);

  const pendChk = checklists.filter((c) => c.estado === "pendente");
  const revisao = checklists.filter((c) => c.estado === "revisao");
  if (online && !pendentes && !enviados && !erro && !checklists.length && !recebidos) return null;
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
      {pendChk.length > 0 && (
        <p className="rounded-md border border-sky-300 bg-sky-50 px-3 py-2 text-sky-900">
          {pendChk.length} checklist(s) salvo(s) neste celular, pendente(s) de envio.
        </p>
      )}
      {recebidos > 0 && (
        <p className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2 text-emerald-800">
          {recebidos} checklist(s) recebido(s) pelo sistema.
        </p>
      )}
      {revisao.map((c) => (
        <div key={c.id} className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-red-800">
          <p>
            Checklist “{c.modelo}” de {new Date(c.criado).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}{" "}
            precisa de revisão: {c.erro}
          </p>
          <div className="mt-1 flex gap-4 text-xs">
            <button
              type="button"
              className="underline"
              onClick={() => guardarChecklist({ ...c, estado: "pendente", erro: undefined }).then(() => setVersao((v) => v + 1))}
            >
              Tentar de novo
            </button>
            <button
              type="button"
              className="underline"
              onClick={() => {
                if (window.confirm("Descartar este checklist? Ele ainda não chegou ao sistema e será perdido.")) apagarChecklist(c.id);
              }}
            >
              Descartar
            </button>
          </div>
        </div>
      ))}
      {erro && <p className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-red-800">{erro}</p>}
    </div>
  );
}
