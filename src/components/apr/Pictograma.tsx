import {
  Anvil, ArrowDownToLine, Biohazard, Cable, Container, Drill, Ear, FlaskConical, Flame, HardHat, Mountain,
  PlugZap, TriangleAlert, Truck, Volume2, Weight, Zap, type LucideIcon,
} from "lucide-react";

// Pictogramas do EHS One: ícones próprios do sistema (não reproduzem os de nenhum formulário externo).
const ICONES: Record<string, { Icone: LucideIcon; cor: string }> = {
  altura: { Icone: ArrowDownToLine, cor: "bg-sky-100 text-sky-800" },
  eletrico: { Icone: Zap, cor: "bg-amber-100 text-amber-800" },
  quente: { Icone: Flame, cor: "bg-orange-100 text-orange-800" },
  confinado: { Icone: Container, cor: "bg-violet-100 text-violet-800" },
  movel: { Icone: Truck, cor: "bg-rose-100 text-rose-800" },
  carga: { Icone: Anvil, cor: "bg-stone-200 text-stone-800" },
  quimico: { Icone: FlaskConical, cor: "bg-lime-100 text-lime-800" },
  mecanico: { Icone: Drill, cor: "bg-slate-200 text-slate-800" },
  escavacao: { Icone: Mountain, cor: "bg-yellow-100 text-yellow-800" },
  ruido_calor: { Icone: Volume2, cor: "bg-red-100 text-red-800" },
  ergonomia: { Icone: Weight, cor: "bg-teal-100 text-teal-800" },
  biologico: { Icone: Biohazard, cor: "bg-emerald-100 text-emerald-800" },
  energia: { Icone: PlugZap, cor: "bg-amber-100 text-amber-800" },
  cabo: { Icone: Cable, cor: "bg-slate-100 text-slate-700" },
  epi: { Icone: HardHat, cor: "bg-emerald-100 text-emerald-800" },
  outros: { Icone: TriangleAlert, cor: "bg-slate-200 text-slate-800" },
  auricular: { Icone: Ear, cor: "bg-slate-100 text-slate-700" },
};

export function Pictograma({ id, tamanho = "size-11" }: { id: string; tamanho?: string }) {
  const { Icone, cor } = ICONES[id] ?? ICONES.cabo;
  return (
    <span aria-hidden className={`flex ${tamanho} shrink-0 items-center justify-center rounded-xl ${cor}`}>
      <Icone className="size-3/5" strokeWidth={2} />
    </span>
  );
}
