import { cn } from "@/lib/utils";

/** Verde-azulado do logo do EHS One. */
export const COR_MARCA = "#279683";
/** Cinza-azulado escuro do logo. */
export const COR_GRAFITE = "#314452";

/** Símbolo do EHS One: escudo com check dentro dos cantos de enquadramento.
 *  Os cantos usam a cor do texto (ficam claros no tema escuro). */
export function LogoSimbolo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={cn("size-8 shrink-0", className)} aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 19V10a5 5 0 0 1 5-5h9M45 5h9a5 5 0 0 1 5 5v9M5 45v9a5 5 0 0 0 5 5h9M59 45v9a5 5 0 0 1-5 5h-9" />
      </g>
      <path d="M32 12c6 4 11 5 16 5v14c0 11-7 18-16 22-9-4-16-11-16-22V17c5 0 10-1 16-5Z" fill={COR_MARCA} />
      <path d="M32 12v41c9-4 16-11 16-22V17c-5 0-10-1-16-5Z" fill="#000" opacity=".14" />
      <path d="m24 32 6 6 11-13" fill="none" stroke="#fff" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Símbolo + nome "EHS One", com a empresa (ou o slogan) embaixo. */
export function Logo({ sub, className, grande = false }: { sub?: string; className?: string; grande?: boolean }) {
  return (
    <span className={cn("flex items-center gap-2 text-slate-700", className)}>
      <LogoSimbolo className={grande ? "size-12" : undefined} />
      <span className="min-w-0">
        <span className={cn("block font-bold leading-tight tracking-tight", grande ? "text-3xl" : "text-base")}>
          <span style={{ color: COR_MARCA }}>EHS</span> <span className="text-slate-700">One</span>
        </span>
        {sub && <span className={cn("block text-slate-500", grande ? "text-sm" : "max-w-48 truncate text-xs")}>{sub}</span>}
      </span>
    </span>
  );
}
