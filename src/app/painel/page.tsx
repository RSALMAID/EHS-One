import Link from "next/link";
import { BotaoImprimir } from "@/components/BotaoImprimir";
import { BarrasMes } from "@/components/graficos/BarrasMes";
import { PiramideBird } from "@/components/graficos/PiramideBird";
import { Sparkline } from "@/components/graficos/Sparkline";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { hoje } from "@/lib/datas";
import { STATUS_PT } from "@/lib/apr";
import { filtrosPainel, fmt, indicadores, MESES, pct } from "@/lib/indicadores";
import { SITUACAO_RISCO } from "@/lib/matriz";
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

/** Uma linha de número de um bloco; com link, abre a lista que gerou o número (só a equipe tem as listas). */
function Numero({ rotulo, valor, href, alerta }: { rotulo: string; valor: number | string; href?: string | null; alerta?: boolean }) {
  const v = (
    <span className={cn("tabular-nums font-semibold", alerta ? "text-red-700" : "text-slate-900")}>{valor}</span>
  );
  return (
    <li className="flex items-baseline justify-between gap-3 border-b border-slate-100 py-1.5 text-sm last:border-0">
      <span className="text-slate-600">{rotulo}</span>
      {href ? (
        <Link href={href} className="rounded px-1 hover:bg-emerald-50 hover:underline" title="Abrir a lista">
          {v}
        </Link>
      ) : (
        v
      )}
    </li>
  );
}

