import { TIPOS_LAUDO } from "@/lib/laudos";

type Valores = {
  kind?: string;
  title?: string;
  issued_on?: string | null;
  valid_until?: string | null;
  responsible_name?: string | null;
  responsible_council?: string | null;
  responsible_nit?: string | null;
  art_number?: string | null;
  document_id?: string | null;
  notes?: string | null;
};

/** Campos do laudo, usados no cadastro e na edição. */
export function CamposLaudo({ documentos, v = {} }: { documentos: { id: string; title: string }[]; v?: Valores }) {
  return (
    <>
      <label>
        Tipo
        <select name="tipo" defaultValue={v.kind ?? "ltcat"} className="input mt-1">
          {Object.entries(TIPOS_LAUDO).map(([k, n]) => (
            <option key={k} value={k}>{n}</option>
          ))}
        </select>
      </label>
      <label className="sm:col-span-2">
        Título
        <input name="titulo" defaultValue={v.title ?? ""} className="input mt-1" placeholder="ex.: LTCAT 2026 · Unidade Matriz" />
      </label>
      <label>
        Emitido em
        <input name="emissao" type="date" defaultValue={v.issued_on ?? ""} className="input mt-1" />
      </label>
      <label>
        Revisar até
        <input name="revisao" type="date" defaultValue={v.valid_until ?? ""} className="input mt-1" />
      </label>
      <label>
        ART / RRT
        <input name="art" defaultValue={v.art_number ?? ""} className="input mt-1" />
      </label>
      <label>
        Responsável técnico
        <input name="responsavel" defaultValue={v.responsible_name ?? ""} className="input mt-1" />
      </label>
      <label>
        Registro no conselho
        <input name="conselho" defaultValue={v.responsible_council ?? ""} className="input mt-1" placeholder="ex.: CREA-SP 123456" />
      </label>
      <label>
        NIT do responsável (para o PPP)
        <input name="nit" defaultValue={v.responsible_nit ?? ""} className="input mt-1" />
      </label>
      <label className="sm:col-span-2">
        Arquivo do laudo (em Documentos)
        <select name="documento" defaultValue={v.document_id ?? ""} className="input mt-1">
          <option value="">—</option>
          {documentos.map((d) => (
            <option key={d.id} value={d.id}>{d.title}</option>
          ))}
        </select>
      </label>
      <label>
        Observações
        <input name="obs" defaultValue={v.notes ?? ""} className="input mt-1" />
      </label>
    </>
  );
}
