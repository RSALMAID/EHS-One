import Link from "next/link";
import { AvisoBanco } from "@/components/AvisoBanco";
import { BotaoImprimir } from "@/components/BotaoImprimir";
import { Carteirinha } from "@/components/Carteirinha";
import { Erro } from "@/components/Erro";
import { origemDoSite } from "@/lib/carteirinha";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { novoCodigoCarteirinha } from "../actions";

type Props = { searchParams: Promise<{ erro?: string; setor?: string }> };

type Trabalhador = {
  id: string;
  full_name: string;
  badge_token: string;
  is_contractor: boolean;
  job_roles: { name: string } | null;
  sectors: { name: string } | null;
};

export default async function CarteirinhasPage({ searchParams }: Props) {
  const { erro, setor } = await searchParams;
  const org = await requireOrg();
  const supabase = await createClient();
  let consulta = supabase
    .from("workers")
    .select("id, full_name, badge_token, is_contractor, job_roles(name), sectors(name)")
    .eq("organization_id", org.id)
    .eq("active", true)
    .order("full_name");
  if (setor) consulta = consulta.eq("sector_id", setor);
  const [{ data, error: falha }, { data: setores }, origem] = await Promise.all([
    consulta,
    supabase.from("sectors").select("id, name").eq("organization_id", org.id).order("name"),
    origemDoSite(),
  ]);
  const lista = (data ?? []) as unknown as Trabalhador[];

  return (
    <div>
      <div className="print:hidden">
        <Link href="/app/trabalhadores" className="text-sm text-emerald-700 underline">← Trabalhadores</Link>
        <h1 className="titulo mt-3">Carteirinhas</h1>
        <p className="subtitulo">
          Imprima em papel firme ou deixe o trabalhador usar a do Meu EHS. Quem lê o QR vê nome, cargo, se está ativo e os
          treinamentos válidos; o ASO só aparece para quem é da equipe e está logado. Se uma carteirinha for perdida, gere
          um código novo: o QR antigo para de funcionar.
        </p>
        <Erro mensagem={erro} />
        <AvisoBanco erros={[falha]} script="0029_carteirinha.sql" />
        <form className="mt-3 flex flex-wrap items-end gap-2 text-sm">
          <label>
            Setor
            <select name="setor" defaultValue={setor ?? ""} className="input mt-1">
              <option value="">Todos</option>
              {(setores ?? []).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </label>
          <button className="btn-ghost">Filtrar</button>
          <span className="ml-auto">
            <BotaoImprimir />
          </span>
        </form>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 print:mt-0 print:block print:space-y-2">
        {lista.map((t) => (
          <div key={t.id}>
            <Carteirinha
              nome={t.full_name}
              empresa={org.name}
              cargo={t.job_roles?.name}
              setor={t.sectors?.name}
              contratada={t.is_contractor}
              url={`${origem}/verificar/${t.badge_token}`}
            />
            <form action={novoCodigoCarteirinha} className="mt-1 print:hidden">
              <input type="hidden" name="id" value={t.id} />
              <button className="text-xs text-slate-500 underline">Perdeu? Gerar código novo</button>
            </form>
          </div>
        ))}
        {!lista.length && !falha && <p className="text-sm text-slate-500">Nenhum trabalhador ativo.</p>}
      </div>
    </div>
  );
}
