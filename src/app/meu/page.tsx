import Link from "next/link";
import { VERSAO_TERMO } from "@/lib/lgpd";
import { minhaEquipe, pendencias } from "@/lib/equipe";
import { meusDados } from "@/lib/meu";
import { liberado, modulosLiberados } from "@/lib/modulos";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

export default async function MeuInicio() {
  const { trabalhador, entregas } = await meusDados();
  const aConfirmar = entregas.filter((e) => !e.confirmed_at && !e.signature_name).length;
  const supabase = await createClient();
  const { count: assinar } = await supabase
    .from("task_signatures")
    .select("id", { count: "exact", head: true })
    .eq("worker_id", trabalhador.id)
    .is("signed_at", null);
  const [termo, equipe, modulos] = await Promise.all([
    supabase
      .from("privacy_consents")
      .select("id", { count: "exact", head: true })
      .eq("worker_id", trabalhador.id)
      .eq("term_version", VERSAO_TERMO)
      .is("revoked_at", null),
    minhaEquipe(),
    requireOrg().then((o) => modulosLiberados(o.id)),
  ]);
  const equipePend = equipe.filter((m) => pendencias(m) > 0).length;
  // Sem o script 0028 no banco a consulta falha: não mostra o aviso.
  const faltaTermo = !termo.error && !termo.count;

  return (
    <div className="space-y-3">
      <h1 className="text-xl font-bold">Olá, {trabalhador.full_name.split(" ")[0]}</h1>
      <p className="text-sm text-slate-600">
        {trabalhador.job_roles?.name ?? "Sem cargo"}
        {trabalhador.sectors ? ` · ${trabalhador.sectors.name}` : ""}
      </p>

      {faltaTermo && (
        <Link href="/meu/privacidade" className="block rounded-lg border border-amber-400 bg-amber-50 p-4">
          <p className="font-semibold">Termo de privacidade (LGPD)</p>
          <p className="text-sm">Leia como a empresa cuida dos seus dados e aceite o termo</p>
        </Link>
      )}

      {equipe.length > 0 && (
        <Link href="/meu/equipe" className={`block rounded-lg border p-4 ${equipePend ? "border-amber-400 bg-amber-50" : "border-slate-200 bg-white"}`}>
          <p className="font-semibold">Minha equipe</p>
          <p className="text-sm">
            {equipePend
              ? `${equipePend} de ${equipe.length} pessoas com EPI para confirmar`
              : `Todas as ${equipe.length} pessoas em dia`}
          </p>
        </Link>
      )}

      <Link href="/meu/relatar" className="block rounded-lg bg-emerald-700 p-4 text-white">
        <p className="font-semibold">Relatar desvio ou quase acidente</p>
        <p className="text-sm text-emerald-50">Leva menos de um minuto, com foto</p>
      </Link>

      <Link href="/meu/apr" className={`block rounded-lg border p-4 ${assinar ? "border-amber-400 bg-amber-50" : "border-slate-200 bg-white"}`}>
        <p className="font-semibold">APR e PT</p>
        <p className="text-sm">{assinar ? `${assinar} assinatura(s) esperando por você` : "Análise de risco e permissão de trabalho"}</p>
      </Link>

      {liberado(modulos, "inspecoes") && (
        <Link href="/meu/inspecoes" className="block rounded-xl border border-slate-200 bg-white shadow-sm p-4">
          <p className="font-semibold">Checklists</p>
          <p className="text-sm">Fazer um checklist no local, com foto</p>
        </Link>
      )}

      <Link href="/meu/acoes" className="block rounded-xl border border-slate-200 bg-white shadow-sm p-4">
        <p className="font-semibold">Minhas ações</p>
        <p className="text-sm">Ações do plano de ação em que você é o responsável</p>
      </Link>

      <Link href="/meu/epis" className={`block rounded-lg border p-4 ${aConfirmar ? "border-amber-400 bg-amber-50" : "border-slate-200 bg-white"}`}>
        <p className="font-semibold">EPIs</p>
        <p className="text-sm">
          {aConfirmar ? `${aConfirmar} entrega(s) para você confirmar` : `${entregas.length} entrega(s) registradas`}
        </p>
      </Link>

    </div>
  );
}
