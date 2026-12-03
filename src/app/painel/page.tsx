import Link from "next/link";
import { BotaoImprimir } from "@/components/BotaoImprimir";
import { BarrasMes } from "@/components/graficos/BarrasMes";
import { PiramideBird } from "@/components/graficos/PiramideBird";
import { Sparkline } from "@/components/graficos/Sparkline";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { hoje } from "@/lib/datas";
import { filtrosPainel, fmt, indicadores, MESES } from "@/lib/indicadores";
import { ehEquipe, requireOrg } from "@/lib/org";
import { cn } from "@/lib/utils";

type Props = { searchParams: Promise<{ ano?: string; unidade?: string; setor?: string }> };

function Kpi({
  titulo,
  valor,
  detalhe,
  serie,
  alerta,
}: {
  titulo: string;
  valor: string;
  detalhe?: string;
  serie?: (number | null)[];
  alerta?: boolean;
}) {
  return (
    <Card className={cn("p-4", alerta && "border-red-300 bg-red-50")}>
      <p className="text-xs font-medium text-slate-500">{titulo}</p>
      <div className="mt-1 flex items-end justify-between gap-2">
        <p className="text-2xl font-semibold tabular-nums text-slate-900">{valor}</p>
        {serie && serie.some((v) => v !== null && v > 0) && <Sparkline valores={serie} rotulo={titulo} />}
      </div>
      {detalhe && <p className="mt-1 text-xs text-slate-600">{detalhe}</p>}
    </Card>
  );
}

