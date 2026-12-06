import { NextResponse, type NextRequest } from "next/server";
import { hoje } from "@/lib/datas";
import { TIPOS_EVENTO } from "@/lib/eventos";
import { STATUS_ACAO } from "@/lib/acoes";
import { STATUS_APR, STATUS_PT } from "@/lib/apr";
import { indicadores, MESES, pct, type Indicadores } from "@/lib/indicadores";
import { SITUACAO_RISCO } from "@/lib/matriz";
import { liberado, modulosLiberados } from "@/lib/modulos";
import { ehEquipe, requireOrg, vePainel } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { pastaXlsx, planilhaXlsx, type Celula } from "@/lib/xlsx";
import { registrarAcesso } from "@/lib/acessos";

/** CSV com ";" e BOM, que o Excel em português abre direto com acentos. */
function csv(linhas: (string | number | null | undefined)[][]) {
  const cel = (v: string | number | null | undefined) => {
    if (v === null || v === undefined) return "";
    const s = typeof v === "number" ? v.toLocaleString("pt-BR", { maximumFractionDigits: 4, useGrouping: false }) : v;
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return "﻿" + linhas.map((l) => l.map(cel).join(";")).join("\r\n");
}

export async function GET(req: NextRequest) {
  const org = await requireOrg();
  const sp = req.nextUrl.searchParams;
  const tipo = sp.get("tipo") ?? "indicadores";
  // O executivo só exporta os indicadores consolidados; listas com nomes e relatos ficam com a equipe.
  const pode = ehEquipe(org.role) || (vePainel(org.role) && tipo === "indicadores");
  if (!pode || !liberado(await modulosLiberados(org.id), "dashboard")) {
    return new NextResponse("Sem acesso", { status: 403 });
  }
  const formato = sp.get("formato") === "xlsx" ? "xlsx" : "csv";
  const anoAtual = Number(hoje().slice(0, 4));
  const pedido = Number(sp.get("ano"));
  const ano = pedido >= 2000 && pedido <= anoAtual ? pedido : anoAtual;
  const supabase = await createClient();
  let linhas: (string | number | null | undefined)[][];

  if (tipo === "eventos") {
    const { data } = await supabase
      .from("events")
      .select("number, kind, status, occurred_at, location, description, lost_days, debited_days, sectors(name)")
      .eq("organization_id", org.id)
      .gte("occurred_at", `${ano}-01-01`)
      .lt("occurred_at", `${ano + 1}-01-01`)
      .order("occurred_at");
    linhas = [
      ["Número", "Data", "Tipo", "Situação", "Setor", "Local", "Descrição", "Dias perdidos", "Dias debitados"],
      ...((data ?? []) as unknown as {
        number: number;
        kind: string;
        status: string;
        occurred_at: string;
        location: string | null;
        description: string;
        lost_days: number | null;
        debited_days: number | null;
        sectors: { name: string } | null;
      }[]).map((e) => [
        `E-${String(e.number).padStart(4, "0")}`,
        new Date(e.occurred_at).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }),
        TIPOS_EVENTO[e.kind]?.nome ?? e.kind,
        e.status,
        e.sectors?.name,
        e.location,
        e.description,
        e.lost_days,
        e.debited_days,
      ]),
    ];
  } else if (tipo === "acoes") {
    const { data } = await supabase
      .from("actions")
      .select("number, origin, problem, action, due_date, status, closed_at, workers(full_name), action_plans(title)")
      .eq("organization_id", org.id)
      .order("number");
    linhas = [
      ["Número", "Plano", "Origem", "Problema", "Ação", "Responsável", "Prazo", "Situação", "Concluída em"],
      ...((data ?? []) as unknown as {
        number: number;
        origin: string;
        problem: string;
        action: string;
        due_date: string | null;
        status: string;
        closed_at: string | null;
        workers: { full_name: string } | null;
        action_plans: { title: string } | null;
      }[]).map((a) => [
        `#${String(a.number).padStart(4, "0")}`,
        a.action_plans?.title,
        a.origin,
        a.problem,
        a.action,
        a.workers?.full_name,
        a.due_date,
        STATUS_ACAO[a.status] ?? a.status,
        a.closed_at?.slice(0, 10),
      ]),
    ];
  } else {
    const d = await indicadores(org.id, ano, { unidade: sp.get("unidade"), setor: sp.get("setor") });
    linhas = mesAMes(d, ano);
    if (formato === "xlsx") {
      // Uma aba por bloco do painel (só os blocos dos módulos liberados).
      const abas = [{ nome: "Mês a mês", linhas }, ...blocos(d, ano)];
      await registrarAcesso(org.id, "exportacao", { o: `Painel: indicadores ${ano}`, linhas: linhas.length - 1 });
      return new NextResponse(Buffer.from(pastaXlsx(abas)), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="ehs-one-indicadores-${ano}.xlsx"`,
          "Cache-Control": "no-store",
        },
      });
    }
  }

  await registrarAcesso(org.id, "exportacao", { o: `Painel: ${tipo} ${ano}`, linhas: linhas.length - 1 });
  if (formato === "xlsx") {
    return new NextResponse(Buffer.from(planilhaXlsx(tipo, linhas)), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="ehs-one-${tipo}-${ano}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  }
  return new NextResponse(csv(linhas), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="ehs-one-${tipo}-${ano}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}

const n2 = (v: number | null) => (v === null ? null : Math.round(v * 100) / 100);

/** Eventos, horas e taxas mês a mês (TF e TG pela NBR 14280). */
function mesAMes(d: Indicadores, ano: number): Celula[][] {
  return [
    ["Mês", "Eventos", "Desvios", "Acidentes com lesão", "Com afastamento", "Dias perdidos + debitados", "Horas trabalhadas", "TF", "TG"],
    ...d.meses.map((m) => [`${MESES[m.mes]}/${ano}`, m.eventos, m.desvios, m.comLesao, m.comAfastamento, m.dias, m.hht, n2(m.tf), n2(m.tg)]),
    [
      `Total ${ano}`,
      d.meses.reduce((s, m) => s + m.eventos, 0),
      d.meses.reduce((s, m) => s + m.desvios, 0),
      d.total.comLesao,
      d.total.comAfastamento,
      d.total.dias,
      d.total.hht,
      n2(d.tf),
      n2(d.tg),
    ],
  ];
}

/** Abas dos blocos: indicador e valor. */
function blocos(d: Indicadores, ano: number) {
  const abas: { nome: string; linhas: Celula[][] }[] = [];
  const cab: Celula[] = ["Indicador", "Valor"];
  if (d.eventos) {
    abas.push({
      nome: "Eventos",
      linhas: [
        cab,
        ["Eventos em aberto", d.eventos.abertos],
        ["Em análise ou investigação", d.eventos.emInvestigacao],
        ["Investigação fora do prazo", d.eventos.investigacaoAtrasada],
        ...Object.entries(d.porTipo).map(([k, n]): Celula[] => [`${TIPOS_EVENTO[k]?.nome ?? k} em ${ano}`, n]),
      ],
    });
  }
  const a = d.acoes;
  if (a) {
    abas.push({
      nome: "Plano de ação",
      linhas: [
        cab,
        ["Em aberto", a.abertas],
        ["Atrasadas", a.atrasadas],
        ["Aguardando validação", a.aguardandoValidacao],
        ["Em aberto com prazo reprogramado", a.reprogramadas],
        [`Concluídas em ${ano}`, a.concluidasNoAno],
        [`Concluídas no prazo em ${ano} (%)`, a.noPrazo === undefined ? null : pct(a.noPrazo, a.concluidasNoAno)],
        ["Eficácia a verificar", a.eficaciaPendente],
        ["Eficácia vencida", a.eficaciaVencida],
        [`Eficazes em ${ano}`, a.eficazes],
        [`Não eficazes em ${ano}`, a.naoEficazes],
        ["Em aberto de eventos", a.porOrigem?.ocorrencia],
        ["Em aberto de checklists", a.porOrigem?.inspecao],
        ["Em aberto do PGR", a.porOrigem?.pgr],
      ],
    });
  }
  if (d.pgr) {
    abas.push({
      nome: "PGR",
      linhas: [
        cab,
        ["Matriz", `${d.pgr.tamanho}x${d.pgr.tamanho}`],
        ["Riscos (sem os eliminados)", d.pgr.total],
        ...d.pgr.porFaixa.map((f): Celula[] => [`Risco ${f.nome.toLowerCase()}`, f.n]),
        ["A reavaliar (matriz mudou)", d.pgr.reavaliar],
        ...Object.entries(d.pgr.porSituacao).map(([k, n]): Celula[] => [`Situação: ${SITUACAO_RISCO[k] ?? k}`, n]),
      ],
    });
  }
  if (d.aprPt) {
    const x = d.aprPt;
    abas.push({
      nome: "APR e PT",
      linhas: [
        cab,
        ["APR em execução agora", x.aprEmExecucao],
        ["APR em revisão", x.aprEmRevisao],
        [`APR de ${ano}`, x.aprAno],
        ...Object.entries(x.aprPorSituacao).map(([k, n]): Celula[] => [`APR ${ano}: ${STATUS_APR[k] ?? k}`, n]),
        ["PT liberadas agora", x.ptLiberadas],
        ["PT suspensas", x.ptSuspensas],
        [`PT de ${ano}`, x.ptAno],
        ...Object.entries(x.ptPorSituacao).map(([k, n]): Celula[] => [`PT ${ano}: ${STATUS_PT[k] ?? k}`, n]),
      ],
    });
  }
  if (d.epi) {
    abas.push({
      nome: "EPI",
      linhas: [
        cab,
        [`Entregas em ${ano}`, d.epi.entregasAno],
        [`Unidades entregues em ${ano}`, d.epi.unidadesAno],
        ["EPIs ativos no cadastro", d.epi.itens],
        ["CA vencido, suspenso ou cancelado", d.epi.caVencido],
        ["CA vence em 30 dias", d.epi.caVence30],
        ["Estoque baixo", d.epi.estoqueBaixo],
      ],
    });
  }
  if (d.inspecoes) {
    abas.push({
      nome: "Checklists",
      linhas: [
        cab,
        [`Atendimento em ${ano} (%)`, d.inspecoes.atendimento],
        ["Concluídos", d.inspecoes.concluidas],
        ["Respostas Não", d.inspecoes.naoConformidades],
        ...d.inspecoes.atendimentoMes.map((v, i): Celula[] => [`Atendimento ${MESES[i]}/${ano} (%)`, v]),
      ],
    });
  }
  return abas;
}
