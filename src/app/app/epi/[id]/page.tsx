import Link from "next/link";
import { notFound } from "next/navigation";
import { Erro } from "@/components/Erro";
import { Assinatura } from "@/lib/assinatura";
import { CATEGORIAS_EPI, SITUACAO_CA, situacaoCa } from "@/lib/caepi";
import { dataBR, extrasDasEntregas, MOTIVOS, MOTIVOS_DEVOLUCAO } from "@/lib/epi";
import { requireOrg } from "@/lib/org";
import { TIPOS_RISCO } from "@/lib/risco";
import { createClient } from "@/lib/supabase/server";
import { anexarArquivo, movimentarEstoque, removerItem, salvarCargosObrigatorios, salvarItem } from "../actions";
import { DevolverEntrega } from "../DevolverEntrega";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: string; novo?: string }> };

type EntregaLinha = {
  id: string;
  delivered_on: string;
  quantity: number;
  reason: string;
  ca_number: string | null;
  signature_name: string | null;
  confirmed_at: string | null;
  workers: { id: string; full_name: string } | null;
};

type Extra = {
  category: string | null;
  purpose: string | null;
  restrictions: string | null;
  description: string | null;
  reference: string | null;
  attachment_path: string | null;
  attachment_name: string | null;
};

const TIPO_MOV: Record<string, string> = {
  entrada: "Entrada",
  ajuste: "Ajuste",
  entrega: "Entrega",
  devolucao: "Devolução",
  estorno: "Estorno",
};

