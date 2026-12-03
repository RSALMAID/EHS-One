import { adicionarParticipante, assinarTarefa, removerParticipante } from "@/app/app/apr/actions";
import { AssinarRegistro } from "@/components/AssinarRegistro";
import { AssinaturaRegistrada } from "@/components/AssinaturaRegistrada";
import { dataHora, PAPEIS } from "@/lib/apr";
import { assinaturasDe, temAssinaturaDesenhada } from "@/lib/assinaturas";

export type Assinante = { id: string; worker_id: string; role: string; signed_at: string | null };
type Pessoa = { id: string; full_name: string };

const DECLARACAO =
  "Li este documento, entendi os riscos e as medidas de controle e me comprometo a cumpri-las durante a tarefa.";

/** Lista de quem participa da APR/PT, com assinatura no próprio celular ou presencial no aparelho da equipe. */
export async function Participantes({
  alvo,
  assinaturas,
  pessoas,
  meuWorkerId,
  podeEditar,
  podeAssinar,
  voltar,
  papeis,
  equipe = false,
}: {
  alvo: { apr?: string; pt?: string };
  assinaturas: Assinante[];
  pessoas: Pessoa[];
  meuWorkerId: string | null;
  podeEditar: boolean;
  podeAssinar: boolean;
  voltar: string;
  papeis: string[];
  equipe?: boolean;
}) {
  const nome = (id: string) => pessoas.find((p) => p.id === id)?.full_name ?? "—";
  const [desenhadas, desenho] = await Promise.all([
    assinaturasDe("tarefa", assinaturas.map((s) => s.id)),
    temAssinaturaDesenhada(),
  ]);
  return (
    <section className="mt-6">
      <h2 className="font-semibold">Participantes e assinaturas</h2>
      <p className="text-xs text-slate-500">
        Cada pessoa assina no próprio celular, logada no Meu EHS{desenho && equipe ? ", ou aqui mesmo, no aparelho da equipe" : ""}.
      </p>
      <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white shadow-sm text-sm">
        {assinaturas.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2">
            <span>
              {nome(s.worker_id)} · <span className="text-slate-500">{PAPEIS[s.role] ?? s.role}</span>
            </span>
            <span className="flex flex-wrap items-center gap-3">
              {desenhadas.get(s.id) ? (
                <AssinaturaRegistrada a={desenhadas.get(s.id)!} compacta />
              ) : s.signed_at ? (
                <span className="text-emerald-700">✓ assinou {dataHora(s.signed_at)}</span>
              ) : s.worker_id === meuWorkerId && podeAssinar && !desenho ? (
                <form action={assinarTarefa}>
                  <input type="hidden" name="id" value={s.id} />
                  <input type="hidden" name="voltar" value={voltar} />
                  <button className="btn">Li e assino</button>
                </form>
              ) : (
                <span className="text-amber-700">aguardando assinatura</span>
              )}
              {podeEditar && !s.signed_at && (
                <form action={removerParticipante}>
                  <input type="hidden" name="id" value={s.id} />
                  <input type="hidden" name="voltar" value={voltar} />
                  <button className="text-xs text-red-600 hover:underline">Retirar</button>
                </form>
              )}
            </span>
            {!s.signed_at && !desenhadas.get(s.id) && podeAssinar && desenho && s.worker_id === meuWorkerId && (
              <div className="w-full">
                <AssinarRegistro tipo="tarefa" id={s.id} voltar={voltar} declaracao={DECLARACAO} botao="Li e assino" />
              </div>
            )}
            {!s.signed_at && !desenhadas.get(s.id) && podeAssinar && desenho && equipe && s.worker_id !== meuWorkerId && (
              <AssinarRegistro tipo="tarefa" id={s.id} voltar={voltar} declaracao={DECLARACAO} presencial nome={nome(s.worker_id)} />
            )}
          </li>
        ))}
        {!assinaturas.length && <li className="px-4 py-4 text-center text-slate-500">Ninguém incluído ainda.</li>}
      </ul>
      {podeEditar && (
        <form action={adicionarParticipante} className="mt-2 flex flex-wrap items-end gap-2 text-sm">
          {alvo.apr && <input type="hidden" name="apr" value={alvo.apr} />}
          {alvo.pt && <input type="hidden" name="pt" value={alvo.pt} />}
          <input type="hidden" name="voltar" value={voltar} />
          <select name="trabalhador" required className="input min-w-0 flex-1" defaultValue="">
            <option value="">Incluir pessoa…</option>
            {pessoas.map((p) => (
              <option key={p.id} value={p.id}>{p.full_name}</option>
            ))}
          </select>
          {papeis.length > 1 && (
            <select name="papel" className="input w-auto">
              {papeis.map((p) => (
                <option key={p} value={p}>{PAPEIS[p]}</option>
              ))}
            </select>
          )}
          <button className="btn-ghost">Incluir</button>
        </form>
      )}
    </section>
  );
}
