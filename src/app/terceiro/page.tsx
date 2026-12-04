import Link from "next/link";
import { SituacaoFuncionarios } from "@/components/contratadas/SituacaoFuncionarios";
import { DocumentosContratada } from "@/components/contratadas/DocumentosContratada";
import { Erro } from "@/components/Erro";
import { dataBR } from "@/lib/datas";
import { dadosDaContratada } from "@/lib/contratadasDados";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { adicionarFuncionario } from "@/app/app/contratadas/actions";

type Props = { searchParams: Promise<{ erro?: string }> };

export default async function PortalTerceiro({ searchParams }: Props) {
  const { erro } = await searchParams;
  const org = await requireOrg();
  const supabase = await createClient();
  const { data: cid } = await supabase.rpc("my_contractor", { org: org.id });
  const { data: c } = cid
    ? await supabase.from("contractors").select("id, name, service, contract_end, active").eq("id", cid).maybeSingle()
    : { data: null };
  if (!c) {
    return (
      <p className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        Seu acesso ainda não está ligado a uma contratada. Fale com a equipe de segurança da {org.name}.
      </p>
    );
  }
  const [dados, { data: cargos }] = await Promise.all([
    dadosDaContratada(c.id),
    supabase.from("job_roles").select("id, name").eq("organization_id", org.id).order("name"),
  ]);
  const ativos = dados.situacao.filter((s) => s.active);
  const liberados = ativos.filter((s) => s.liberado).length;

  return (
    <div>
      <Link href="/terceiro/recusa" className="mb-4 block rounded-lg border-2 border-red-300 bg-red-50 p-4">
        <p className="font-semibold text-red-900">Recusar atividade por risco</p>
        <p className="text-sm text-red-800">Registre quando não for executar ou continuar por causa de um risco</p>
      </Link>
      <h1 className="text-xl font-bold">{c.name}</h1>
      <p className="text-sm text-slate-600">
        {c.service ?? "Contratada"}
        {c.contract_end ? ` · contrato até ${dataBR(c.contract_end)}` : ""}
        {!c.active ? " · inativa" : ""}
      </p>
      <Erro mensagem={erro} />
      <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
        <strong>{liberados}</strong> de <strong>{ativos.length}</strong> funcionário(s) liberado(s) para entrar. Quem está
        bloqueado mostra o motivo: resolva com a equipe de segurança da {org.name}.
      </p>

      <h2 className="mt-6 font-semibold">Funcionários</h2>
      <SituacaoFuncionarios lista={dados.situacao} contratada={c.id} voltar="/terceiro" equipe={false} />
      <form action={adicionarFuncionario} className="mt-3 grid gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-4">
        <input type="hidden" name="contratada" value={c.id} />
        <input type="hidden" name="voltar" value="/terceiro" />
        <label className="sm:col-span-2">
          Nome do funcionário
          <input name="nome" required className="input mt-1" />
        </label>
        <label>
          CPF
          <input name="cpf" className="input mt-1" />
        </label>
        <label>
          Função
          <select name="cargo" className="input mt-1">
            <option value="">—</option>
            {(cargos ?? []).map((j) => (
              <option key={j.id} value={j.id}>{j.name}</option>
            ))}
          </select>
        </label>
        <div className="sm:col-span-4">
          <button className="btn">Adicionar funcionário</button>
        </div>
      </form>

      <h2 className="mt-8 font-semibold">Documentos da empresa</h2>
      <p className="text-sm text-slate-600">Um documento vencido bloqueia todos os funcionários.</p>
      <DocumentosContratada docs={dados.docs} contratada={c.id} voltar="/terceiro" />
    </div>
  );
}
