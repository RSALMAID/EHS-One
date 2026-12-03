import { Users } from "lucide-react";
import Link from "next/link";
import { VazioLista } from "@/components/EstadoVazio";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

export default async function PppListaPage() {
  const org = await requireOrg();
  const supabase = await createClient();
  const { data } = await supabase
    .from("workers")
    .select("id, full_name, is_contractor, sectors(name), job_roles(name)")
    .eq("organization_id", org.id)
    .eq("active", true)
    .eq("is_contractor", false)
    .order("full_name");
  const lista = (data ?? []) as unknown as {
    id: string;
    full_name: string;
    sectors: { name: string } | null;
    job_roles: { name: string } | null;
  }[];

  return (
    <div>
      <Link href="/app/higiene" className="text-sm text-emerald-700 underline">← Higiene ocupacional</Link>
      <h1 className="titulo mt-3">PPP</h1>
      <p className="subtitulo">
        Perfil Profissiográfico Previdenciário montado com a lotação do trabalhador, as medições do GHE, as conclusões dos
        laudos, os EPIs entregues e os ASOs. Desde janeiro de 2023 o PPP oficial é eletrônico, enviado pelo eSocial; este
        serve para conferência, para entregar ao trabalhador e para períodos anteriores.
      </p>
      <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm shadow-sm">
        {lista.map((w) => (
          <li key={w.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
            <Link href={`/app/higiene/ppp/${w.id}`} className="font-medium text-emerald-800 underline">{w.full_name}</Link>
            <span className="text-xs text-slate-500">{[w.sectors?.name, w.job_roles?.name].filter(Boolean).join(" · ")}</span>
          </li>
        ))}
        {!lista.length && (
          <VazioLista icone={Users} titulo="Nenhum trabalhador ativo" texto="Cadastre os trabalhadores para montar o PPP." />
        )}
      </ul>
    </div>
  );
}
