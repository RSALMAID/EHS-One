import { Hand } from "lucide-react";
import Link from "next/link";
import { AvisoBanco } from "@/components/AvisoBanco";
import { VazioLista } from "@/components/EstadoVazio";
import { Erro } from "@/components/Erro";
import { ehAdministrador } from "@/lib/nav";
import { requireOrg } from "@/lib/org";
import { AVISO_EMERGENCIA_PADRAO, desde, numeroRecusa, STATUS_RECUSA } from "@/lib/recusas";
import { createClient } from "@/lib/supabase/server";
import { salvarEmergencia } from "./actions";

type Props = { searchParams: Promise<{ erro?: string; ver?: string; salvo?: string }> };

const FILTROS = [
  { chave: "receber", rotulo: "A receber", status: ["registrada"] },
  { chave: "andamento", rotulo: "Em andamento", status: ["recebida", "em_tratamento", "devolutiva_registrada"] },
  { chave: "encerradas", rotulo: "Encerradas", status: ["encerrada"] },
  { chave: "todas", rotulo: "Todas", status: null },
];

export default async function RecusasPage({ searchParams }: Props) {
  const { erro, ver = "receber", salvo } = await searchParams;
  const org = await requireOrg();
  const supabase = await createClient();
  const filtro = FILTROS.find((f) => f.chave === ver) ?? FILTROS[0];
  let consulta = supabase
    .from("risk_refusals")
    .select("id, number, status, reported_at, location, activity_description, condition_reason, identity_visibility")
    .eq("organization_id", org.id)
    .order("reported_at", { ascending: true })
    .limit(200);
  if (filtro.status) consulta = consulta.in("status", filtro.status);
  const [{ data, error }, { data: emerg }] = await Promise.all([
    consulta,
    supabase.from("organizations").select("emergency_notice, emergency_phone").eq("id", org.id).maybeSingle(),
  ]);
  const lista = data ?? [];

  return (
    <div>
      <h1 className="titulo">Recusas de atividade</h1>
      <p className="subtitulo">
        Quem recusou uma atividade por risco registra aqui (Meu EHS ou portal do terceiro). A recusa não muda frente, APR
        nem PT. Só quem trata recusas vê esta lista: proprietário, administrador de SSMA ou quem recebeu a permissão
        “tratar recusa”.
      </p>
      <Erro mensagem={erro} />
      {salvo && <p className="mt-3 rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Salvo.</p>}
      <AvisoBanco erros={[error]} script="0037_recusa.sql" />

      <nav className="mt-4 flex flex-wrap gap-2 text-sm" aria-label="Filtro">
        {FILTROS.map((f) => (
          <Link
            key={f.chave}
            href={`/app/recusas?ver=${f.chave}`}
            className={`rounded-full border px-3 py-1 ${
              filtro.chave === f.chave ? "border-emerald-700 bg-emerald-50 text-emerald-800" : "border-slate-300 text-slate-600"
            }`}
          >
            {f.rotulo}
          </Link>
        ))}
      </nav>

      <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm shadow-sm">
        {lista.map((r) => {
          const st = STATUS_RECUSA[r.status];
          return (
            <li key={r.id}>
              <Link href={`/app/recusas/${r.id}`} className="block px-4 py-3 hover:bg-slate-50">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-xs text-slate-500">{numeroRecusa(r.number)}</span>
                  <span className="font-medium text-slate-900">{r.activity_description}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${st?.cor ?? ""}`}>{st?.rotulo ?? r.status}</span>
                  {r.identity_visibility === "restrita" && <span className="text-xs text-slate-500">nome restrito</span>}
                </div>
                <p className="mt-1 text-slate-500">
                  {r.location} · registrada {desde(r.reported_at)} · {r.condition_reason}
                </p>
              </Link>
            </li>
          );
        })}
        {!lista.length && !error && (
          <VazioLista
            icone={Hand}
            titulo={filtro.chave === "receber" ? "Nenhuma recusa a receber" : "Nenhuma recusa aqui"}
            texto="As recusas registradas no celular aparecem aqui, da mais antiga para a mais nova."
          />
        )}
      </ul>

      {ehAdministrador(org.role) && !error && (
        <details className="mt-6">
          <summary className="cursor-pointer text-sm font-medium text-emerald-800">Texto de emergência mostrado na tela de recusa</summary>
          <form action={salvarEmergencia} className="mt-2 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-[2fr_1fr_auto] sm:items-end">
            <label>
              Texto
              <input name="aviso" defaultValue={emerg?.emergency_notice ?? ""} placeholder={AVISO_EMERGENCIA_PADRAO} className="input mt-1" />
            </label>
            <label>
              Telefone de emergência
              <input name="telefone" defaultValue={emerg?.emergency_phone ?? ""} className="input mt-1" />
            </label>
            <button className="btn">Salvar</button>
          </form>
        </details>
      )}
    </div>
  );
}
