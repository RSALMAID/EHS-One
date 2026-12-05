import Link from "next/link";
import { notFound } from "next/navigation";
import { AvisoBanco } from "@/components/AvisoBanco";
import { ChecklistCampo } from "@/components/inspecao/ChecklistCampo";
import { requireOrg } from "@/lib/org";
import { opcoesSetor } from "@/lib/setores";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ modelo: string }> };

/**
 * Checklist de campo no celular. A página traz o modelo inteiro; depois de aberta uma vez com
 * internet, o Meu EHS guarda a página e ela funciona sem sinal. As respostas ficam no aparelho
 * até o sistema confirmar o recebimento.
 */
export default async function ChecklistCampoPage({ params }: Props) {
  const { modelo } = await params;
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ data: tpl }, { data: itens, error }, setores, { data: eu }] = await Promise.all([
    supabase.from("checklist_templates").select("id, name, equipment").eq("id", modelo).eq("active", true).maybeSingle(),
    supabase
      .from("checklist_items")
      .select("id, position, question, allow_na, critical, photo_required")
      .eq("template_id", modelo)
      .order("position"),
    opcoesSetor(org.id),
    supabase.from("workers").select("full_name").eq("id", org.workerId ?? "").maybeSingle(),
  ]);
  if (!tpl && !error) notFound();

  return (
    <div>
      <Link href="/meu/inspecoes" className="text-sm text-emerald-700 underline">← Checklists</Link>
      <h1 className="mt-3 text-xl font-bold">{tpl?.name ?? "Checklist"}</h1>
      <AvisoBanco erros={[error]} script="0036_checklist_desvio.sql" />
      {tpl && itens && (
        <ChecklistCampo
          modelo={{ id: tpl.id, nome: tpl.name, equipamento: tpl.equipment }}
          itens={itens}
          setores={setores}
          inspetor={eu?.full_name ?? undefined}
          empresa={org.name}
        />
      )}
    </div>
  );
}
