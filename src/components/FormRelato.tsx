"use client";

import { useState } from "react";
import { relatarEvento } from "@/app/app/eventos/actions";
import { guardarRelato } from "@/lib/filaOffline";

type Opcao = { id: string; label: string };

/** Formulário de relato, usado na Gestão e no Meu EHS. */
export function FormRelato({
  tipos,
  setores,
  voltar,
  celular,
}: {
  tipos: [string, string][];
  setores: Opcao[];
  voltar: string;
  celular?: boolean;
}) {
  const [agora] = useState(() =>
    new Date().toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 16).replace(" ", "T"),
  );
  const [guardado, setGuardado] = useState(false);
  const [local, setLocal] = useState<{ lat: number; lng: number; precisao: number } | null>(null);
  const [gpsAviso, setGpsAviso] = useState<string | null>(null);

  function marcarLocal() {
    if (!navigator.geolocation) {
      setGpsAviso("Este celular não informa a localização.");
      return;
    }
    setGpsAviso("Buscando a localização…");
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setLocal({ lat: p.coords.latitude, lng: p.coords.longitude, precisao: Math.round(p.coords.accuracy) });
        setGpsAviso(null);
      },
      () => setGpsAviso("Não foi possível pegar a localização. Confira se o GPS está ligado e se o site tem permissão."),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    );
  }

  // No celular, sem internet o relato fica guardado e é enviado quando a conexão voltar.
  async function enviar(formData: FormData) {
    setGuardado(false);
    if (celular && !navigator.onLine) {
      await guardarRelato(formData);
      setGuardado(true);
      return;
    }
    try {
      await relatarEvento(formData);
    } catch (e) {
      if (celular && (e instanceof TypeError || !navigator.onLine)) {
        await guardarRelato(formData);
        setGuardado(true);
        return;
      }
      throw e;
    }
  }

  return (
    <form action={enviar} className={`grid gap-3 rounded-xl border border-slate-200 bg-white shadow-sm p-4 text-sm ${celular ? "" : "sm:grid-cols-2"}`}>
      <input type="hidden" name="voltar" value={voltar} />
      <label className={celular ? "" : "sm:col-span-2"}>
        O que foi
        <select name="tipo" required className="input mt-1">
          {tipos.map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </select>
      </label>
      <label>
        Quando
        <input name="quando" type="datetime-local" defaultValue={agora} className="input mt-1" />
      </label>
      <label>
        Setor
        <select name="setor" className="input mt-1">
          <option value="">—</option>
          {setores.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
      </label>
      <label className={celular ? "" : "sm:col-span-2"}>
        Local exato (opcional)
        <input name="local" className="input mt-1" placeholder="Corredor do almoxarifado, prateleira 3" />
      </label>
      {celular && (
        <div>
          {local ? (
            <p className="flex items-center justify-between gap-2 rounded-md bg-emerald-50 px-3 py-2 text-emerald-900">
              <span>Localização marcada (precisão de {local.precisao} m)</span>
              <button type="button" onClick={() => setLocal(null)} className="text-xs underline">Tirar</button>
            </p>
          ) : (
            <button type="button" onClick={marcarLocal} className="btn-ghost w-full">Marcar minha localização (GPS)</button>
          )}
          {gpsAviso && <p className="mt-1 text-xs text-slate-600">{gpsAviso}</p>}
          {local && (
            <>
              <input type="hidden" name="lat" value={local.lat} />
              <input type="hidden" name="lng" value={local.lng} />
              <input type="hidden" name="precisao" value={local.precisao} />
            </>
          )}
        </div>
      )}
      <label className={celular ? "" : "sm:col-span-2"}>
        O que aconteceu
        <textarea name="descricao" required rows={3} className="input mt-1" />
      </label>
      <label className={celular ? "" : "sm:col-span-2"}>
        O que já foi feito na hora (opcional)
        <input name="imediata" className="input mt-1" placeholder="Área isolada, chefe avisado" />
      </label>
      <label className={celular ? "" : "sm:col-span-2"}>
        Fotos (opcional)
        <input name="fotos" type="file" accept="image/*" multiple className="mt-1 block w-full text-xs file:mr-3 file:min-h-10 file:rounded-md file:border file:border-slate-300 file:bg-white file:px-3 file:py-2 file:text-sm file:font-medium file:text-slate-700" />
      </label>
      {celular && (
        <label className="flex items-center gap-2">
          <input type="checkbox" name="ocultar" /> Não mostrar meu nome para a gestão
        </label>
      )}
      {guardado && (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-amber-900">
          Sem internet: o relato ficou guardado neste celular e será enviado sozinho quando a conexão voltar.
        </p>
      )}
      <div className={celular ? "" : "sm:col-span-2"}>
        <button className={`btn ${celular ? "w-full py-3" : ""}`}>Enviar relato</button>
      </div>
    </form>
  );
}
