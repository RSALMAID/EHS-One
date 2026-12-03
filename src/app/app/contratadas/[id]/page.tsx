import Link from "next/link";
import { notFound } from "next/navigation";
import { SituacaoFuncionarios } from "@/components/contratadas/SituacaoFuncionarios";
import { DocumentosContratada } from "@/components/contratadas/DocumentosContratada";
import { Erro } from "@/components/Erro";
import { dadosDaContratada } from "@/lib/contratadasDados";
import { origemDoSite } from "@/lib/carteirinha";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import {
  adicionarFuncionario,
  cancelarConviteResponsavel,
  convidarResponsavel,
  salvarContratada,
  vincularFuncionario,
} from "../actions";
import { CamposContratada } from "../CamposContratada";

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ erro?: string; ok?: string }> };

export default async function ContratadaPage({ params, searchParams }: Props) {
  const [{ id }, { erro, ok }] = await Promise.all([params, searchParams]);
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ data: c }, dados, { data: cargos }, { data: soltos }, { data: convites }] = await Promise.all([
    supabase.from("contractors").select("*").eq("id", id).maybeSingle(),
    dadosDaContratada(id),
    supabase.from("job_roles").select("id, name").eq("organization_id", org.id).order("name"),
    supabase
      .from("workers")
      .select("id, full_name")
      .eq("organization_id", org.id)
      .eq("is_contractor", true)
      .is("contractor_id", null)
      .order("full_name"),
    supabase.from("invitations").select("id, email").eq("contractor_id", id).is("accepted_at", null),
  ]);
  if (!c) notFound();
  const liberados = dados.situacao.filter((s) => s.active && s.liberado).length;
  const ativos = dados.situacao.filter((s) => s.active).length;
  const site = await origemDoSite();

  return (
    <div>
      <Link href="/app/contratadas" className="text-sm text-emerald-700 underline">← Terceiros</Link>
      <h1 className="titulo mt-3">{c.name}</h1>
      <p className="subtitulo">
        {[c.service, c.cnpj ? `CNPJ ${c.cnpj}` : null, c.contact_name].filter(Boolean).join(" · ") || "—"}
      </p>
      <Erro mensagem={erro} />
      {ok === "convite" && (
        <p className="mt-3 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
          Convite criado. Peça ao responsável para criar a conta em {site}/entrar com este e-mail.
        </p>
      )}

      <h2 className="mt-6 text-lg font-semibold">
        Funcionários · {liberados} de {ativos} liberado(s)
      </h2>
      <SituacaoFuncionarios lista={dados.situacao} contratada={id} voltar={`/app/contratadas/${id}`} equipe />

      <form action={adicionarFuncionario} className="mt-3 grid gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-4">
        <input type="hidden" name="contratada" value={id} />
        <label className="sm:col-span-2">
          Nome do funcionário
          <input name="nome" required className="input mt-1" />
        </label>
        <label>
          CPF
          <input name="cpf" className="input mt-1" />
        </label>
        <label>
          Cargo (define os treinamentos exigidos)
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
      {!!soltos?.length && (
        <form action={vincularFuncionario} className="mt-2 flex flex-wrap items-end gap-2 text-sm">
          <input type="hidden" name="contratada" value={id} />
          <label>
            Ou ligar um terceiro já cadastrado
            <select name="trabalhador" className="input mt-1">
              {soltos.map((w) => (
                <option key={w.id} value={w.id}>{w.full_name}</option>
              ))}
            </select>
          </label>
          <button className="btn-ghost">Ligar a esta contratada</button>
        </form>
      )}
      <p className="mt-2 text-xs text-slate-500">
        ASO e treinamentos dos terceiros são lançados como os dos próprios, em Saúde e em Treinamentos. Os treinamentos
        exigidos vêm da matriz cargo × treinamento. A integração vale 12 meses.
      </p>

      <h2 className="mt-8 text-lg font-semibold">Documentos da contratada</h2>
      <DocumentosContratada docs={dados.docs} contratada={id} voltar={`/app/contratadas/${id}`} />

      <h2 className="mt-8 text-lg font-semibold">Portal da contratada</h2>
      <p className="text-sm text-slate-600">
        O responsável da contratada entra no portal, vê só os funcionários e documentos dela, cadastra funcionários e
        envia documentos. Não vê nada da sua empresa nem dados de saúde, só o motivo do bloqueio.
      </p>
      <ul className="mt-2 text-sm">
        {(convites ?? []).map((cv) => (
          <li key={cv.id} className="flex items-center gap-3">
            Convite pendente: {cv.email}
            <form action={cancelarConviteResponsavel}>
              <input type="hidden" name="id" value={cv.id} />
              <input type="hidden" name="contratada" value={id} />
              <button className="text-xs text-red-700 underline">Cancelar</button>
            </form>
          </li>
        ))}
      </ul>
      <form action={convidarResponsavel} className="mt-2 flex flex-wrap items-end gap-2 text-sm">
        <input type="hidden" name="contratada" value={id} />
        <label>
          E-mail do responsável
          <input name="email" type="email" required defaultValue={c.contact_email ?? ""} className="input mt-1" />
        </label>
        <button className="btn-ghost">Convidar</button>
      </form>

      <details className="mt-8 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm">
        <summary className="cursor-pointer font-semibold">Editar dados da contratada</summary>
        <form action={salvarContratada} className="mt-3 grid gap-3 sm:grid-cols-3">
          <input type="hidden" name="id" value={id} />
          <CamposContratada v={c} />
          <label className="flex items-center gap-2">
            <input type="checkbox" name="ativa" defaultChecked={c.active} /> Contratada ativa
          </label>
          <div className="sm:col-span-3">
            <button className="btn">Salvar</button>
          </div>
        </form>
      </details>
    </div>
  );
}
