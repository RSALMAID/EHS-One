/** Aparece na hora do clique, enquanto o servidor monta a próxima tela. */
export function Carregando() {
  return (
    <div role="status" aria-live="polite" className="space-y-4 py-2">
      <div className="fixed inset-x-0 top-0 z-50 h-1 overflow-hidden bg-emerald-100">
        <div className="h-full w-1/3 animate-[carregando_1s_ease-in-out_infinite] bg-emerald-600" />
      </div>
      <span className="sr-only">Carregando…</span>
      <div className="h-7 w-56 animate-pulse rounded-md bg-slate-200" />
      <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
      <div className="h-24 animate-pulse rounded-2xl bg-slate-100" />
    </div>
  );
}
