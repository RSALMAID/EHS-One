import { NextResponse } from "next/server";
import { registrarAcesso } from "@/lib/acessos";
import { consultarAcoes, csvDeAcoes, lerFiltrosAcao } from "@/lib/acaoConsulta";
import { requireOrg, usuarioLogado } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";

/** Exporta a consulta de ações (mesmos filtros da tela) em CSV, que o Excel abre. */
export async function GET(req: Request) {
  const org = await requireOrg();
  const supabase = await createClient();
  const user = await usuarioLogado();
  if (!user) return new NextResponse("Entre no sistema.", { status: 401 });
  const params = Object.fromEntries(new URL(req.url).searchParams) as Record<string, string>;
  const { linhas } = await consultarAcoes(supabase, org.id, lerFiltrosAcao(params));
  await registrarAcesso(org.id, "exportacao", { o: "Consulta de ações", linhas: linhas.length });
  return new NextResponse(csvDeAcoes(linhas), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="acoes.csv"',
      "Cache-Control": "no-store",
    },
  });
}
