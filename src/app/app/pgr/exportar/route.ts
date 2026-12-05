import { NextResponse, type NextRequest } from "next/server";
import { registrarAcesso } from "@/lib/acessos";
import { abasDoInventario, type Inventario, inventarioAtual } from "@/lib/inventarioPgr";
import { ehEquipe, requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { pastaXlsx } from "@/lib/xlsx";

/** Exporta o inventário de riscos e o plano de ação do PGR (atual ou de uma revisão publicada) para Excel. */
export async function GET(req: NextRequest) {
  const org = await requireOrg();
  if (!ehEquipe(org.role)) return new NextResponse("Sem acesso", { status: 403 });
  const supabase = await createClient();
  const rev = Number(req.nextUrl.searchParams.get("rev"));
  let inv: Inventario;
  let titulo: string;
  let arquivo: string;
  if (Number.isInteger(rev) && rev > 0) {
    const { data } = await supabase
      .from("pgr_revisions")
      .select("number, reason, published_at, snapshot")
      .eq("organization_id", org.id)
      .eq("number", rev)
      .maybeSingle();
    if (!data) return new NextResponse("Revisão não encontrada", { status: 404 });
    inv = data.snapshot as Inventario;
    const nn = String(data.number).padStart(2, "0");
    titulo = `${org.name} · Inventário de riscos Rev. ${nn} · publicada em ${new Date(data.published_at).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })} · ${data.reason}`;
    arquivo = `inventario-pgr-rev${nn}.xlsx`;
  } else {
    inv = await inventarioAtual(supabase, org.id);
    titulo = `${org.name} · Inventário de riscos (situação atual, sem revisão publicada) · gerado em ${new Date().toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}`;
    arquivo = "inventario-pgr-atual.xlsx";
  }
  await registrarAcesso(org.id, "exportacao", { o: rev > 0 ? `Inventário PGR Rev. ${rev}` : "Inventário PGR (atual)", linhas: inv.riscos.length });
  return new NextResponse(Buffer.from(pastaXlsx(abasDoInventario(inv, titulo))), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${arquivo}"`,
      "Cache-Control": "no-store",
    },
  });
}
