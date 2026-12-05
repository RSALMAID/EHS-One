import { NextResponse } from "next/server";
import { registrarAcesso } from "@/lib/acessos";
import { requireOrg, usuarioLogado } from "@/lib/org";
import { consultarPts, csvDePts, lerFiltrosPt } from "@/lib/ptConsulta";
import { createClient } from "@/lib/supabase/server";

/** Exporta a consulta de PTs (mesmos filtros da tela) em CSV, que o Excel abre. */
export async function GET(req: Request) {
  const org = await requireOrg();
  const supabase = await createClient();
  const user = await usuarioLogado();
  if (!user) return new NextResponse("Entre no sistema.", { status: 401 });
  const params = Object.fromEntries(new URL(req.url).searchParams) as Record<string, string>;
  const linhas = await consultarPts(supabase, org.id, lerFiltrosPt(params));
  await registrarAcesso(org.id, "exportacao", { o: "Consulta de PT", linhas: linhas.length });
  return new NextResponse(csvDePts(linhas), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="pts.csv"',
      "Cache-Control": "no-store",
    },
  });
}
