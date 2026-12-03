import { TIPOS_LICENCA } from "@/lib/licencas";

type Valores = {
  kind?: string;
  number?: string | null;
  agency?: string | null;
  activity?: string | null;
  unit_id?: string | null;
  issued_on?: string | null;
  valid_until?: string | null;
  renewal_days?: number;
  renewal_requested_on?: string | null;
  notes?: string | null;
};

/** Campos da licença, usados no cadastro e na edição. */
export function CamposLicenca({ unidades, v = {} }: { unidades: { id: string; name: string }[]; v?: Valores }) {
  return (
    <>
      <label>
        Tipo
        <select name="tipo" defaultValue={v.kind ?? "LO"} className="input mt-1">
          {Object.entries(TIPOS_LICENCA).map(([k, n]) => (
            <option key={k} value={k}>{n}</option>
          ))}
        </select>
      </label>
      <label>
        Número
        <input name="numero" defaultValue={v.number ?? ""} className="input mt-1" />
      </label>
      <label>
        Órgão emissor
        <input name="orgao" defaultValue={v.agency ?? ""} className="input mt-1" placeholder="CETESB, IAT, FEAM…" />
      </label>
      <label className="sm:col-span-2">
        Atividade licenciada
        <input name="atividade" defaultValue={v.activity ?? ""} className="input mt-1" />
      </label>
      <label>
        Unidade
        <select name="unidade" defaultValue={v.unit_id ?? ""} className="input mt-1">
          <option value="">Empresa toda</option>
          {unidades.map((u) => (
            <option key={u.id} value={u.id}>{u.name}</option>
          ))}
        </select>
      </label>
      <label>
        Emitida em
        <input name="emissao" type="date" defaultValue={v.issued_on ?? ""} className="input mt-1" />
      </label>
      <label>
        Válida até
        <input name="validade" type="date" defaultValue={v.valid_until ?? ""} className="input mt-1" />
      </label>
      <label>
        Pedir renovação com (dias de antecedência)
        <input name="antecedencia" type="number" min={0} max={730} defaultValue={v.renewal_days ?? 120} className="input mt-1" />
      </label>
      <label>
        Renovação pedida em (se já pediu)
        <input name="renovacao" type="date" defaultValue={v.renewal_requested_on ?? ""} className="input mt-1" />
      </label>
      <label className="sm:col-span-2">
        Observações
        <input name="obs" defaultValue={v.notes ?? ""} className="input mt-1" />
      </label>
    </>
  );
}
