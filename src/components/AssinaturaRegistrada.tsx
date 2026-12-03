import type { AssinaturaRegistro } from "@/lib/assinaturas";

const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

/** Assinatura desenhada já gravada: imagem, quem, quando, como e o código de verificação. */
export function AssinaturaRegistrada({ a, compacta = false }: { a: AssinaturaRegistro; compacta?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={a.image} alt={`Assinatura de ${a.signer_name}`} className={`${compacta ? "h-10" : "h-16"} rounded border border-slate-200 bg-[#fff]`} />
      <div className="text-xs">
        <p className="text-emerald-700">
          ✓ assinou {quando(a.signed_at)} · {a.mode === "proprio" ? "no próprio celular" : "presencial"}
        </p>
        <p className="font-mono text-[10px] text-slate-400" title={a.hash}>verificação {a.hash.slice(0, 16)}…</p>
      </div>
    </div>
  );
}
