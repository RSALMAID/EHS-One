import Link from "next/link";

/** Abas do módulo Ergonomia. */
export function AbasErgo({ ativa }: { ativa: "aep" | "postos" }) {
  const abas = [
    { id: "aep", href: "/app/ergonomia", label: "AEP" },
    { id: "postos", href: "/app/ergonomia/postos", label: "Postos de trabalho" },
  ];
  return (
    <div className="mt-3 flex flex-wrap gap-2 text-sm">
      {abas.map((a) => (
        <Link
          key={a.id}
          href={a.href}
          className={`rounded-full border px-3 py-1 ${
            ativa === a.id ? "border-emerald-700 bg-emerald-50 text-emerald-800" : "border-slate-300 hover:border-emerald-700"
          }`}
        >
          {a.label}
        </Link>
      ))}
    </div>
  );
}
