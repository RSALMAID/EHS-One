import { NextResponse } from "next/server";
import { STATUS_APR } from "@/lib/apr";
import { consultarAprs, csvDeAprs, lerFiltros } from "@/lib/aprConsulta";
import { requireOrg, usuarioLogado } from "@/lib/org";
import { registrarAcesso } from "@/lib/acessos";
import { createClient } from "@/lib/supabase/server";

/** Exporta a consulta de APRs (mesmos filtros da tela) em CSV, que o Excel abre. */
export async function GET(req: Request) {
  const org = await requireOrg();
  const supabase = await createClient();
  const user = await usuarioLogado();
  if (!user) return new NextResponse("Entre no sistema.", { status: 401 });
  const params = Object.fromEntries(new URL(req.url).searchParams) as Record<string, string>;
  const linhas = await consultarAprs(supabase, org.id, user.id, org.workerId, lerFiltros(params));
  await registrarAcesso(org.id, "exportacao", { o: "Consulta de APR", linhas: linhas.length });
  return new NextResponse(csvDeAprs(linhas, (s) => STATUS_APR[s] ?? s), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="aprs.csv"',
      "Cache-Control": "no-store",
    },
  });
}
