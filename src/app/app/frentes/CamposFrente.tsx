import { paraCampoDataHora } from "@/lib/frentes";

type Opcao = { id: string; label: string };

export type FrenteEditavel = {
  title: string;
  order_ref: string | null;
  unit_id: string | null;
  sector_id: string | null;
  location: string | null;
  equipment_tag: string | null;
  contractor_id: string | null;
  responsible_worker_id: string | null;
  planned_start: string | null;
  planned_end: string | null;
};

/** Campos da frente, usados ao criar e ao editar. */
export function CamposFrente({
  f,
  unidades,
  setores,
  contratadas,
  trabalhadores,
}: {
  f?: FrenteEditavel;
  unidades: Opcao[];
  setores: Opcao[];
  contratadas: Opcao[];
  trabalhadores: Opcao[];
}) {
  return (
    <>
      <label className="sm:col-span-2">
        Atividade
        <input name="titulo" required defaultValue={f?.title} className="input mt-1" placeholder="Ex.: Troca de rolamento da bomba 3" />
      </label>
      <label>
        Ordem ou atividade de origem
        <input name="ordem" defaultValue={f?.order_ref ?? ""} className="input mt-1" placeholder="Ex.: OS 45120" />
      </label>
      <label>
        Unidade
        <select name="unidade" defaultValue={f?.unit_id ?? ""} className="input mt-1">
          <option value="">— (vem do setor)</option>
          {unidades.map((u) => (
            <option key={u.id} value={u.id}>{u.label}</option>
          ))}
        </select>
      </label>
      <label>
        Área (setor)
        <select name="setor" defaultValue={f?.sector_id ?? ""} className="input mt-1">
          <option value="">—</option>
          {setores.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
      </label>
      <label>
        Local
        <input name="local" defaultValue={f?.location ?? ""} className="input mt-1" placeholder="Ex.: Casa de bombas, nível 2" />
      </label>
      <label>
        Ativo (etiqueta)
        <input name="ativo" defaultValue={f?.equipment_tag ?? ""} className="input mt-1" placeholder="Ex.: BB-003" />
      </label>
      <label>
        Empresa executante
        <select name="executante" defaultValue={f?.contractor_id ?? ""} className="input mt-1">
          <option value="">Própria empresa</option>
          {contratadas.map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </select>
      </label>
      <label>
        Responsável pela frente
        <select name="responsavel" defaultValue={f?.responsible_worker_id ?? ""} className="input mt-1">
          <option value="">—</option>
          {trabalhadores.map((t) => (
            <option key={t.id} value={t.id}>{t.label}</option>
          ))}
        </select>
      </label>
      <label>
        Início previsto
        <input name="inicio" type="datetime-local" defaultValue={paraCampoDataHora(f?.planned_start ?? null)} className="input mt-1" />
      </label>
      <label>
        Fim previsto
        <input name="fim" type="datetime-local" defaultValue={paraCampoDataHora(f?.planned_end ?? null)} className="input mt-1" />
      </label>
    </>
  );
}
