import { Armchair } from "lucide-react";
import { AvisoBanco } from "@/components/AvisoBanco";
import { VazioLista } from "@/components/EstadoVazio";
import { Erro } from "@/components/Erro";
import { requireOrg } from "@/lib/org";
import { opcoesSetor } from "@/lib/setores";
import { createClient } from "@/lib/supabase/server";
import { AbasErgo } from "../Abas";
import { criarPosto, salvarPosto } from "../actions";

type Props = { searchParams: Promise<{ erro?: string }> };

type Posto = {
  id: string;
  name: string;
  tag: string | null;
  sector_id: string | null;
  job_role_id: string | null;
  activities: string | null;
  workers_count: number | null;
  active: boolean;
};

type Opcao = { id: string; label: string };

function Campos({ p, setores, cargos }: { p?: Posto; setores: Opcao[]; cargos: Opcao[] }) {
  return (
    <>
      <label>
        Nome do posto
        <input name="nome" required defaultValue={p?.name} className="input mt-1" placeholder="Ex.: Bancada de montagem 3" />
      </label>
      <label>
        Código (opcional)
        <input name="tag" defaultValue={p?.tag ?? ""} className="input mt-1" placeholder="Ex.: MON-03" />
      </label>
      <label>
        Setor
        <select name="setor" defaultValue={p?.sector_id ?? ""} className="input mt-1">
          <option value="">—</option>
          {setores.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
      </label>
      <label>
        Cargo ou função principal
        <select name="cargo" defaultValue={p?.job_role_id ?? ""} className="input mt-1">
          <option value="">—</option>
          {cargos.map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </select>
      </label>
      <label className="sm:col-span-2">
        Atividades feitas no posto
        <textarea name="atividades" rows={2} defaultValue={p?.activities ?? ""} className="input mt-1" />
      </label>
      <label>
        Trabalhadores no posto
        <input name="pessoas" type="number" min={0} defaultValue={p?.workers_count ?? ""} className="input mt-1" />
      </label>
    </>
  );
}

export default async function PostosPage({ searchParams }: Props) {
  const { erro } = await searchParams;
  const org = await requireOrg();
  const supabase = await createClient();
  const [postos, setores, cargos] = await Promise.all([
    supabase
      .from("ergo_workstations")
      .select("id, name, tag, sector_id, job_role_id, activities, workers_count, active")
      .eq("organization_id", org.id)
      .order("active", { ascending: false })
      .order("name"),
    opcoesSetor(org.id),
    supabase.from("job_roles").select("id, name").eq("organization_id", org.id).order("name"),
  ]);
  const lista = (postos.data ?? []) as Posto[];
  const opCargos = (cargos.data ?? []).map((c) => ({ id: c.id, label: c.name }));
  const nomeSetor = (id: string | null) => setores.find((s) => s.id === id)?.label;

  return (
    <div>
      <h1 className="titulo">Ergonomia</h1>
      <p className="mt-1 text-sm text-slate-600">
        Postos de trabalho avaliados na ergonomia. Cada AEP fica ligada a um posto, e o posto a um setor e a um cargo do
        cadastro da empresa.
      </p>
      <AbasErgo ativa="postos" />
      <Erro mensagem={erro} />
      <AvisoBanco erros={[postos.error]} script="0034_ergonomia.sql" />

      <ul className="mt-4 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white text-sm shadow-sm">
        {lista.map((p) => (
          <li key={p.id} className="px-4 py-3">
            <details>
              <summary className="cursor-pointer">
                <span className="font-medium text-slate-900">{p.name}</span>
                <span className="text-slate-500">
                  {p.tag ? ` · ${p.tag}` : ""}
                  {nomeSetor(p.sector_id) ? ` · ${nomeSetor(p.sector_id)}` : ""}
                  {p.workers_count ? ` · ${p.workers_count} pessoa(s)` : ""}
                  {p.active ? "" : " · inativo"}
                </span>
              </summary>
              <form action={salvarPosto} className="mt-3 grid gap-3 sm:grid-cols-2">
                <input type="hidden" name="id" value={p.id} />
                <Campos p={p} setores={setores} cargos={opCargos} />
                <label className="flex items-center gap-2 self-end">
                  <input type="checkbox" name="ativo" defaultChecked={p.active} /> Posto ativo
                </label>
                <div className="sm:col-span-2">
                  <button className="btn">Salvar posto</button>
                </div>
              </form>
            </details>
          </li>
        ))}
        {!lista.length && (
          <VazioLista
            icone={Armchair}
            titulo="Nenhum posto ainda"
            texto="Cadastre os postos de trabalho que serão avaliados: bancadas, linhas, cabines, estações de escritório."
          />
        )}
      </ul>

      <details id="novo" className="mt-6" open={!lista.length}>
        <summary className="cursor-pointer text-sm font-medium text-emerald-800">+ Novo posto</summary>
        <form action={criarPosto} className="mt-2 grid gap-3 rounded-xl border border-slate-200 bg-white p-4 text-sm shadow-sm sm:grid-cols-2">
          <Campos setores={setores} cargos={opCargos} />
          <div className="sm:col-span-2">
            <button className="btn">Criar posto</button>
          </div>
        </form>
      </details>
    </div>
  );
}
