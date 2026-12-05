import { headers } from "next/headers";
import { Erro } from "@/components/Erro";
import { perfisConvidaveis, requireOrg } from "@/lib/org";
import { urlLogo } from "@/lib/logo";
import { createClient } from "@/lib/supabase/server";
import {
  adicionarUnidade,
  cancelarConviteEquipe,
  convidarEquipe,
  enviarLogo,
  removerLogo,
  removerUnidade,
  salvarEmpresa,
} from "./actions";

const PERFIS: Record<string, { nome: string; texto: string }> = {
  proprietario: { nome: "Proprietário", texto: "tudo, inclusive plano e dados da empresa (entra com verificação em duas etapas)" },
  admin_ehs: { nome: "Profissional EHS", texto: "toda a Gestão (entra com verificação em duas etapas)" },
  auditor: { nome: "Auditor", texto: "só consulta a Gestão; não grava nada" },
  gestor: { nome: "Gestor", texto: "a Gestão do dia a dia" },
  medico: { nome: "Médico do trabalho", texto: "a Gestão (perfil antigo; não é mais oferecido)" },
  consultor: { nome: "Consultor", texto: "a Gestão, como apoio externo" },
  executivo: { nome: "Executivo", texto: "só o Painel de indicadores" },
  trabalhador: { nome: "Trabalhador", texto: "só o Meu EHS" },
  contratada: { nome: "Contratada", texto: "sem acesso na V1 (portal de terceiros retirado)" },
};

type Props = { searchParams: Promise<{ erro?: string }> };