export default async function PainelPage({ searchParams }: Props) {
  const sp = await searchParams;
  const h = hoje();
  const anoAtual = Number(h.slice(0, 4));
  const ano = Number(sp.ano) >= 2000 && Number(sp.ano) <= anoAtual ? Number(sp.ano) : anoAtual;
  const org = await requireOrg();
  const equipe = ehEquipe(org.role);
  const filtros = await filtrosPainel(org.id);
  const unidade = filtros.unidades.find((u) => u.id === sp.unidade) ?? null;
  const setores = unidade ? filtros.setores.filter((s) => s.unidade === unidade.id) : filtros.setores;
  const setor = setores.find((s) => s.id === sp.setor) ?? null;
  const d = await indicadores(org.id, ano, { unidade: unidade?.id, setor: setor?.id });

  // Até o mês atual no ano corrente; o ano inteiro nos anteriores.
  const ate = ano === anoAtual ? Number(h.slice(5, 7)) : 12;
  const meses = d.meses.slice(0, ate);
  const eventosAno = d.meses.reduce((s, m) => s + m.eventos, 0);
  const desviosAno = d.meses.reduce((s, m) => s + m.desvios, 0);
  const p = d.porTipo;
  const bird = [
    { nome: "Acidente com afastamento", n: p.acidente_com_afastamento ?? 0 },
    { nome: "Acidente sem afastamento", n: p.acidente_sem_afastamento ?? 0 },
    { nome: "Primeiros socorros e danos materiais", n: (p.primeiros_socorros ?? 0) + (p.incidente ?? 0) },
    { nome: "Quase acidentes", n: p.quase_acidente ?? 0 },
    { nome: "Desvios (atos e condições inseguras)", n: (p.desvio_seguranca ?? 0) + (p.desvio_ambiental ?? 0) },
  ];

  const recorte = setor ? `setor ${setor.nome}` : unidade ? `unidade ${unidade.nome}` : "empresa toda";
  const qs = new URLSearchParams({ ano: String(ano) });
  if (unidade) qs.set("unidade", unidade.id);
  if (setor) qs.set("setor", setor.id);
  const exportar = (tipo: string, formato: "xlsx" | "csv" = "xlsx") => `/painel/exportar?tipo=${tipo}&formato=${formato}&${qs}`;
  const anos = Array.from({ length: 5 }, (_, i) => anoAtual - 4 + i);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="titulo">Indicadores de {ano}</h1>
          <p className="subtitulo">Recorte: {recorte}.</p>
        </div>
        <div className="print:hidden">
          <BotaoImprimir />
        </div>
      </div>

      <form method="get" className="mt-4 flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-3 print:hidden">
        <label className="text-xs text-slate-600">
          Ano
          <select name="ano" defaultValue={ano} className="input mt-1 w-28">
            {anos.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
        </label>
        <label className="text-xs text-slate-600">
          Unidade
          <select name="unidade" defaultValue={unidade?.id ?? ""} className="input mt-1 w-52">
            <option value="">Empresa toda</option>
            {filtros.unidades.map((u) => (
              <option key={u.id} value={u.id}>{u.nome}</option>
            ))}
          </select>
        </label>
        <label className="text-xs text-slate-600">
          Setor
          <select name="setor" defaultValue={setor?.id ?? ""} className="input mt-1 w-52">
            <option value="">Todos os setores</option>
            {setores.map((s) => (
              <option key={s.id} value={s.id}>{s.nome}</option>
            ))}
          </select>
        </label>
        <button className="btn">Aplicar</button>
        {(unidade || setor || ano !== anoAtual) && (
          <Link href="/painel" className="py-2 text-sm text-emerald-700 hover:underline">Limpar</Link>
        )}
      </form>

      {setor ? (
        <p className="mt-3 rounded-md bg-sky-50 px-3 py-2 text-sm text-sky-900">
          As taxas TF e TG não saem por setor, porque o HHT é lançado por empresa ou por unidade. Os outros números são do setor.
        </p>
      ) : !d.total.hht ? (
        <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Sem HHT lançado em {ano}{unidade ? ` para a unidade ${unidade.nome}` : ""}: as taxas não podem ser calculadas.
          {equipe && (
            <>
              {" "}
              <Link href="/app/hht" className="underline">Lançar HHT</Link>.
            </>
          )}
        </p>
      ) : d.total.mesesSemHht > 0 ? (
        <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          {d.total.mesesSemHht} mês(es) com acidente não têm HHT lançado: a taxa do ano fica maior do que a real.
          {equipe && (
            <>
              {" "}
              <Link href="/app/hht" className="underline">Lançar HHT</Link>.
            </>
          )}
        </p>
      ) : null}

      <section className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi titulo="Taxa de frequência (TF)" valor={fmt(d.tf)} detalhe={`${d.total.comLesao} acidente(s) com lesão`} serie={meses.map((m) => m.tf)} />
        <Kpi titulo="Taxa de gravidade (TG)" valor={fmt(d.tg, 0)} detalhe={`${d.total.dias} dia(s) perdidos e debitados`} serie={meses.map((m) => m.tg)} />
        <Kpi titulo="Acidentes com afastamento" valor={String(d.total.comAfastamento)} alerta={d.total.comAfastamento > 0} />
        <Kpi titulo="HHT do ano" valor={fmt(d.total.hht, 0)} detalhe={setor ? "não se aplica ao setor" : undefined} />
        <Kpi
          titulo="Eventos e desvios"
          valor={String(eventosAno + desviosAno)}
          detalhe={`${eventosAno} eventos · ${desviosAno} desvios`}
          serie={meses.map((m) => m.eventos + m.desvios)}
        />
        <Kpi
          titulo="Ações em aberto"
          valor={String(d.acoes.abertas)}
          detalhe={`${d.acoes.atrasadas} atrasada(s) · ${d.acoes.concluidasNoAno} concluída(s) no ano · empresa toda`}
          alerta={d.acoes.atrasadas > 0}
        />
        <Kpi
          titulo="Conformidade das inspeções"
          valor={d.inspecoes.conformidade === null ? "—" : `${d.inspecoes.conformidade}%`}
          detalhe={`${d.inspecoes.concluidas} concluída(s) · ${d.inspecoes.naoConformidades} não conforme(s)`}
          serie={d.conformidadeMes.slice(0, ate)}
        />
        <Kpi titulo="DDS realizados" valor={String(d.dds.realizados)} detalhe={`${d.dds.presencas} presença(s) confirmada(s)`} serie={d.ddsMes.slice(0, ate)} />
      </section>
      <p className="mt-2 text-xs text-slate-500">
        TF = acidentes com lesão × 1.000.000 ÷ HHT. TG = (dias perdidos + dias debitados) × 1.000.000 ÷ HHT (NBR 14280).
      </p>

      <div className="mt-5 grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Eventos e desvios por mês</CardTitle>
            <CardDescription>{ano}, {recorte}, registros não cancelados</CardDescription>
          </CardHeader>
          <CardContent>
            {eventosAno + desviosAno === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">Nenhum evento ou desvio neste recorte.</p>
            ) : (
              <BarrasMes serieA="Eventos" serieB="Desvios" dados={meses.map((m) => ({ mes: MESES[m.mes], a: m.eventos, b: m.desvios }))} />
            )}
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Pirâmide de Bird</CardTitle>
            <CardDescription>Do mais grave ao mais frequente</CardDescription>
          </CardHeader>
          <CardContent>
            {eventosAno + desviosAno === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">A pirâmide aparece quando houver registros.</p>
            ) : (
              <PiramideBird niveis={bird} />
            )}
          </CardContent>
        </Card>
      </div>

      <Card className="mt-4 overflow-x-auto">
        <CardHeader>
          <CardTitle>Mês a mês</CardTitle>
          <CardDescription>HHT, acidentes e taxas por mês</CardDescription>
        </CardHeader>
        <CardContent>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-right text-xs text-slate-500">
                <th className="px-2 py-1 text-left font-medium">Mês</th>
                <th className="px-2 py-1 font-medium">Trabalhadores</th>
                <th className="px-2 py-1 font-medium">HHT</th>
                <th className="px-2 py-1 font-medium">Com lesão</th>
                <th className="px-2 py-1 font-medium">Com afastamento</th>
                <th className="px-2 py-1 font-medium">Dias</th>
                <th className="px-2 py-1 font-medium">TF</th>
                <th className="px-2 py-1 font-medium">TG</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {d.meses.map((m) => (
                <tr key={m.mes} className="border-b border-slate-100 text-right">
                  <td className="px-2 py-1 text-left">{MESES[m.mes]}</td>
                  <td className="px-2 py-1">{m.trabalhadores ?? "—"}</td>
                  <td className="px-2 py-1">{fmt(m.hht, 0)}</td>
                  <td className="px-2 py-1">{m.comLesao}</td>
                  <td className="px-2 py-1">{m.comAfastamento}</td>
                  <td className="px-2 py-1">{m.dias}</td>
                  <td className="px-2 py-1">{fmt(m.tf)}</td>
                  <td className="px-2 py-1">{fmt(m.tg, 0)}</td>
                </tr>
              ))}
              <tr className="text-right font-semibold">
                <td className="px-2 py-1 text-left">Total</td>
                <td className="px-2 py-1" />
                <td className="px-2 py-1">{fmt(d.total.hht, 0)}</td>
                <td className="px-2 py-1">{d.total.comLesao}</td>
                <td className="px-2 py-1">{d.total.comAfastamento}</td>
                <td className="px-2 py-1">{d.total.dias}</td>
                <td className="px-2 py-1">{fmt(d.tf)}</td>
                <td className="px-2 py-1">{fmt(d.tg, 0)}</td>
              </tr>
            </tbody>
          </table>
        </CardContent>
      </Card>

      <section className="mt-6 print:hidden">
        <h2 className="font-semibold text-slate-900">Exportar</h2>
        <div className="mt-2 flex flex-wrap gap-2 text-sm">
          <a href={exportar("indicadores")} className="btn-ghost">Indicadores (Excel)</a>
          <a href={exportar("indicadores", "csv")} className="btn-ghost">Indicadores (CSV)</a>
          {equipe && (
            <>
              <a href={exportar("eventos")} className="btn-ghost">Eventos de {ano}</a>
              <a href={exportar("acoes")} className="btn-ghost">Ações</a>
              <a href={exportar("hht")} className="btn-ghost">HHT</a>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
