import { Scale } from "lucide-react";
import Link from "next/link";
import { CARGOS_SESMT } from "@/lib/cipa";
import { hoje } from "@/lib/datas";
import { dimensionarCipa, dimensionarSesmt, ehGrau, FONTE_NR04, FONTE_NR05 } from "@/lib/dimensionamento";
import { createClient } from "@/lib/supabase/server";

/** Quadro "quanto a norma exige x quanto a empresa tem" para a CIPA ou o SESMT. */
export async function Dimensionamento({ orgId, tipo }: { orgId: string; tipo: "cipa" | "sesmt" }) {
  const supabase = await createClient();
  const h = hoje();
  const [{ data: org, error }, { count }] = await Promise.all([
    supabase.from("organizations").select("risk_grade").eq("id", orgId).single(),
    supabase.from("workers").select("id", { count: "exact", head: true }).eq("organization_id", orgId).eq("active", true),
  ]);
  if (error) return null; // banco sem a 0024
  const grau = org?.risk_grade;
  const empregados = count ?? 0;
  const caixa = "mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm";
  const titulo = (
    <p className="flex items-center gap-2 font-semibold text-slate-900">
      <Scale className="size-4 text-emerald-700" aria-hidden /> Dimensionamento ({tipo === "cipa" ? "NR-05" : "NR-04"})
    </p>
  );
  if (!ehGrau(grau)) {
    return (
      <div className={caixa}>
        {titulo}
        <p className="mt-1 text-slate-600">
          Informe o grau de risco da empresa em <Link href="/app/empresa" className="text-emerald-700 underline">Empresa</Link> para
          ver quantos membros a norma exige.
        </p>
      </div>
    );
  }
  const base = `Grau de risco ${grau} · ${empregados} trabalhador(es) ativo(s) no cadastro`;
  const aviso = (
    <p className="mt-2 text-xs text-slate-500">
      Tabela de referência. Confira o{" "}
      <a href={tipo === "cipa" ? FONTE_NR05 : FONTE_NR04} target="_blank" rel="noreferrer" className="underline">
        texto vigente da {tipo === "cipa" ? "NR-05" : "NR-04"}
      </a>
      {tipo === "sesmt"
        ? ". Entram os empregados do estabelecimento e os terceiros em atividade não eventual; micro e pequenas empresas de grau 1 e 2 contam a metade."
        : ". A contagem é por estabelecimento."}
    </p>
  );

  if (tipo === "cipa") {
    const d = dimensionarCipa(grau, empregados);
    const { data: membros } = await supabase
      .from("cipa_members")
      .select("role, representation, left_on, cipa_mandates!inner(starts_on, ends_on)")
      .eq("organization_id", orgId)
      .is("left_on", null)
      .lte("cipa_mandates.starts_on", h)
      .gte("cipa_mandates.ends_on", h);
    const eleitos = (membros ?? []).filter((m) => m.representation === "empregados");
    const efetivos = eleitos.filter((m) => m.role !== "suplente").length;
    const suplentes = eleitos.filter((m) => m.role === "suplente").length;
    return (
      <div className={caixa}>
        {titulo}
        <p className="mt-1 text-slate-600">{base}</p>
        {d.tipo === "representante" ? (
          <p className="mt-2">
            Fora do Quadro I: a empresa nomeia <strong>um representante</strong> entre os empregados para cumprir a NR-05 (item
            5.4.13), a não ser que o SESMT atenda o estabelecimento.
          </p>
        ) : (
          <>
            <p className="mt-2">
              Exige <strong>{d.efetivos} efetivo(s)</strong> e <strong>{d.suplentes} suplente(s)</strong> eleitos pelos empregados,
              e o mesmo número indicado pela empresa.
            </p>
            <p className={`mt-1 ${efetivos < d.efetivos || suplentes < d.suplentes ? "text-red-700" : "text-emerald-700"}`}>
              Na gestão em vigor: {efetivos} efetivo(s) e {suplentes} suplente(s) eleitos
              {efetivos < d.efetivos || suplentes < d.suplentes ? " · abaixo do exigido" : " · atende"}.
            </p>
          </>
        )}
        {aviso}
      </div>
    );
  }

  const exige = dimensionarSesmt(grau, empregados);
  const { data: equipe } = await supabase
    .from("sesmt_members")
    .select("role, ends_on")
    .eq("organization_id", orgId)
    .or(`ends_on.is.null,ends_on.gte.${h}`);
  const tem = (f: string) => (equipe ?? []).filter((m) => m.role === f).length;
  return (
    <div className={caixa}>
      {titulo}
      <p className="mt-1 text-slate-600">{base}</p>
      {exige.length === 0 ? (
        <p className="mt-2">
          Por esta faixa, a empresa não precisa manter SESMT próprio. Ela continua obrigada a cumprir as normas, com apoio de
          profissionais contratados se preciso.
        </p>
      ) : (
        <table className="mt-2 w-full text-left">
          <thead>
            <tr className="text-xs text-slate-500">
              <th className="py-1 font-medium">Profissional</th>
              <th className="py-1 text-right font-medium">Exigido</th>
              <th className="py-1 text-right font-medium">Cadastrado</th>
            </tr>
          </thead>
          <tbody>
            {exige.map((e) => {
              const n = tem(e.funcao) + (e.trocaPorEnfermeiro ? tem("enfermeiro_trabalho") : 0);
              return (
                <tr key={e.funcao} className="border-t border-slate-100">
                  <td className="py-1">
                    {CARGOS_SESMT[e.funcao]}
                    {e.parcial && <span className="text-xs text-slate-500"> · tempo parcial</span>}
                    {e.trocaPorEnfermeiro && <span className="text-xs text-slate-500"> · ou enfermeiro(a) em tempo parcial</span>}
                  </td>
                  <td className="py-1 text-right tabular-nums">{e.quantidade}</td>
                  <td className={`py-1 text-right tabular-nums ${n < e.quantidade ? "text-red-700" : "text-emerald-700"}`}>{n}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {aviso}
    </div>
  );
}
