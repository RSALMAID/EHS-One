type Valores = {
  name?: string;
  cnpj?: string | null;
  service?: string | null;
  contact_name?: string | null;
  contact_email?: string | null;
  contact_phone?: string | null;
  contract_start?: string | null;
  contract_end?: string | null;
  notes?: string | null;
};

export function CamposContratada({ v = {} }: { v?: Valores }) {
  return (
    <>
      <label className="sm:col-span-2">
        Nome da contratada
        <input name="nome" required defaultValue={v.name ?? ""} className="input mt-1" />
      </label>
      <label>
        CNPJ
        <input name="cnpj" defaultValue={v.cnpj ?? ""} className="input mt-1" />
      </label>
      <label className="sm:col-span-3">
        Serviço prestado
        <input name="servico" defaultValue={v.service ?? ""} className="input mt-1" placeholder="Manutenção elétrica, limpeza, montagem…" />
      </label>
      <label>
        Responsável
        <input name="contato" defaultValue={v.contact_name ?? ""} className="input mt-1" />
      </label>
      <label>
        E-mail
        <input name="email" type="email" defaultValue={v.contact_email ?? ""} className="input mt-1" />
      </label>
      <label>
        Telefone
        <input name="telefone" defaultValue={v.contact_phone ?? ""} className="input mt-1" />
      </label>
      <label>
        Contrato de
        <input name="inicio" type="date" defaultValue={v.contract_start ?? ""} className="input mt-1" />
      </label>
      <label>
        Contrato até
        <input name="fim" type="date" defaultValue={v.contract_end ?? ""} className="input mt-1" />
      </label>
      <label>
        Observações
        <input name="obs" defaultValue={v.notes ?? ""} className="input mt-1" />
      </label>
    </>
  );
}
