import { VazioLista } from "@/components/EstadoVazio";
import { HardHat } from "lucide-react";
import Link from "next/link";
import { AssinarRegistro } from "@/components/AssinarRegistro";
import { AssinaturaRegistrada } from "@/components/AssinaturaRegistrada";
import { QuadroAssinatura } from "@/components/QuadroAssinatura";
import { Assinatura } from "@/lib/assinatura";
import { assinaturasDe, DECLARACAO_EPI, temAssinaturaDesenhada } from "@/lib/assinaturas";
import { Erro } from "@/components/Erro";
import { SITUACAO_CA, situacaoCa } from "@/lib/caepi";
import { dataBR, hoje, MOTIVOS } from "@/lib/epi";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { excluirEntrega, registrarEntrega } from "../actions";

type Props = { searchParams: Promise<{ erro?: string; ok?: string; trabalhador?: string; item?: string; substitui?: string }> };

type Linha = {
  id: string;
  delivered_on: string;
  quantity: number;
  reason: string;
  signature_name: string | null;
  confirmed_at: string | null;
  ppe_items: { name: string } | null;
  workers: { id: string; full_name: string } | null;
};

export default async function EntregasPage({ searchParams }: Props) {
  const { erro, ok, trabalhador, item, substitui } = await searchParams;
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ data: trabalhadores }, { data: itens }, { data: entregas }] = await Promise.all([
    supabase.from("workers").select("id, full_name").eq("organization_id", org.id).eq("active", true).order("full_name"),
    supabase
      .from("ppe_items")
      .select("id, name, ca_number, ca_valid_until, stock")
      .eq("organization_id", org.id)
      .eq("active", true)
      .order("name"),
    supabase
      .from("ppe_deliveries")
      .select("id, delivered_on, quantity, reason, signature_name, confirmed_at, ppe_items(name), workers(id, full_name)")
      .eq("organization_id", org.id)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  const linhas = (entregas ?? []) as unknown as Linha[];
  const cas = [...new Set((itens ?? []).map((i) => i.ca_number).filter(Boolean))] as string[];
  const { data: catalogo } = cas.length
    ? await supabase.from("ca_catalog").select("ca, valid_until, status").in("ca", cas)
    : { data: [] as { ca: string; valid_until: string | null; status: string | null }[] };
  const sitCa = (i: { ca_number: string | null; ca_valid_until: string | null }) =>
    situacaoCa(i.ca_number, i.ca_valid_until, (catalogo ?? []).find((c) => c.ca === i.ca_number));
  const comAviso = (itens ?? []).filter((i) => ["vencido", "cancelado", "suspenso"].includes(sitCa(i)));
  const [desenho, desenhadas] = await Promise.all([temAssinaturaDesenhada(), assinaturasDe("epi", linhas.map((e) => e.id))]);

  return (
    <div>
      <Link href="/app/epi" className="text-sm text-emerald-700 underline">← EPI</Link>
      <h1 className="mt-3 text-2xl font-bold">Registrar entrega de EPI</h1>
      <p className="mt-1 text-sm text-slate-600">
        Entregue o EPI e peça ao trabalhador para {desenho ? "assinar no quadro" : "digitar o próprio nome"} e marcar a
        declaração. O estoque baixa sozinho.
      </p>
      <Erro mensagem={erro} />
      {ok && <p className="mt-3 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Entrega registrada.</p>}

      {comAviso.length > 0 && (
        <p className="mt-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Atenção: {comAviso.map((i) => `${i.name} (${SITUACAO_CA[sitCa(i)].texto.toLowerCase()})`).join(", ")}. A entrega é
          permitida e fica registrada com a situação do CA no dia; providencie a troca por um EPI com CA válido.
        </p>
      )}
      {substitui && (
        <p className="mt-3 rounded-md bg-slate-50 p-3 text-sm text-slate-700">Esta entrega substitui uma entrega anterior do mesmo trabalhador.</p>
      )}

      <form action={registrarEntrega} className="mt-6 grid gap-3 rounded-xl border border-slate-200 bg-white shadow-sm p-4 sm:grid-cols-2">
        <label className="text-sm">
          Trabalhador
          <select name="trabalhador" required defaultValue={trabalhador ?? ""} className="input mt-1">
            <option value="">— escolha —</option>
            {(trabalhadores ?? []).map((t) => (
              <option key={t.id} value={t.id}>{t.full_name}</option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          EPI
          <select name="item" required defaultValue={item ?? ""} className="input mt-1">
            <option value="">— escolha —</option>
            {(itens ?? []).map((i) => (
              <option key={i.id} value={i.id} disabled={i.stock === 0}>
                {["vencido", "cancelado", "suspenso"].includes(sitCa(i)) ? "⚠ " : ""}
                {i.name}{i.ca_number ? ` (CA ${i.ca_number})` : ""} · estoque {i.stock}
                {["vencido", "cancelado", "suspenso"].includes(sitCa(i)) ? ` · ${SITUACAO_CA[sitCa(i)].texto}` : ""}
              </option>
            ))}
          </select>
        </label>
        {substitui && <input type="hidden" name="substitui" value={substitui} />}
        <label className="text-sm">
          Tamanho
          <input name="tamanho" className="input mt-1" placeholder="Ex.: M, 42, único" maxLength={20} />
        </label>
        <label className="text-sm">
          Quantidade
          <input name="quantidade" type="number" min={1} defaultValue={1} className="input mt-1" />
        </label>
        <label className="text-sm">
          Data da entrega
          <input name="data" type="date" defaultValue={hoje()} className="input mt-1" />
        </label>
        <label className="text-sm">
          Motivo
          <select name="motivo" defaultValue={substitui ? "troca" : "primeira"} className="input mt-1">
            {Object.entries(MOTIVOS).map(([v, l]) => (
              <option key={v} value={v}>{l}</option>
            ))}
          </select>
        </label>
        <fieldset className="grid gap-1 text-sm sm:col-span-2">
          <legend className="mb-1">Como o trabalhador assina</legend>
          <label className="flex items-center gap-2">
            <input type="radio" name="modo" value="nome" defaultChecked /> {desenho ? "Assina aqui, neste aparelho" : "Digita o nome e marca a declaração aqui"}
          </label>
          <label className="flex items-center gap-2">
            <input type="radio" name="modo" value="app" /> Confirma depois no próprio celular (Meu EHS)
          </label>
        </fieldset>
        {!desenho && (
          <label className="text-sm">
            Assinatura: nome completo digitado pelo trabalhador
            <input name="assinatura" className="input mt-1" />
          </label>
        )}
        {desenho && (
          <div className="text-sm sm:col-span-2">
            <input type="hidden" name="desenho" value="1" />
            Assinatura do trabalhador
            <QuadroAssinatura />
          </div>
        )}
        <label className="flex items-start gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="declaro" className="mt-1" />
          Declaro que recebi o EPI acima, gratuitamente, fui orientado sobre o uso correto, guarda e conservação, e
          me comprometo a usá-lo e a comunicar qualquer dano (NR-6).
        </label>
        <div className="sm:col-span-2">
          <button className="btn">Registrar entrega</button>
        </div>
      </form>

      <h2 className="mt-8 text-lg font-semibold">Últimas entregas</h2>
      <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm text-sm">
        {linhas.map((e) => (
          <li key={e.id} className="flex items-start justify-between gap-3 px-4 py-2">
            <span>
              {dataBR(e.delivered_on)} ·{" "}
              {e.workers ? (
                <Link href={`/app/epi/ficha/${e.workers.id}`} className="underline">{e.workers.full_name}</Link>
              ) : "—"}{" "}
              · {e.ppe_items?.name} · {e.quantity} un. · {MOTIVOS[e.reason] ?? e.reason}
              {!desenhadas.get(e.id) && (
                <>
                  {" "}· <Assinatura e={e} />
                </>
              )}
              {desenhadas.get(e.id) && (
                <span className="mt-1 block">
                  <AssinaturaRegistrada a={desenhadas.get(e.id)!} compacta />
                </span>
              )}
              {desenho && !desenhadas.get(e.id) && !e.confirmed_at && (
                <span className="mt-1 block">
                  <AssinarRegistro
                    tipo="epi"
                    id={e.id}
                    voltar="/app/epi/entregas"
                    declaracao={DECLARACAO_EPI}
                    presencial
                    nome={e.workers?.full_name}
                  />
                </span>
              )}
            </span>
            {!desenhadas.get(e.id) && (
              <form action={excluirEntrega}>
                <input type="hidden" name="id" value={e.id} />
                <button className="text-xs text-red-600 hover:underline" title="Exclui e devolve ao estoque">Excluir</button>
              </form>
            )}
          </li>
        ))}
        {!linhas.length && (
          <VazioLista
            icone={HardHat}
            titulo="Nenhuma entrega ainda"
            texto="Registre a entrega de EPI; o trabalhador assina no celular e a ficha fica pronta para imprimir."
          />
        )}
      </ul>
    </div>
  );
}
