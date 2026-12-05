import { NextResponse } from "next/server";
import { registrarAcesso } from "@/lib/acessos";
import { requireOrg, usuarioLogado } from "@/lib/org";
import { consultarEventos, csvDeEventos, lerFiltrosEvento } from "@/lib/eventoConsulta";
import { createClient } from "@/lib/supabase/server";

/** Exporta a consulta de eventos (mesmos filtros da tela) em CSV, que o Excel abre. */
export async function GET(req: Request) {
  const org = await requireOrg();
  const supabase = await createClient();
  const user = await usuarioLogado();
  if (!user) return new NextResponse("Entre no sistema.", { status: 401 });
  const params = Object.fromEntries(new URL(req.url).searchParams) as Record<string, string>;
  const linhas = await consultarEventos(supabase, org.id, lerFiltrosEvento(params));
  await registrarAcesso(org.id, "exportacao", { o: "Consulta de eventos", linhas: linhas.length });
  return new NextResponse(csvDeEventos(linhas), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="eventos.csv"',
      "Cache-Control": "no-store",
    },
  });
}
