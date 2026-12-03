import { qrSvg } from "@/lib/carteirinha";

type Props = { nome: string; empresa: string; cargo?: string | null; setor?: string | null; url: string; contratada?: boolean };

/** Carteirinha no tamanho de cartão (85 × 54 mm na impressão), com QR para conferência. */
export function Carteirinha({ nome, empresa, cargo, setor, url, contratada }: Props) {
  return (
    <div className="flex w-full max-w-sm items-stretch gap-3 overflow-hidden rounded-xl border border-slate-300 bg-white p-3 shadow-sm break-inside-avoid print:h-[54mm] print:w-[85mm] print:shadow-none">
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">{empresa}</p>
        <p className="mt-1 text-base font-bold leading-tight text-slate-900">{nome}</p>
        <p className="mt-0.5 text-xs text-slate-600">{[cargo, setor].filter(Boolean).join(" · ")}</p>
        {contratada && <p className="mt-0.5 text-[10px] font-medium text-amber-700">TERCEIRO</p>}
        <p className="mt-auto pt-2 text-[9px] leading-tight text-slate-500">
          Aponte a câmera para o QR para ver os treinamentos válidos.
        </p>
      </div>
      <div className="w-28 shrink-0 print:w-[30mm]" dangerouslySetInnerHTML={{ __html: qrSvg(url) }} />
    </div>
  );
}
