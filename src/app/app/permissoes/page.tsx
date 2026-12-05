import { KeyRound } from "lucide-react";
import { redirect } from "next/navigation";
import { Erro } from "@/components/Erro";
import { dataBR } from "@/lib/datas";
import { ehAdministrador } from "@/lib/nav";
import { requireOrg } from "@/lib/org";
import { PERMISSOES } from "@/lib/permissoes";
import { createClient } from "@/lib/supabase/server";
import { conceder, revogar } from "./actions";

const PERFIL: Record<string, string> = {
  proprietario: "Proprietário",
  admin_ehs: "Profissional EHS",
  auditor: "Auditor",
  gestor: "Gestor",
  medico: "Médico do trabalho",
  consultor: "Consultor",
  executivo: "Executivo",
  trabalhador: "Trabalhador",
  contratada: "Contratada",
};

type Props = { searchParams: Promise<{ erro?: string; ok?: string; p?: string }> };

type Pessoa = { user_id: string; email: string; full_name: string; role: string };
type Concessao = {
  id: string;
  user_id: string;
  capability: string;
  unit_id: string | null;
  granted_at: string;
  revoked_at: string | null;
  revoke_reason: string | null;
};

/**
 * Administração › Permissões: o administrador escolhe quem aprova e finaliza APR (e as outras
 * permissões que o banco confere). Proprietário e administrador EHS já têm todas.
 */
export default async function PermissoesPage({ searchParams }: Props) {
  const { erro, ok, p } = await searchParams;
  const org = await requireOrg();
  if (!ehAdministrador(org.role)) redirect("/app");
  const supabase = await createClient();
  const [pessoasRes, { data: concessoes }, { data: unidades }] = await Promise.all([
    supabase.rpc("org_people", { p_org: org.id }),
    supabase
      .from("member_capabilities")
      .select("id, user_id, capability, unit_id, granted_at, revoked_at, revoke_reason")
      .eq("organization_id", org.id)
      .order("granted_at", { ascending: false }),
    supabase.from("units").select("id, name").eq("organization_id", org.id).order("name"),
  ]);
  const semSql = !!pessoasRes.error;
  const pessoas = ((pessoasRes.data ?? []) as Pessoa[]).filter((x) => x.role !== "contratada");
  const lista = (concessoes ?? []) as Concessao[];
  const ativas = lista.filter((c) => !c.revoked_at);
  const revogadas = lista.filter((c) => c.revoked_at);
  const variasUnidades = (unidades?.length ?? 0) > 1;
  const nome = (id: string) => pessoas.find((x) => x.user_id === id)?.full_name ?? "Pessoa sem acesso à empresa";
  const unidade = (id: string | null) => (id ? (unidades?.find((u) => u.id === id)?.name ?? "unidade removida") : "Todas as unidades");
  const escolhida = PERMISSOES.some((x) => x.id === p) ? p : "aprovar_apr";
  const jaTemTudo = pessoas.filter((x) => x.role === "proprietario" || x.role === "admin_ehs");

  return (
    <div>
      <h1 className="titulo">Permissões</h1>
      <p className="subtitulo">
        Escolha quem pode aprovar e finalizar APR e as outras tarefas que pedem permissão. O proprietário e o
        administrador EHS já podem tudo. Revogar não apaga: fica no histórico com o motivo.
      </p>

      <Erro mensagem={erro} />
      {ok && <p className="mt-4 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">{ok}</p>}
      {semSql && (
        <p className="mt-4 rounded-md bg-amber-50 p-3 text-sm text-amber-800">
          Falta rodar o SQL <strong>0047_permissao_aprovar_apr.sql</strong> no Supabase para a lista de pessoas aparecer.
        </p>
      )}

      <section className="card mt-6">
        <h2 className="font-semibold text-emerald-800">+ Conceder permissão</h2>
        <form action={conceder} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm lg:col-span-2">
            Pessoa
            <select name="pessoa" required className="input mt-1" defaultValue="">
              <option value="" disabled>— escolha —</option>
              {pessoas
                .filter((x) => x.role !== "proprietario" && x.role !== "admin_ehs")
                .map((x) => (
                  <option key={x.user_id} value={x.user_id}>
                    {x.full_name} · {PERFIL[x.role] ?? x.role}
                    {x.email && x.email !== x.full_name ? ` · ${x.email}` : ""}
                  </option>
                ))}
            </select>
          </label>
          <label className="text-sm">
            Permissão
            <select name="permissao" className="input mt-1" defaultValue={escolhida}>
              {PERMISSOES.map((x) => (
                <option key={x.id} value={x.id}>{x.nome}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Onde vale
            <select name="unidade" className="input mt-1" defaultValue="">
              <option value="">Todas as unidades</option>
              {variasUnidades &&
                (unidades ?? []).map((u) => (
                  <option key={u.id} value={u.id}>Só em {u.name}</option>
                ))}
            </select>
          </label>
          <div className="sm:col-span-2 lg:col-span-4">
            <button className="btn" disabled={semSql}>Conceder</button>
          </div>
        </form>
        <p className="mt-3 text-xs text-slate-500">
          Só aparecem pessoas que já entram no sistema. Para incluir alguém, convide em Cadastros › Empresa e unidades.
        </p>
      </section>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {PERMISSOES.map((perm) => {
          const desta = ativas.filter((c) => c.capability === perm.id);
          return (
            <section key={perm.id} className="card">
              <h2 className="flex items-center gap-2 font-semibold text-slate-900">
                <KeyRound className="size-4 text-emerald-700" aria-hidden /> {perm.nome}
              </h2>
              <p className="mt-1 text-sm text-slate-600">{perm.texto}</p>
              <ul className="mt-3 divide-y divide-slate-100">
                {jaTemTudo.map((x) => (
                  <li key={`adm-${x.user_id}`} className="py-2 text-sm">
                    <span className="font-medium text-slate-900">{x.full_name}</span>
                    <span className="text-slate-500"> · {PERFIL[x.role]} (já tem pelo perfil)</span>
                  </li>
                ))}
                {desta.map((c) => (
                  <li key={c.id} className="py-2 text-sm">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <p>
                        <span className="font-medium text-slate-900">{nome(c.user_id)}</span>
                        <span className="text-slate-500"> · {unidade(c.unit_id)} · desde {dataBR(c.granted_at)}</span>
                      </p>
                      <details>
                        <summary className="cursor-pointer text-red-700 hover:underline">Revogar</summary>
                        <form action={revogar} className="mt-2 flex flex-wrap items-center gap-2">
                          <input type="hidden" name="id" value={c.id} />
                          <input name="motivo" required placeholder="Motivo (obrigatório)" className="input w-56" />
                          <button className="btn-ghost">Confirmar</button>
                        </form>
                      </details>
                    </div>
                  </li>
                ))}
                {!desta.length && (
                  <li className="py-2 text-sm text-slate-500">Ninguém além do proprietário e do administrador EHS.</li>
                )}
              </ul>
            </section>
          );
        })}
      </div>

      {revogadas.length > 0 && (
        <details className="card mt-6">
          <summary className="cursor-pointer font-semibold text-slate-700">Histórico de permissões revogadas ({revogadas.length})</summary>
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {revogadas.map((c) => (
              <li key={c.id} className="py-2 text-slate-600">
                <span className="font-medium text-slate-800">{nome(c.user_id)}</span> ·{" "}
                {PERMISSOES.find((x) => x.id === c.capability)?.nome ?? c.capability} · {unidade(c.unit_id)} · de{" "}
                {dataBR(c.granted_at)} a {dataBR(c.revoked_at)} · motivo: {c.revoke_reason}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