export default async function EpiItemPage({ params, searchParams }: Props) {
  const [{ id }, { erro, novo }] = await Promise.all([params, searchParams]);
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ data: item }, { data: cargos }, { data: obrigatorios }, { data: entregas }] = await Promise.all([
    supabase
      .from("ppe_items")
      .select("id, name, ca_number, ca_valid_until, manufacturer, stock, replacement_days, active")
      .eq("id", id)
      .eq("organization_id", org.id)
      .maybeSingle(),
    supabase.from("job_roles").select("id, name").eq("organization_id", org.id).order("name"),
    supabase.from("ppe_job_roles").select("job_role_id").eq("ppe_item_id", id),
    supabase
      .from("ppe_deliveries")
      .select("id, delivered_on, quantity, reason, ca_number, signature_name, confirmed_at, workers(id, full_name)")
      .eq("ppe_item_id", id)
      .order("delivered_on", { ascending: false })
      .limit(100),
  ]);
  if (!item) notFound();
  // Campos e tabelas do SQL 0056, lidos à parte (a tela funciona sem eles).
  const linhas = (entregas ?? []) as unknown as EntregaLinha[];
  const [{ data: extraItem }, { data: catalogo }, { data: riscos }, { data: movimentos }, extras] = await Promise.all([
    supabase
      .from("ppe_items")
      .select("category, purpose, restrictions, description, reference, attachment_path, attachment_name")
      .eq("id", id)
      .maybeSingle(),
    item.ca_number
      ? supabase.from("ca_catalog").select("valid_until, status, equipment, standards").eq("ca", item.ca_number).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase
      .from("ppe_risks")
      .select("risks(id, hazard, risk_type, level, activity_id, activities(name))")
      .eq("ppe_item_id", id),
    supabase
      .from("ppe_stock_moves")
      .select("id, kind, quantity, balance, reason, created_at")
      .eq("ppe_item_id", id)
      .order("created_at", { ascending: false })
      .limit(20),
    extrasDasEntregas(supabase, linhas.map((e) => e.id)),
  ]);
  // Estoque mínimo (SQL 0061), lido à parte: sem o SQL o campo não aparece.
  const { data: minimoItem, error: erroMinimo } = await supabase.from("ppe_items").select("min_stock").eq("id", id).maybeSingle();
  const temMinimo = !erroMinimo;
  const minimo = (minimoItem as { min_stock: number | null } | null)?.min_stock ?? null;
  const x = (extraItem ?? null) as Extra | null;
  const novos = x !== null;
  const marcados = new Set((obrigatorios ?? []).map((o) => o.job_role_id));
  const sit = SITUACAO_CA[situacaoCa(item.ca_number, item.ca_valid_until, catalogo)];
  let anexoUrl: string | null = null;
  if (x?.attachment_path) {
    const { data } = await supabase.storage.from("evidencias").createSignedUrl(x.attachment_path, 600);
    anexoUrl = data?.signedUrl ?? null;
  }
  const listaRiscos = ((riscos ?? []) as unknown as {
    risks: { id: string; hazard: string; risk_type: string; level: number; activity_id: string; activities: { name: string } | null } | null;
  }[])
    .map((r) => r.risks)
    .filter((r) => r !== null);

  return (
    <div>
      <Link href="/app/epi" className="text-sm text-emerald-700 underline">← EPI</Link>
      <h1 className="mt-3 text-2xl font-bold">{item.name}</h1>
      <p className="mt-1 text-sm">
        {item.ca_number ? `CA ${item.ca_number} · ` : ""}
        <span className={`rounded px-1.5 py-0.5 text-xs ${sit.cor}`}>{sit.texto}</span>
        {item.ca_valid_until && ` · validade ${dataBR(item.ca_valid_until)}`} · estoque {item.stock}
      </p>
      {catalogo && (
        <p className="mt-1 text-xs text-slate-500">
          Conferido no catálogo de CAs (CAEPI): {catalogo.equipment}
          {catalogo.standards ? ` · ${catalogo.standards}` : ""}
        </p>
      )}
      {novo && (
        <p className="mt-3 rounded-md bg-emerald-50 p-3 text-sm text-emerald-900">
          EPI adicionado do catálogo. Ajuste o nome, o prazo de troca e lance o estoque.
        </p>
      )}
      <Erro mensagem={erro} />

      <form action={salvarItem} className="mt-6 grid gap-3 rounded-xl border border-slate-200 bg-white shadow-sm p-4 sm:grid-cols-3">
        <input type="hidden" name="id" value={item.id} />
        <label className="text-sm sm:col-span-2">
          EPI
          <input name="nome" required defaultValue={item.name} className="input mt-1" />
        </label>
        <label className="text-sm">
          Fabricante
          <input name="fabricante" defaultValue={item.manufacturer ?? ""} className="input mt-1" />
        </label>
        <label className="text-sm">
          Nº do CA
          <input name="ca" defaultValue={item.ca_number ?? ""} className="input mt-1" />
        </label>
        <label className="text-sm">
          Validade do CA
          <input name="validade" type="date" defaultValue={item.ca_valid_until ?? ""} className="input mt-1" />
        </label>
        <label className="text-sm">
          Trocar a cada (dias)
          <input name="troca" type="number" min={1} defaultValue={item.replacement_days ?? ""} className="input mt-1" />
        </label>
        {temMinimo && (
          <label className="text-sm">
            Estoque mínimo
            <input name="minimo" type="number" min={0} defaultValue={minimo ?? ""} className="input mt-1" placeholder="Opcional" />
            <span className="mt-1 block text-xs text-slate-500">Abaixo disso, o painel avisa estoque baixo.</span>
          </label>
        )}
        {novos && (
          <>
            <label className="text-sm">
              Categoria (NR-6)
              <select name="categoria" defaultValue={x?.category ?? ""} className="input mt-1">
                <option value="">—</option>
                {Object.entries(CATEGORIAS_EPI).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <label className="text-sm sm:col-span-2">
              Referência / modelo
              <input name="referencia" defaultValue={x?.reference ?? ""} className="input mt-1" />
            </label>
            <label className="text-sm sm:col-span-3">
              Finalidade / proteção
              <textarea name="finalidade" rows={2} defaultValue={x?.purpose ?? ""} className="input mt-1" />
            </label>
            <label className="text-sm sm:col-span-3">
              Restrições de uso
              <textarea name="restricoes" rows={2} defaultValue={x?.restrictions ?? ""} className="input mt-1" />
            </label>
            <label className="text-sm sm:col-span-3">
              Descrição
              <textarea name="descricao" rows={3} defaultValue={x?.description ?? ""} className="input mt-1" />
            </label>
          </>
        )}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="ativo" defaultChecked={item.active} /> Em uso
        </label>
        <div className="sm:col-span-2">
          <button className="btn">Salvar</button>
        </div>
      </form>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <form action={movimentarEstoque} className="rounded-xl border border-slate-200 bg-white shadow-sm p-4">
          <input type="hidden" name="id" value={item.id} />
          <p className="font-semibold">Estoque: {item.stock}</p>
          <p className="text-sm text-slate-600">Compra: número positivo. Baixa ou acerto: número negativo, com motivo.</p>
          <div className="mt-2 grid gap-2">
            <input name="quantidade" type="number" required className="input" placeholder="+10" />
            <input name="motivo" className="input" placeholder="Motivo (ex.: NF 1234, avaria)" />
            <button className="btn">Lançar</button>
          </div>
        </form>

        <form action={salvarCargosObrigatorios} className="rounded-xl border border-slate-200 bg-white shadow-sm p-4">
          <input type="hidden" name="id" value={item.id} />
          <p className="font-semibold">Obrigatório para os cargos</p>
          <div className="mt-2 grid gap-1">
            {(cargos ?? []).map((c) => (
              <label key={c.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" name="cargos" value={c.id} defaultChecked={marcados.has(c.id)} /> {c.name}
              </label>
            ))}
            {!cargos?.length && (
              <p className="text-sm text-slate-500">
                Cadastre cargos em <Link href="/app/cargos" className="underline">Cargos e funções</Link>.
              </p>
            )}
          </div>
          <button className="btn mt-3">Salvar cargos</button>
        </form>

        <div className="rounded-xl border border-slate-200 bg-white shadow-sm p-4 text-sm">
          <p className="font-semibold">Riscos do PGR que este EPI controla</p>
          <ul className="mt-2 space-y-1">
            {listaRiscos.map((r) => (
              <li key={r.id}>
                <Link href={`/app/pgr/atividade/${r.activity_id}`} className="text-emerald-700 underline">{r.hazard}</Link>{" "}
                <span className="text-slate-500">· {TIPOS_RISCO[r.risk_type]} · {r.activities?.name}</span>
              </li>
            ))}
            {!listaRiscos.length && <li className="text-slate-500">Nenhum. Ligue o EPI ao risco no PGR, no formulário do risco.</li>}
          </ul>
          {novos && (
            <form action={anexarArquivo} className="mt-4 border-t border-slate-100 pt-3">
              <input type="hidden" name="id" value={item.id} />
              <p className="font-semibold">Anexo (certificado do CA, foto)</p>
              {anexoUrl && (
                <a href={anexoUrl} target="_blank" rel="noopener noreferrer" className="mt-1 block text-emerald-700 underline">
                  {x?.attachment_name ?? "Abrir anexo"}
                </a>
              )}
              <input type="file" name="arquivo" accept="application/pdf,image/jpeg,image/png,image/webp" className="mt-2 block text-xs" />
              <button className="btn-ghost mt-2">{x?.attachment_path ? "Trocar anexo" : "Enviar anexo"}</button>
            </form>
          )}
        </div>
      </div>

      {(movimentos ?? []).length > 0 && (
        <>
          <h2 className="mt-8 text-lg font-semibold">Movimentos de estoque</h2>
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm text-sm">
            {(movimentos ?? []).map((m) => (
              <li key={m.id} className="flex flex-wrap justify-between gap-2 px-4 py-2">
                <span>
                  {new Date(m.created_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })} · {TIPO_MOV[m.kind] ?? m.kind}
                  {m.reason && ` · ${m.reason}`}
                </span>
                <span className={m.quantity < 0 ? "text-red-700" : "text-emerald-700"}>
                  {m.quantity > 0 ? `+${m.quantity}` : m.quantity} → saldo {m.balance}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <h2 className="mt-8 text-lg font-semibold">Entregas deste EPI</h2>
      <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm text-sm">
        {linhas.map((e) => {
          const ex = extras.get(e.id);
          return (
            <li key={e.id} className="px-4 py-2">
              {dataBR(e.delivered_on)} ·{" "}
              {e.workers ? (
                <Link href={`/app/epi/ficha/${e.workers.id}`} className="underline">{e.workers.full_name}</Link>
              ) : "—"}{" "}
              · {e.quantity} un.{ex?.size && ` · tam. ${ex.size}`} · {MOTIVOS[e.reason] ?? e.reason} · CA {e.ca_number ?? "—"}
              {ex?.ca_status && ["vencido", "cancelado", "suspenso"].includes(ex.ca_status) && (
                <span className="ml-1 rounded bg-red-100 px-1 text-xs text-red-900">{SITUACAO_CA[ex.ca_status].texto} na entrega</span>
              )}
              {ex?.use_until && ` · usar até ${dataBR(ex.use_until)}`} · <Assinatura e={e} />
              {ex?.returned_on ? (
                <span className="ml-1 text-slate-600">
                  · devolvido em {dataBR(ex.returned_on)} ({MOTIVOS_DEVOLUCAO[ex.return_reason ?? ""] ?? ex.return_reason}
                  {ex.returned_to_stock ? ", voltou ao estoque" : ""})
                </span>
              ) : (
                ex && <DevolverEntrega id={e.id} voltar={`/app/epi/${item.id}`} />
              )}
            </li>
          );
        })}
        {!linhas.length && <li className="px-4 py-6 text-center text-slate-500">Nenhuma entrega ainda.</li>}
      </ul>

      <form action={removerItem} className="mt-8">
        <input type="hidden" name="id" value={item.id} />
        <button className="text-xs text-red-600 hover:underline">Excluir este EPI</button>
      </form>
    </div>
  );
}