export default async function EmpresaPage({ searchParams }: Props) {
  const { erro } = await searchParams;
  const org = await requireOrg();
  const supabase = await createClient();
  const [{ data: empresa }, { data: unidades }, { data: setores }] = await Promise.all([
    supabase.from("organizations").select("name, cnpj, segment, employee_count").eq("id", org.id).single(),
    supabase.from("units").select("id, name, address").eq("organization_id", org.id).order("name"),
    supabase.from("sectors").select("unit_id").eq("organization_id", org.id),
  ]);
  // CNAE e grau de risco (0024). Sem a 0024, os campos não aparecem.
  const { data: risco, error: semGrau } = await supabase.from("organizations").select("cnae, risk_grade").eq("id", org.id).single();
  const { error: semLogo } = await supabase.from("organizations").select("logo_path").eq("id", org.id).single();
  const logo = semLogo ? null : await urlLogo(supabase, org.id);
  const podeLogo = ["proprietario", "admin_ehs"].includes(org.role);
  const setoresPorUnidade = (id: string) => (setores ?? []).filter((s) => s.unit_id === id).length;
  const podeEditar = org.role === "proprietario";
  const convidaveis = perfisConvidaveis(org.role);
  const { data: convites } = convidaveis.length
    ? await supabase
        .from("invitations")
        .select("id, email, role, created_at")
        .eq("organization_id", org.id)
        .is("accepted_at", null)
        .is("worker_id", null)
        .order("created_at", { ascending: false })
    : { data: null };
  const h = await headers();
  const site = `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="titulo">Empresa e unidades</h1>
        <Erro mensagem={erro} />
      </div>

      {!semLogo && (
        <section id="logo">
          <h2 className="font-semibold">Logo da empresa</h2>
          <div className="mt-3 flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex h-20 w-40 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50">
              {logo ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logo} alt="Logo da empresa" className="max-h-16 max-w-36 object-contain" />
              ) : (
                <span className="text-xs text-slate-500">Sem logo</span>
              )}
            </div>
            <div className="text-sm text-slate-600">
              Aparece no cabeçalho da APR, no PDF e na página de consulta. PNG, JPG ou WebP, até 1 MB.
              {podeLogo ? (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <form action={enviarLogo} className="flex flex-wrap items-center gap-2">
                    <input type="file" name="logo" accept="image/png,image/jpeg,image/webp" required className="text-sm" />
                    <button className="btn">{logo ? "Trocar logo" : "Enviar logo"}</button>
                  </form>
                  {logo && (
                    <form action={removerLogo}>
                      <button className="btn-ghost">Remover</button>
                    </form>
                  )}
                </div>
              ) : (
                <div className="mt-1 text-xs text-slate-500">Só o proprietário ou o administrador de SSMA troca a logo.</div>
              )}
            </div>
          </div>
        </section>
      )}

      <section>
        <h2 className="font-semibold">Dados da empresa</h2>
        <form action={salvarEmpresa} className="mt-3 grid gap-3 rounded-xl border border-slate-200 bg-white shadow-sm p-4 sm:grid-cols-2">
          <label className="text-sm">
            Razão social / nome
            <input name="nome" required defaultValue={empresa?.name ?? ""} className="input mt-1" disabled={!podeEditar} />
          </label>
          <label className="text-sm">
            CNPJ
            <input name="cnpj" defaultValue={empresa?.cnpj ?? ""} className="input mt-1" disabled={!podeEditar} />
          </label>
          <label className="text-sm">
            Segmento
            <input name="segmento" defaultValue={empresa?.segment ?? ""} className="input mt-1" disabled={!podeEditar} />
          </label>
          <label className="text-sm">
            Número de trabalhadores
            <input name="funcionarios" type="number" min={1} defaultValue={empresa?.employee_count ?? ""} className="input mt-1" disabled={!podeEditar} />
          </label>
          {!semGrau && (
            <>
              <label className="text-sm">
                CNAE principal
                <input name="cnae" defaultValue={risco?.cnae ?? ""} className="input mt-1" placeholder="2511-0/00" disabled={!podeEditar} />
              </label>
              <label className="text-sm">
                Grau de risco (NR-04, Anexo I)
                <select name="grau" defaultValue={risco?.risk_grade ?? ""} className="input mt-1" disabled={!podeEditar}>
                  <option value="">— informe —</option>
                  {[1, 2, 3, 4].map((g) => (
                    <option key={g} value={g}>Grau {g}</option>
                  ))}
                </select>
                <span className="mt-1 block text-xs text-slate-500">
                  Está na tabela de CNAE da NR-04. Define o grau de risco da empresa.
                </span>
              </label>
            </>
          )}
          {podeEditar ? (
            <div><button className="btn">Salvar</button></div>
          ) : (
            <p className="text-sm text-slate-500">Só o proprietário altera os dados da empresa.</p>
          )}
        </form>
      </section>

      <section>
        <h2 className="font-semibold">Unidades</h2>
        <p className="text-sm text-slate-600">Locais de trabalho: matriz, filiais, obras, galpões.</p>
        <form action={adicionarUnidade} className="mt-3 grid gap-3 rounded-xl border border-slate-200 bg-white shadow-sm p-4 sm:grid-cols-[1fr_2fr_auto] sm:items-end">
          <label className="text-sm">
            Nome
            <input name="nome" required className="input mt-1" placeholder="Matriz" />
          </label>
          <label className="text-sm">
            Endereço (opcional)
            <input name="endereco" className="input mt-1" />
          </label>
          <button className="btn">Adicionar</button>
        </form>
        <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm">
          {(unidades ?? []).map((u) => (
            <li key={u.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
              <div>
                <p className="font-medium">{u.name}</p>
                <p className="text-slate-500">
                  {u.address ?? "Sem endereço"} · {setoresPorUnidade(u.id)} setor(es)
                </p>
              </div>
              <form action={removerUnidade}>
                <input type="hidden" name="id" value={u.id} />
                <button className="text-xs text-red-600 hover:underline">Remover</button>
              </form>
            </li>
          ))}
          {!unidades?.length && <li className="px-4 py-6 text-center text-sm text-slate-500">Nenhuma unidade ainda.</li>}
        </ul>
        <p className="mt-2 text-xs text-slate-500">Remover uma unidade remove também os setores dela.</p>
      </section>

      {convidaveis.length > 0 && (
        <section id="equipe">
          <h2 className="font-semibold">Acessos da equipe</h2>
          <p className="text-sm text-slate-600">
            Convide quem vai usar o sistema com você. A pessoa cria a conta em {site}/entrar com o mesmo e-mail e já entra
            com o perfil escolhido. Trabalhadores são convidados em Trabalhadores, pela ficha de cada um.
          </p>
          <form action={convidarEquipe} className="mt-3 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:grid-cols-[2fr_1fr_auto] sm:items-end">
            <label className="text-sm">
              E-mail
              <input name="email" type="email" required className="input mt-1" placeholder="nome@empresa.com.br" />
            </label>
            <label className="text-sm">
              Perfil
              <select name="perfil" className="input mt-1" defaultValue={convidaveis[0]}>
                {convidaveis.map((p) => (
                  <option key={p} value={p}>{PERFIS[p].nome}</option>
                ))}
              </select>
            </label>
            <button className="btn">Convidar</button>
          </form>
          <ul className="mt-2 grid gap-1 text-xs text-slate-500 sm:grid-cols-2">
            {convidaveis.map((p) => (
              <li key={p}>
                <span className="font-medium text-slate-700">{PERFIS[p].nome}:</span> {PERFIS[p].texto}
              </li>
            ))}
          </ul>
          <ul className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm">
            {(convites ?? []).map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                <div>
                  <p className="font-medium">{c.email}</p>
                  <p className="text-slate-500">{PERFIS[c.role]?.nome ?? c.role} · convite pendente</p>
                </div>
                <form action={cancelarConviteEquipe}>
                  <input type="hidden" name="id" value={c.id} />
                  <button className="text-xs text-red-600 hover:underline">Cancelar convite</button>
                </form>
              </li>
            ))}
            {!convites?.length && <li className="px-4 py-6 text-center text-sm text-slate-500">Nenhum convite pendente.</li>}
          </ul>
        </section>
      )}
    </div>
  );
}
