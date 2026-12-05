import Link from "next/link";
import { dataBR } from "@/lib/datas";
import { situacao, trialDaysLeft, type CurrentOrg } from "@/lib/org";

/** Faixa no topo com a situação da empresa: teste, piloto, suspensa, prazo vencido ou cancelada. */
export function FaixaSituacao({ org, link = true }: { org: CurrentOrg; link?: boolean }) {
  const s = situacao(org);
  if (s === "ativo") return null;
  const dias = trialDaysLeft(org.trialEndsAt);
  const prazo = `${dias} ${dias === 1 ? "dia" : "dias"}`;
  const texto =
    s === "trial"
      ? `Seu período de teste termina em ${prazo}. `
      : s === "piloto"
        ? `Piloto até ${dataBR(org.trialEndsAt.slice(0, 10))} (${prazo}). `
        : s === "suspenso"
          ? "Empresa suspensa. Os dados estão guardados; para reativar, fale com a equipe EHS One. "
          : s === "cancelado"
            ? "Empresa cancelada. Os dados estão guardados; para voltar a usar, fale com a equipe EHS One. "
            : "O prazo de uso terminou. Os dados estão guardados; escolha um plano para continuar. ";
  const cor = s === "trial" || s === "piloto" ? "bg-emerald-700" : s === "cancelado" ? "bg-red-700" : "bg-amber-600";
  return (
    <div className={`px-4 py-2 text-center text-sm text-white print:hidden ${cor}`}>
      {texto}
      {link && (
        <Link href="/app/plano" className="font-medium underline">
          {s === "trial" || s === "vencido" ? "Escolher plano" : "Ver plano"}
        </Link>
      )}
    </div>
  );
}
