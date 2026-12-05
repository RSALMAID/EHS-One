import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/Logo";
import { usuarioLogado } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { sair } from "@/app/entrar/actions";
import { MfaForm } from "./MfaForm";

type Props = { searchParams: Promise<{ next?: string }> };

function voltarSeguro(v: string | undefined) {
  return v && v.startsWith("/") && !v.startsWith("//") ? v : "/app";
}

/** Verificação em duas etapas (MFA): obrigatória para administradores da empresa e da plataforma. */
export default async function SegurancaPage({ searchParams }: Props) {
  const { next } = await searchParams;
  const voltar = voltarSeguro(next);
  const user = await usuarioLogado();
  if (!user) redirect("/entrar");
  const supabase = await createClient();
  const [{ data: nivel }, { data: fatores }] = await Promise.all([
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.auth.mfa.listFactors(),
  ]);
  const verificado = (fatores?.totp ?? []).find((f) => f.status === "verified") ?? null;
  const ok = nivel?.currentLevel === "aal2";

  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-4 py-8">
      <Logo grande />
      <h1 className="mt-6 text-2xl font-bold">Verificação em duas etapas</h1>
      <p className="mt-2 text-sm text-slate-600">
        Quem administra a empresa entra com a senha e com um código do celular. Assim, uma senha vazada não basta para
        mexer nos dados.
      </p>
      {ok ? (
        <div className="mt-6 space-y-3 text-sm">
          <p className="rounded-md bg-emerald-50 p-3 text-emerald-800">Ativada e confirmada nesta sessão.</p>
          <Link href={voltar} className="btn block w-full text-center">Continuar</Link>
        </div>
      ) : (
        <MfaForm fatorId={verificado?.id ?? null} voltar={voltar} />
      )}
      <form action={sair} className="mt-8 text-center">
        <button className="text-sm text-slate-500 underline">Sair</button>
      </form>
    </main>
  );
}