function Bloco({ titulo, descricao, children }: { titulo: string; descricao?: string; children: React.ReactNode }) {
  return (
    <Card className="break-inside-avoid">
      <CardHeader className="pb-2">
        <CardTitle>{titulo}</CardTitle>
        {descricao && <CardDescription>{descricao}</CardDescription>}
      </CardHeader>
      <CardContent>
        <ul>{children}</ul>
      </CardContent>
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
  // Links para as listas (só a equipe abre a Gestão). Datas do ano e setor do filtro, quando a lista aceita.
  const link = (href: string) => (equipe ? href : null);
  const doAno = `de=${ano}-01-01&ate=${ano}-12-31`;
  const doSetor = setor ? `&setor=${setor.id}` : "";
  const hht = d.total.hht;
  const a = d.acoes;
  const ap = d.aprPt;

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

      <section className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi
          titulo="Taxa de frequência (TF)"
          valor={fmt(d.tf)}
          detalhe={
            setor
              ? "Sem taxa por setor: as horas são da empresa ou da unidade."
              : hht
                ? `${d.total.comLesao} acidente(s) com lesão · ${fmt(hht, 0)} horas`
                : "Lance as horas trabalhadas para calcular."
          }
          serie={meses.map((m) => m.tf)}
          alerta={!!d.tf}
        />
        <Kpi
          titulo="Taxa de gravidade (TG)"
          valor={fmt(d.tg, 0)}
          detalhe={setor ? "Sem taxa por setor." : `${d.total.dias} dia(s) perdidos e debitados`}
          serie={meses.map((m) => m.tg)}
        />
        <Kpi titulo="Acidentes com afastamento" valor={String(d.total.comAfastamento)} alerta={d.total.comAfastamento > 0} />
        <Kpi
          titulo="Eventos e desvios"
          valor={String(eventosAno + desviosAno)}
          detalhe={`${eventosAno} eventos · ${desviosAno} desvios`}
          serie={meses.map((m) => m.eventos + m.desvios)}
        />
      </section>
      {!setor && d.total.mesesSemHht > 0 && (
        <p className="mt-2 text-xs text-amber-800">
          {d.total.mesesSemHht} mês(es) com acidente ou dias perdidos estão sem horas lançadas e ficam fora da TF e da TG.
          {equipe && (
            <>
              {" "}
              <Link href="/app/hht" className="underline">Lançar horas</Link>
            </>
          )}
        </p>
      )}
      {equipe && !setor && !hht && (
        <p className="mt-2 text-xs text-slate-600">
          TF e TG (NBR 14280) precisam das horas trabalhadas do mês.{" "}
          <Link href="/app/hht" className="text-emerald-700 underline">Lançar horas trabalhadas</Link>
        </p>
      )}

      <section className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {d.eventos && (
          <Bloco titulo="Eventos" descricao={`Situação atual · ${recorte}`}>
            <Numero rotulo="Em aberto" valor={d.eventos.abertos} href={link(`/app/eventos?estado=abertos${doSetor}`)} />
            <Numero rotulo="Em análise ou investigação" valor={d.eventos.emInvestigacao} />
            <Numero
              rotulo="Investigação fora do prazo"
              valor={d.eventos.investigacaoAtrasada}
              href={link(`/app/eventos?estado=atrasados${doSetor}`)}
              alerta={d.eventos.investigacaoAtrasada > 0}
            />
            <Numero rotulo={`Acidentes com lesão em ${ano}`} valor={d.total.comLesao} href={link(`/app/eventos?estado=todos&grupo=evento&${doAno}${doSetor}`)} />
          </Bloco>
        )}
        {a && (
          <Bloco titulo="Plano de ação" descricao="Situação atual · empresa toda">
            <Numero rotulo="Em aberto" valor={a.abertas} href={link("/app/acoes/todas?status=abertas")} />
            <Numero rotulo="Atrasadas" valor={a.atrasadas} href={link("/app/acoes/todas?status=atrasadas")} alerta={a.atrasadas > 0} />
            {a.aguardandoValidacao !== undefined && (
              <Numero rotulo="Aguardando validação" valor={a.aguardandoValidacao} href={link("/app/acoes/todas?status=aguardando_validacao")} />
            )}
            {a.reprogramadas !== undefined && <Numero rotulo="Em aberto com prazo reprogramado" valor={a.reprogramadas} />}
            <Numero
              rotulo={`Concluídas em ${ano}`}
              valor={a.noPrazo !== undefined && a.concluidasNoAno ? `${a.concluidasNoAno} · ${pct(a.noPrazo, a.concluidasNoAno)}% no prazo` : a.concluidasNoAno}
              href={link("/app/acoes/todas?status=concluida")}
            />
            {a.eficaciaPendente !== undefined && (
              <Numero
                rotulo="Eficácia a verificar"
                valor={a.eficaciaVencida ? `${a.eficaciaPendente} · ${a.eficaciaVencida} vencida(s)` : a.eficaciaPendente}
                href={link("/app/acoes/todas?status=eficacia")}
                alerta={!!a.eficaciaVencida}
              />
            )}
            {a.eficazes !== undefined && (
              <Numero
                rotulo={`Eficácia avaliada em ${ano}`}
                valor={a.eficazes + (a.naoEficazes ?? 0) ? `${pct(a.eficazes, a.eficazes + (a.naoEficazes ?? 0))}% eficazes` : "—"}
              />
            )}
            {a.porOrigem && (
              <Numero
                rotulo="Em aberto por origem"
                valor={`Eventos ${a.porOrigem.ocorrencia} · Checklists ${a.porOrigem.inspecao} · PGR ${a.porOrigem.pgr}`}
              />
            )}
          </Bloco>
        )}
        {d.pgr && (
          <Bloco titulo="Inventário de riscos (PGR)" descricao={`Matriz ${d.pgr.tamanho}x${d.pgr.tamanho} · ${recorte}`}>
            {d.pgr.porFaixa.map((f, k) => (
              <Numero
                key={f.nome}
                rotulo={`Risco ${f.nome.toLowerCase()}`}
                valor={f.n}
                href={link("/app/pgr/inventario")}
                alerta={k === d.pgr!.porFaixa.length - 1 && f.n > 0}
              />
            ))}
            <Numero rotulo="A reavaliar (matriz mudou)" valor={d.pgr.reavaliar} href={link("/app/pgr/inventario")} alerta={d.pgr.reavaliar > 0} />
            <Numero
              rotulo="Por situação"
              valor={
                Object.entries(d.pgr.porSituacao)
                  .map(([k, n]) => `${SITUACAO_RISCO[k] ?? k} ${n}`)
                  .join(" · ") || "—"
              }
            />
          </Bloco>
        )}
        {ap && (
          <Bloco titulo="APR e PT" descricao={`APR pela data planejada, PT pelo início · ${recorte}`}>
            <Numero rotulo="APR em execução agora" valor={ap.aprEmExecucao} href={link(`/app/apr?aba=todas&estado=em_execucao${doSetor}`)} />
            <Numero rotulo="APR em revisão" valor={ap.aprEmRevisao} href={link(`/app/apr?aba=todas&estado=aguardando_aprovacao${doSetor}`)} />
            <Numero rotulo={`APR de ${ano}`} valor={ap.aprAno} href={link(`/app/apr?aba=todas&${doAno}${doSetor}`)} />
            {(ap.aprPorSituacao.expirada ?? 0) > 0 && (
              <Numero
                rotulo={`APR expiradas em ${ano}`}
                valor={ap.aprPorSituacao.expirada}
                href={link(`/app/apr?aba=todas&estado=expirada&${doAno}${doSetor}`)}
                alerta
              />
            )}
            <Numero rotulo="PT liberadas agora" valor={ap.ptLiberadas} href={link(`/app/pt?estado=liberada${doSetor}`)} />
            <Numero rotulo="PT suspensas" valor={ap.ptSuspensas} href={link(`/app/pt?estado=suspensa${doSetor}`)} alerta={ap.ptSuspensas > 0} />
            <Numero
              rotulo={`PT de ${ano}`}
              valor={
                ap.ptAno
                  ? `${ap.ptAno} · ${Object.entries(ap.ptPorSituacao)
                      .map(([k, n]) => `${STATUS_PT[k] ?? k} ${n}`)
                      .join(" · ")}`
                  : 0
              }
              href={link(`/app/pt?estado=todas&${doAno}${doSetor}`)}
            />
          </Bloco>
        )}
        {d.epi && (
          <Bloco titulo="EPI" descricao="Cadastro: empresa toda · entregas: recorte do filtro">
            <Numero rotulo={`Entregas em ${ano}`} valor={`${d.epi.entregasAno} (${d.epi.unidadesAno} unidade(s))`} href={link("/app/epi/entregas")} />
            <Numero rotulo="EPIs com CA vencido, suspenso ou cancelado" valor={d.epi.caVencido} href={link("/app/epi")} alerta={d.epi.caVencido > 0} />
            <Numero rotulo="CA vence em 30 dias" valor={d.epi.caVence30} href={link("/app/epi")} />
            <Numero rotulo="Estoque baixo" valor={d.epi.estoqueBaixo} href={link("/app/epi")} alerta={d.epi.estoqueBaixo > 0} />
          </Bloco>
        )}
        {d.inspecoes && (
          <Bloco titulo="Checklists" descricao={`${ano} · ${recorte}`}>
            <Numero rotulo="Atendimento (Sim ÷ Sim + Não)" valor={d.inspecoes.atendimento === null ? "—" : `${d.inspecoes.atendimento}%`} />
            <Numero rotulo="Concluídos" valor={d.inspecoes.concluidas} href={link("/app/inspecoes")} />
            <Numero rotulo="Respostas “Não”" valor={d.inspecoes.naoConformidades} alerta={d.inspecoes.naoConformidades > 0} />
          </Bloco>
        )}
      </section>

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
          <CardDescription>Eventos, desvios, acidentes, horas trabalhadas e taxas por mês</CardDescription>
        </CardHeader>
        <CardContent>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-right text-xs text-slate-500">
                <th className="px-2 py-1 text-left font-medium">Mês</th>
                <th className="px-2 py-1 font-medium">Eventos</th>
                <th className="px-2 py-1 font-medium">Desvios</th>
                <th className="px-2 py-1 font-medium">Com lesão</th>
                <th className="px-2 py-1 font-medium">Com afastamento</th>
                <th className="px-2 py-1 font-medium">Dias</th>
                <th className="px-2 py-1 font-medium">Horas</th>
                <th className="px-2 py-1 font-medium">TF</th>
                <th className="px-2 py-1 font-medium">TG</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {d.meses.map((m) => (
                <tr key={m.mes} className="border-b border-slate-100 text-right">
                  <td className="px-2 py-1 text-left">{MESES[m.mes]}</td>
                  <td className="px-2 py-1">{m.eventos}</td>
                  <td className="px-2 py-1">{m.desvios}</td>
                  <td className="px-2 py-1">{m.comLesao}</td>
                  <td className="px-2 py-1">{m.comAfastamento}</td>
                  <td className="px-2 py-1">{m.dias}</td>
                  <td className="px-2 py-1">{fmt(m.hht, 0)}</td>
                  <td className="px-2 py-1">{fmt(m.tf)}</td>
                  <td className="px-2 py-1">{fmt(m.tg, 0)}</td>
                </tr>
              ))}
              <tr className="text-right font-semibold">
                <td className="px-2 py-1 text-left">Total</td>
                <td className="px-2 py-1">{eventosAno}</td>
                <td className="px-2 py-1">{desviosAno}</td>
                <td className="px-2 py-1">{d.total.comLesao}</td>
                <td className="px-2 py-1">{d.total.comAfastamento}</td>
                <td className="px-2 py-1">{d.total.dias}</td>
                <td className="px-2 py-1">{fmt(hht, 0)}</td>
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
          <a href={exportar("indicadores")} className="btn-ghost">Indicadores (Excel, uma aba por bloco)</a>
          <a href={exportar("indicadores", "csv")} className="btn-ghost">Indicadores (CSV)</a>
          {equipe && (
            <>
              <Link href="/app/hht" className="btn-ghost">Horas trabalhadas</Link>
              <a href={exportar("eventos")} className="btn-ghost">Eventos de {ano}</a>
              <a href={exportar("acoes")} className="btn-ghost">Ações</a>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
