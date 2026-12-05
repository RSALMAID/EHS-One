import { History } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Erro } from "@/components/Erro";
import { VazioLista } from "@/components/EstadoVazio";
import { camposAlterados, NOME_TABELA, OPERACAO, restauravel, resumo, TIPO_ACESSO } from "@/lib/historico";
import { ehAdministrador } from "@/lib/nav";
import { requireOrg } from "@/lib/org";
import { createClient } from "@/lib/supabase/server";
import { restaurar } from "./actions";
import { buscarHistorico, lerFiltros, pessoasDaEmpresa } from "./dados";

type Props = { searchParams: Promise<Record<string, string | undefined>> };

const hora = (s: string) =>
  new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

const COR: Record<string, string> = {
  INSERT: "bg-emerald-50 text-emerald-800",
  UPDATE: "bg-sky-50 text-sky-800",
  DELETE: "bg-red-50 text-red-700",
};

/**
 * Administração › Histórico: quem incluiu, alterou ou excluiu o quê, e os acessos (login, exportação,
 * fotos e consulta pública da APR). Proprietário, Profissional EHS e Auditor consultam; só os
 * administradores restauram o que foi excluído.
 */
export default async function HistoricoPage({ searchParams }: Props) {
  const sp = await searchParams;
  const org = await requireOrg();
  if (!["proprietario", "admin_ehs", "auditor"].includes(org.role)) redirect("/app");
  const podeRestaurar = ehAdministrador(org.role);
  const f = lerFiltros(sp);
  const supabase = await createClient();
  const [{ alteracoes, acessos, erro: erroBanco }, nome] = await Promise.all([
    buscarHistorico(supabase, org.id, f),
    pessoasDaEmpresa(supabase, org.id),
  ]);
  const semSql = f.ver === "acessos" && !!erroBanco;
  const query = (extra: Record<string, string>) =>
    new URLSearchParams({ ver: f.ver, dias: String(f.dias), tabela: f.tabela, op: f.op, ...extra }).toString();
  const aqui = `/app/historico?${query({})}`;
  const tabelas = Object.entries(NOME_TABELA).sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));

  return (
    <div>
      <h1 className="titulo">Histórico</h1>
      <p className="subtitulo">
        Tudo o que foi incluído, alterado ou excluído na empresa, com quem fez e quando, e os acessos ao sistema.
        Ninguém altera nem apaga este histórico. O CPF aparece sempre mascarado.
      </p>

      <Erro mensagem={sp.erro} />
      {sp.ok && <p className="mt-4 rounded-md bg-emerald-50 p-3 text-sm text-emerald-800">{sp.ok}</p>}
      {semSql && (
        <p className="mt-4 rounded-md bg-amber-50 p-3 text-sm text-amber-800">
          Falta rodar o SQL <strong>0054_v1_historico_lgpd.sql</strong> no Supabase para os acessos aparecerem.
        </p>
      )}

      <div className="mt-5 flex flex-wrap gap-2 text-sm">
        <Link
          href={`/app/historico?${query({ ver: "alteracoes" })}`}
          className={`rounded px-3 py-1.5 ${f.ver === "alteracoes" ? "bg-emerald-700 text-white" : "text-slate-600"}`}
        >
          Alterações
        </Link>
        <Link
          href={`/app/historico?${query({ ver: "acessos", tabela: "", op: "" })}`}
          className={`rounded px-3 py-1.5 ${f.ver === "acessos" ? "bg-emerald-700 text-white" : "text-slate-600"}`}
        >
          Acessos
        </Link>
      </div>

      <form className="card mt-3 flex flex-wrap items-end gap-3">
        <input type="hidden" name="ver" value={f.ver} />
        <label className="text-xs text-slate-600">
          Período
          <select name="dias" defaultValue={String(f.dias)} className="input mt-1 w-40">
            <option value="7">Últimos 7 dias</option>
            <option value="30">Últimos 30 dias</option>
            <option value="90">Últimos 90 dias</option>
            <option value="365">Último ano</option>
          </select>
        </label>
        {f.ver === "alteracoes" && (
          <>
            <label className="text-xs text-slate-600">
              Onde
              <select name="tabela" defaultValue={f.tabela} className="input mt-1 w-56">
                <option value="">Tudo</option>
                {tabelas.map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </label>
            <label className="text-xs text-slate-600">
              O quê
              <select name="op" defaultValue={f.op} className="input mt-1 w-40">
                <option value="">Tudo</option>
                <option value="INSERT">Inclusões</option>
                <option value="UPDATE">Alterações</option>
                <option value="DELETE">Exclusões</option>
              </select>
            </label>
          </>
        )}
        <button className="btn">Filtrar</button>
        <a href={`/app/historico/exportar?${query({})}`} className="btn-ghost" download>Exportar Excel</a>
      </form>

      {f.ver === "alteracoes" ? (
        <ul className="mt-4 space-y-2">
          {alteracoes.map((a) => {
            const mudou = a.operation === "UPDATE" ? camposAlterados(a.old_data, a.new_data) : [];
            return (
              <li key={a.id} className="card text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p>
                    <span className={`mr-2 rounded px-1.5 py-0.5 text-xs ${COR[a.operation]}`}>{OPERACAO[a.operation]}</span>
                    <strong>{NOME_TABELA[a.table_name] ?? a.table_name}</strong>
                    {resumo(a.new_data ?? a.old_data) ? ` · ${resumo(a.new_data ?? a.old_data)}` : ""}
                  </p>
                  <p className="text-xs text-slate-500">
                    {hora(a.changed_at)} · {nome(a.changed_by)}
                  </p>
                </div>
                {mudou.length > 0 && <p className="mt-1 text-xs text-slate-500">Campos alterados: {mudou.join(", ")}</p>}
                {a.justification && <p className="mt-1 text-xs text-slate-600">Motivo: {a.justification}</p>}
                {a.operation === "DELETE" && podeRestaurar && restauravel(a.table_name) && (
                  <form action={restaurar} className="mt-2">
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="volta" value={aqui} />
                    <button className="btn-ghost text-xs">Restaurar</button>
                  </form>
                )}
              </li>
            );
          })}
          {!alteracoes.length && <VazioLista icone={History} titulo="Nada registrado nesse período." />}
        </ul>
      ) : (
        <ul className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white text-sm">
          {acessos.map((a) => (
            <li key={a.id} className="flex flex-wrap justify-between gap-2 px-4 py-2">
              <span>
                <strong>{TIPO_ACESSO[a.kind] ?? a.kind}</strong>
                {typeof a.detail?.o === "string" ? ` · ${a.detail.o}` : ""}
                {typeof a.detail?.qtd === "number" ? ` · ${a.detail.qtd} foto(s)` : ""}
              </span>
              <span className="text-xs text-slate-500">
                {hora(a.at)} · {a.kind === "qr_publico" ? "Público (sem login)" : nome(a.user_id)}
              </span>
            </li>
          ))}
          {!acessos.length && <li className="px-4 py-6 text-center text-slate-500">Nenhum acesso registrado nesse período.</li>}
        </ul>
      )}
      <p className="mt-3 text-xs text-slate-500">Mostra até 500 linhas. Para mais, diminua o período ou exporte.</p>
    </div>
  );
}
