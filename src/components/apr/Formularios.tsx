import { criarApr, criarPt } from "@/app/app/apr/actions";
import { numeroApr, TIPOS_PT } from "@/lib/apr";
import { type ConteudoApr, modelosDaBiblioteca, porCategoria } from "@/lib/biblioteca";
import { hoje } from "@/lib/datas";

type Opcao = { id: string; label: string };

export async function NovaApr({ setores, voltar, contratadas = [] }: { setores: Opcao[]; voltar: string; contratadas?: Opcao[] }) {
  const modelos = await modelosDaBiblioteca<ConteudoApr>("apr");
  return (
    <form action={criarApr} className="grid gap-3 rounded-xl border border-slate-200 bg-white shadow-sm p-4 text-sm sm:grid-cols-2">
      <input type="hidden" name="voltar" value={voltar} />
      {modelos.length > 0 && (
        <label className="sm:col-span-2">
          Começar de um modelo da Biblioteca EHS One (opcional)
          <select name="modelo" className="input mt-1" defaultValue="">
            <option value="">Em branco</option>
            {porCategoria(modelos).map(([cat, lista]) => (
              <optgroup key={cat} label={cat}>
                {lista.map((m) => (
                  <option key={m.code} value={m.code}>
                    {m.title} ({m.content.etapas.length} etapas)
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <span className="mt-1 block text-xs text-slate-500">As etapas, perigos e controles do modelo entram na APR e você ajusta à sua realidade.</span>
        </label>
      )}
      <label className="sm:col-span-2">
        Tarefa{modelos.length > 0 && " (vazio = nome do modelo)"}
        <input name="titulo" required={modelos.length === 0} className="input mt-1" placeholder="Ex.: troca de telhas do galpão 2" />
      </label>
      <label>
        Setor
        <select name="setor" className="input mt-1" defaultValue="">
          <option value="">—</option>
          {setores.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
      </label>
      <label>
        Data prevista
        <input name="data" type="date" defaultValue={hoje()} className="input mt-1" />
      </label>
      <label className="sm:col-span-2">
        Local exato (opcional)
        <input name="local" className="input mt-1" />
      </label>
      <label>
        Janela prevista: início (obrigatória para aprovar)
        <input name="janela_inicio" type="datetime-local" className="input mt-1" />
      </label>
      <label>
        Janela prevista: fim
        <input name="janela_fim" type="datetime-local" className="input mt-1" />
      </label>
      <label>
        Ativo (TAG, opcional)
        <input name="ativo" className="input mt-1" />
      </label>
      <label>
        Empresa executante (opcional)
        <select name="executante" className="input mt-1" defaultValue="">
          <option value="">Própria empresa</option>
          {contratadas.map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </select>
      </label>
      <label className="sm:col-span-2">
        Descrição e limites da tarefa (opcional)
        <textarea name="descricao" rows={2} className="input mt-1" />
      </label>
      <div className="sm:col-span-2">
        <button className="btn">Criar APR e incluir as etapas</button>
      </div>
    </form>
  );
}

export function NovaPt({
  setores,
  aprs,
  voltar,
}: {
  setores: Opcao[];
  aprs: { id: string; number: number; title: string }[];
  voltar: string;
}) {
  return (
    <form action={criarPt} className="grid gap-3 rounded-xl border border-slate-200 bg-white shadow-sm p-4 text-sm sm:grid-cols-2">
      <input type="hidden" name="voltar" value={voltar} />
      <label>
        Tipo de serviço
        <select name="tipo" required className="input mt-1" defaultValue="">
          <option value="">— escolha —</option>
          {Object.entries(TIPOS_PT).map(([k, t]) => (
            <option key={k} value={k}>{t.nome}{t.nr ? ` (${t.nr})` : ""}</option>
          ))}
        </select>
      </label>
      <label>
        APR aprovada (opcional)
        <select name="apr" className="input mt-1" defaultValue="">
          <option value="">—</option>
          {aprs.map((a) => (
            <option key={a.id} value={a.id}>{numeroApr(a.number)} · {a.title}</option>
          ))}
        </select>
      </label>
      <label className="sm:col-span-2">
        Serviço
        <input name="descricao" required className="input mt-1" placeholder="Ex.: solda na tubulação da caldeira" />
      </label>
      <label>
        Setor
        <select name="setor" className="input mt-1" defaultValue="">
          <option value="">—</option>
          {setores.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
      </label>
      <label>
        Local exato
        <input name="local" className="input mt-1" />
      </label>
      <label>
        Início
        <input name="inicio" type="datetime-local" required className="input mt-1" />
      </label>
      <label>
        Fim
        <input name="fim" type="datetime-local" required className="input mt-1" />
      </label>
      <p className="text-xs text-slate-500 sm:col-span-2">O checklist do tipo escolhido é criado automaticamente.</p>
      <div className="sm:col-span-2">
        <button className="btn">Solicitar PT</button>
      </div>
    </form>
  );
}
