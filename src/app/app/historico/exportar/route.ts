import { NextResponse, type NextRequest } from "next/server";
import { registrarAcesso } from "@/lib/acessos";
import { NOME_TABELA, OPERACAO, resumo, TIPO_ACESSO } from "@/lib/historico";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { planilhaXlsx } from "@/lib/xlsx";
import { buscarHistorico, lerFiltros, pessoasDaEmpresa } from "../dados";

const hora = (s: string) => new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });

/** Exporta o Histórico (mesmos filtros da tela) para Excel. */
export async function GET(req: NextRequest) {
  const org = await requireOrg();
  if (!["proprietario", "admin_ehs", "auditor"].includes(org.role)) return new NextResponse("Sem acesso", { status: 403 });
  const f = lerFiltros(Object.fromEntries(req.nextUrl.searchParams));
  const supabase = await createClient();
  const [{ alteracoes, acessos }, nome] = await Promise.all([buscarHistorico(supabase, org.id, f), pessoasDaEmpresa(supabase, org.id)]);
  const linhas =
    f.ver === "acessos"
      ? [
          ["Quando", "Quem", "O quê", "Detalhe"],
          ...acessos.map((a) => [hora(a.at), a.kind === "qr_publico" ? "Público (sem login)" : nome(a.user_id), TIPO_ACESSO[a.kind] ?? a.kind, JSON.stringify(a.detail)]),
        ]
      : [
          ["Quando", "Quem", "O quê", "Onde", "Registro", "Motivo"],
          ...alteracoes.map((a) => [
            hora(a.changed_at),
            nome(a.changed_by),
            OPERACAO[a.operation] ?? a.operation,
            NOME_TABELA[a.table_name] ?? a.table_name,
            resumo(a.new_data ?? a.old_data),
            a.justification,
          ]),
        ];
  await registrarAcesso(org.id, "exportacao", { o: `Histórico (${f.ver})`, linhas: linhas.length - 1 });
  return new NextResponse(Buffer.from(planilhaXlsx("Histórico", linhas)), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="historico-${f.ver}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
