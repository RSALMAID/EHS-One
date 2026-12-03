import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { Moldura } from "@/components/site/Moldura";

export default function ObrigadoPage() {
  return (
    <Moldura>
      <section className="mx-auto max-w-xl px-4 py-20 text-center">
        <CircleCheck className="mx-auto size-14 text-emerald-600" aria-hidden />
        <h1 className="mt-4 text-3xl font-bold tracking-tight text-slate-900">Pedido recebido</h1>
        <p className="mt-3 text-slate-600">
          Obrigado. A equipe EHS One vai falar com você em até um dia útil, pelo e-mail ou telefone que você informou.
        </p>
        <Link href="/" className="btn-ghost mt-8">Voltar ao início</Link>
      </section>
    </Moldura>
  );
}
