import { VazioLista } from "@/components/EstadoVazio";
import { MessagesSquare } from "lucide-react";
import Link from "next/link";
import { Erro } from "@/components/Erro";
import { modelosDaBiblioteca, porCategoria } from "@/lib/biblioteca";
import { dataBR, hoje } from "@/lib/datas";
import { numeroDds } from "@/lib/dds";
import { requireOrg } from "@/lib/org";
import { opcoesSetor } from "@/lib/setores";
import { createClient } from "@/lib/supabase/server";
import { criarDds } from "./actions";

type Props = { searchParams: Promise<{ erro?: string; tema?: string }> };
type ConteudoDds = { tema: string; texto: string };

export default async function DdsPage({ searchParams }: Props) {
  const { erro, tema } = await searchParams;
  const biblioteca = await modelosDaBiblioteca<ConteudoDds>("dds");
  const escolhido = biblioteca.find((m) => m.code === tema)?.content;
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ data }, setores] = await Promise.all([
    supabase
      .from("dds_talks")
      .select("id, number, title, held_on, status, facilitator, sectors(name), dds_attendances(confirmed_at)")
      .eq("organization_id", org.id)
      .order("held_on", { ascending: false })
      .limit(100),
    opcoesSetor(org.id),
  ]);
  const lista = (data ?? []) as unknown as {
    id: string;
    number: number;
    title: string;
    held_on: string;
    status: string;
    facilitator: string | null;
    sectors: { name: string } | null;
    dds_attendances: { confirmed_at: string | null }[];
  }[];

  return (
    <div>
      <h1 className="titulo">DDS</h1>
      <p className="mt-1 text-sm text-slate-600">
        Diálogo Diário de Segurança. Registre o tema e quem participou; cada trabalhador confirma a presença no próprio
        celular (Meu EHS), ou você marca aqui. Para ter o registro em papel, imprima a lista.
      </p>
      <Erro mensagem={erro} />

      {biblioteca.length > 0 && (
        <form method="get" action="/app/dds#novo" className="mt-4 flex flex-wrap items-end gap-2 text-sm">
          <label className="min-w-64 flex-1">
            Usar um tema da Biblioteca EHS One ({biblioteca.length} DDS prontos)
            <select name="tema" defaultValue={tema ?? ""} className="input mt-1">
              <option value="">—</option>
              {porCategoria(biblioteca).map(([cat, lista]) => (
                <optgroup key={cat} label={cat}>
                  {lista.map((m) => (
                    <option key={m.code} value={m.code}>{m.title}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <button className="btn-ghost">Preencher</button>
        </form>
      )}

      <form key={tema ?? "novo"} id="novo" action={criarDds} className="mt-4 scroll-mt-20 grid gap-3 rounded-xl border border-slate-200 bg-white shadow-sm p-4 text-sm sm:grid-cols-2">
        <label className="sm:col-span-2">
          Tema
          <input name="titulo" required defaultValue={escolhido?.tema ?? ""} className="input mt-1" placeholder="Ex.: uso correto do protetor auricular" />
        </label>
        <label className="sm:col-span-2">
          Conteúdo (o que foi falado; aparece no celular dos participantes)
          <textarea name="conteudo" rows={escolhido ? 8 : 3} defaultValue={escolhido?.texto ?? ""} className="input mt-1" />
        </label>
        <label>
          Data
          <input name="data" type="date" defaultValue={hoje()} className="input mt-1" />
        </label>
        <label>
          Setor (já inclui o pessoal do setor)
          <select name="setor" className="input mt-1" defaultValue="">
            <option value="">—</option>
            {setores.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
        </label>
        <label className="sm:col-span-2">
          Quem conduziu
          <input name="facilitador" className="input mt-1" />
        </label>
        <div className="sm:col-span-2">
          <button className="btn">Registrar DDS</button>
        </div>
      </form>

      <ul className="mt-6 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm text-sm">
        {lista.map((d) => {
          const ok = d.dds_attendances.filter((a) => a.confirmed_at).length;
          return (
            <li key={d.id} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3">
              <Link href={`/app/dds/${d.id}`} className="font-medium text-emerald-800 underline">
                {numeroDds(d.number)} · {d.title}
              </Link>
              <span className="text-xs text-slate-500">
                {dataBR(d.held_on)}
                {d.sectors ? ` · ${d.sectors.name}` : ""} · {ok}/{d.dds_attendances.length} presenças ·{" "}
                {d.status === "aberto" ? "aberto" : "encerrado"}
              </span>
            </li>
          );
        })}
        {!lista.length && (
          <VazioLista
            icone={MessagesSquare}
            titulo="Nenhum DDS ainda"
            texto="Registre o diálogo de segurança; cada participante confirma a presença no próprio celular."
            acao={{ texto: "Registrar DDS", href: "/app/dds#novo" }}
          />
        )}
      </ul>
    </div>
  );
}
