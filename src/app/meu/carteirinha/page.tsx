import Link from "next/link";
import { Carteirinha } from "@/components/Carteirinha";
import { origemDoSite } from "@/lib/carteirinha";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

export default async function MinhaCarteirinha() {
  const org = await requireOrg();
  const supabase = await createClient();
  const { data: w, error } = await supabase
    .from("workers")
    .select("full_name, badge_token, is_contractor, job_roles(name), sectors(name)")
    .eq("id", org.workerId ?? "")
    .maybeSingle();
  const origem = await origemDoSite();
  const t = w as unknown as {
    full_name: string;
    badge_token: string;
    is_contractor: boolean;
    job_roles: { name: string } | null;
    sectors: { name: string } | null;
  } | null;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Minha carteirinha</h1>
      {error || !t ? (
        <p className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          A carteirinha ainda não foi ativada pela empresa.
        </p>
      ) : (
        <>
          <Carteirinha
            nome={t.full_name}
            empresa={org.name}
            cargo={t.job_roles?.name}
            setor={t.sectors?.name}
            contratada={t.is_contractor}
            url={`${origem}/verificar/${t.badge_token}`}
          />
          <p className="text-sm text-slate-600">
            Mostre esta tela na portaria ou para quem pedir. Quem ler o QR vê seu nome, cargo e treinamentos válidos. Os
            dados de saúde não aparecem.
          </p>
          <Link href={`/verificar/${t.badge_token}`} className="text-sm text-emerald-700 underline">
            Ver o que aparece para quem lê o QR
          </Link>
        </>
      )}
    </div>
  );
}
