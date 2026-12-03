import { PenLine } from "lucide-react";
import { assinarRegistro } from "@/app/assinaturas/actions";
import { QuadroAssinatura } from "@/components/QuadroAssinatura";

/**
 * Formulário de assinatura desenhada de um registro.
 * "presencial": a equipe entrega o aparelho para o trabalhador assinar ali (fica fechado até abrir).
 */
export function AssinarRegistro({
  tipo,
  id,
  voltar,
  declaracao,
  botao = "Assinar",
  presencial = false,
  nome,
}: {
  tipo: "tarefa" | "epi" | "treinamento";
  id: string;
  voltar: string;
  declaracao: string;
  botao?: string;
  presencial?: boolean;
  nome?: string;
}) {
  const form = (
    <form action={assinarRegistro} className="mt-2 space-y-2 text-sm">
      <input type="hidden" name="tipo" value={tipo} />
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="voltar" value={voltar} />
      {presencial && nome && (
        <p className="text-xs text-slate-600">
          Entregue o aparelho para <strong>{nome}</strong> ler e assinar.
        </p>
      )}
      <QuadroAssinatura />
      <label className="flex items-start gap-2">
        <input type="checkbox" name="ciente" required className="mt-1 h-5 w-5 shrink-0" />
        <span>{declaracao}</span>
      </label>
      <button className="btn w-full py-3 sm:w-auto sm:py-2">{botao}</button>
      <p className="text-xs text-slate-500">
        Ficam gravados a assinatura, a data e a hora, o IP, o aparelho e um código de verificação. Depois de assinado, não
        muda mais.
      </p>
    </form>
  );
  if (!presencial) return form;
  return (
    <details className="w-full">
      <summary className="inline-flex cursor-pointer items-center gap-1 text-sm font-medium text-emerald-700 hover:underline">
        <PenLine className="size-4" aria-hidden /> Colher assinatura aqui
      </summary>
      {form}
    </details>
  );
}
