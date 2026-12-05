"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Props = { fatorId: string | null; voltar: string };

/** Ativa (lê o QR no app autenticador) ou confirma o código de 6 dígitos. */
export function MfaForm({ fatorId, voltar }: Props) {
  const router = useRouter();
  const [novo, setNovo] = useState<{ id: string; qr: string; segredo: string } | null>(null);
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const id = fatorId ?? novo?.id ?? null;

  async function ativar() {
    setErro(null);
    setOcupado(true);
    const supabase = createClient();
    // Tentativas anteriores que não foram confirmadas atrapalham um novo cadastro: saem antes.
    const { data: fatores } = await supabase.auth.mfa.listFactors();
    for (const f of fatores?.all ?? []) {
      if (f.factor_type === "totp" && f.status !== "verified") await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: `EHS One ${Date.now()}` });
    setOcupado(false);
    if (error || !data) {
      setErro(`Não foi possível ativar: ${error?.message ?? "erro desconhecido"}.`);
      return;
    }
    setNovo({ id: data.id, qr: data.totp.qr_code, segredo: data.totp.secret });
  }

  async function confirmar(e: React.FormEvent) {
    e.preventDefault();
    if (!id) return;
    setErro(null);
    setOcupado(true);
    const supabase = createClient();
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: id, code: codigo.trim() });
    setOcupado(false);
    if (error) {
      setErro("Código inválido ou vencido. Confira a hora do celular e digite o código atual do app.");
      return;
    }
    router.replace(voltar);
    router.refresh();
  }

  if (!id) {
    return (
      <div className="mt-6 space-y-3 text-sm">
        <p>
          Instale no celular um app autenticador gratuito (Google Authenticator ou Microsoft Authenticator) e clique em
          Ativar.
        </p>
        <button type="button" onClick={ativar} disabled={ocupado} className="btn w-full">
          {ocupado ? "Preparando…" : "Ativar verificação em duas etapas"}
        </button>
        {erro && <p className="rounded-md bg-red-50 p-3 text-red-700">{erro}</p>}
      </div>
    );
  }

  return (
    <form onSubmit={confirmar} className="mt-6 space-y-4 text-sm">
      {novo && (
        <div className="space-y-2">
          <p>1. No app autenticador, toque em adicionar e leia este QR code:</p>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={novo.qr} alt="QR code para o app autenticador" className="mx-auto h-48 w-48 rounded bg-white p-2" />
          <p className="text-xs text-slate-500">
            Sem câmera? Digite esta chave no app: <code className="break-all">{novo.segredo}</code>
          </p>
          <p>2. Digite o código de 6 dígitos que o app mostra:</p>
        </div>
      )}
      {!novo && <p>Digite o código de 6 dígitos do seu app autenticador.</p>}
      <input
        value={codigo}
        onChange={(e) => setCodigo(e.target.value.replace(/\D/g, "").slice(0, 6))}
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="000000"
        required
        className="input text-center text-lg tracking-widest"
      />
      <button disabled={ocupado || codigo.length !== 6} className="btn w-full">
        {ocupado ? "Conferindo…" : "Confirmar"}
      </button>
      {erro && <p className="rounded-md bg-red-50 p-3 text-red-700">{erro}</p>}
    </form>
  );
}
