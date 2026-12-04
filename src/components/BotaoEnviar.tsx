"use client";

import { useFormStatus } from "react-dom";

/** Botão de envio que mostra "Salvando…" e bloqueia o clique repetido enquanto o servidor responde. */
export function BotaoEnviar({ children, className = "btn", pendente = "Salvando…" }: { children: React.ReactNode; className?: string; pendente?: string }) {
  const { pending } = useFormStatus();
  return (
    <button className={`${className} disabled:cursor-wait disabled:opacity-70`} disabled={pending} aria-busy={pending}>
      {pending ? pendente : children}
    </button>
  );
}
