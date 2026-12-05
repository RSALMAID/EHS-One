import Link from "next/link";
import { AvisoBanco } from "@/components/AvisoBanco";
import { Erro } from "@/components/Erro";
import { CATEGORIAS_EPI, categoriaSugerida, SITUACAO_CA, situacaoCa } from "@/lib/caepi";
import { dataBR } from "@/lib/epi";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { adicionarDoCatalogo } from "../actions";

type Props = { searchParams: Promise<{ q?: string; todos?: string; erro?: string }> };

type Ca = {
  ca: string;
  valid_until: string | null;
  status: string | null;
  manufacturer: string | null;
  equipment: string | null;
  reference: string | null;
  approved_for: string | null;
};

/** A empresa procura no catálogo de CAs (base pública do CAEPI) e adiciona ao próprio cadastro. */
export default async function CatalogoPage({ searchParams }: Props) {
  const { q = "", todos, erro } = await searchParams;
  const org = await requireOrg();
  const supabase = await createClient();
  const termo = q.trim().replace(/[%,()*"\\]/g, " ").replace(/\s+/g, " ").slice(0, 80);
  let lista: Ca[] = [];
  let erroBanco: { message: string; code?: string } | null = null;
  if (termo.length >= 2) {
    let consulta = supabase
      .from("ca_catalog")
      .select("ca, valid_until, status, manufacturer, equipment, reference, approved_for")
      .limit(50);
    if (/^\d{1,7}$/.test(termo)) consulta = consulta.eq("ca", termo);
    else {
      const t = `"%${termo}%"`;
      consulta = consulta.or(`equipment.ilike.${t},manufacturer.ilike.${t},reference.ilike.${t},description.ilike.${t}`);
      if (!todos) consulta = consulta.eq("status", "VÁLIDO");
    }
    const { data, error } = await consulta.order("valid_until", { ascending: false, nullsFirst: false });
    lista = (data ?? []) as Ca[];
    erroBanco = error;
  } else {
    const { error } = await supabase.from("ca_catalog").select("ca", { head: true, count: "exact" });
    erroBanco = error;
  }
  const { data: meus } = await supabase.from("ppe_items").select("id, ca_number").eq("organization_id", org.id).not("ca_number", "is", null);
  const jaTem = new Map((meus ?? []).map((i) => [i.ca_number as string, i.id as string]));

  return (
    <div>
      <Link href="/app/epi" className="text-sm text-emerald-700 underline">← EPI</Link>
      <h1 className="titulo mt-3">Catálogo de CAs</h1>
      <p className="mt-1 text-sm text-slate-600">
        Procure pelo número do CA, pelo equipamento (ex.: luva nitrílica, protetor auditivo), pelo fabricante ou pela referência.
        Ao adicionar, o EPI entra no seu cadastro com fabricante, validade do CA, finalidade e restrições já preenchidos; depois
        é só ajustar o nome, o prazo de troca e o estoque.
      </p>
      <AvisoBanco erros={[erroBanco]} script="0056_v1_epi.sql" />
      <Erro mensagem={erro} />

      <form method="get" className="mt-4 flex flex-wrap items-end gap-2 text-sm">
        <label className="min-w-64 flex-1">
          Buscar
          <input name="q" defaultValue={q} className="input mt-1" placeholder="Nº do CA, equipamento, fabricante…" autoFocus />
        </label>
        <label className="flex items-center gap-2 pb-2">
          <input type="checkbox" name="todos" value="1" defaultChecked={!!todos} /> Incluir vencidos e cancelados
        </label>
        <button className="btn">Buscar</button>
      </form>

      {termo.length >= 2 && !erroBanco && (
        <ul className="mt-6 space-y-3">
          {lista.map((c) => {
            const sit = SITUACAO_CA[situacaoCa(c.ca, c.valid_until, c)];
            const meu = jaTem.get(c.ca);
            return (
              <li key={c.ca} className="rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      CA {c.ca} · {c.equipment}
                    </p>
                    <p className="text-slate-600">
                      {c.manufacturer}
                      {c.reference && ` · Ref. ${c.reference}`} · {CATEGORIAS_EPI[categoriaSugerida(c.equipment)]}
                    </p>
                    <p className="mt-1">
                      <span className={`rounded px-1.5 py-0.5 text-xs ${sit.cor}`}>{sit.texto}</span>{" "}
                      <span className="text-xs text-slate-500">validade {dataBR(c.valid_until)}</span>
                    </p>
                    {c.approved_for && <p className="mt-1 line-clamp-2 text-xs text-slate-600">Aprovado para: {c.approved_for}</p>}
                  </div>
                  {meu ? (
                    <Link href={`/app/epi/${meu}`} className="btn-ghost">Já no cadastro</Link>
                  ) : (
                    <form action={adicionarDoCatalogo}>
                      <input type="hidden" name="ca" value={c.ca} />
                      <button className="btn">Adicionar</button>
                    </form>
                  )}
                </div>
              </li>
            );
          })}
          {!lista.length && (
            <li className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-slate-500">
              Nenhum CA encontrado{todos ? "" : " entre os válidos"}.
            </li>
          )}
        </ul>
      )}
      <p className="mt-6 text-xs text-slate-500">
        Fonte: relatório público de CAs do Ministério do Trabalho (CAEPI). Confira sempre o CA atualizado antes da compra.
      </p>
    </div>
  );
}
