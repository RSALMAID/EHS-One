// Fila do que foi feito sem internet, guardada no próprio celular (IndexedDB): relatos e,
// desde o 0036, checklists de campo. Só roda no navegador.

const BANCO = "ehs-one";
const LOJA = "relatos";
const LOJA_CHECKLIST = "checklists";
const LOJA_RECUSA = "recusas_risco";

export type RelatoGuardado = { id?: number; criado: string; campos: [string, string | Blob, string?][] };

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, falha) => {
    const req = indexedDB.open(BANCO, 3);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(LOJA)) db.createObjectStore(LOJA, { keyPath: "id", autoIncrement: true });
      // Versão 2: checklists, guardados pelo id gerado no aparelho (o mesmo que vai ao banco).
      if (!db.objectStoreNames.contains(LOJA_CHECKLIST)) db.createObjectStore(LOJA_CHECKLIST, { keyPath: "id" });
      // Versão 3: recusas de atividade (0037), também pelo id gerado no aparelho.
      if (!db.objectStoreNames.contains(LOJA_RECUSA)) db.createObjectStore(LOJA_RECUSA, { keyPath: "id" });
    };
    req.onsuccess = () => ok(req.result);
    req.onerror = () => falha(req.error);
  });
}

async function loja<T>(
  modo: IDBTransactionMode,
  fn: (s: IDBObjectStore) => IDBRequest<T>,
  nome: string = LOJA,
): Promise<T> {
  const db = await abrir();
  return new Promise((ok, falha) => {
    const req = fn(db.transaction(nome, modo).objectStore(nome));
    req.onsuccess = () => ok(req.result);
    req.onerror = () => falha(req.error);
  });
}

/** Guarda o formulário (com as fotos) para enviar depois. */
export async function guardarRelato(form: FormData) {
  const campos: RelatoGuardado["campos"] = [];
  form.forEach((v, k) => {
    if (v instanceof File) {
      if (v.size > 0) campos.push([k, v.slice(0, v.size, v.type), v.name]);
    } else campos.push([k, v]);
  });
  await loja("readwrite", (s) => s.add({ criado: new Date().toISOString(), campos }));
  avisar();
}

export const relatosGuardados = () => loja<RelatoGuardado[]>("readonly", (s) => s.getAll());
export const apagarRelato = (id: number) => loja("readwrite", (s) => s.delete(id)).then(avisar);

export function paraFormData(r: RelatoGuardado) {
  const f = new FormData();
  for (const [k, v, nome] of r.campos) {
    if (v instanceof Blob) f.append(k, new File([v], nome ?? "foto.jpg", { type: v.type }));
    else f.append(k, v);
  }
  return f;
}

/* ---------- Checklists de campo (0036) ---------- */

/** Resposta como vai para o banco (submit_inspection). A foto fica à parte, em "fotos". */
export type RespostaCampo = {
  item_id: string;
  answer: "sim" | "nao" | "na";
  comment?: string;
  na_reason?: string;
};

export type ChecklistGuardado = {
  id: string; // gerado no aparelho; reenviar com o mesmo id não duplica
  criado: string;
  modelo: string; // nome, só para mostrar na fila
  estado: "pendente" | "revisao";
  erro?: string;
  payload: {
    id: string;
    template_id: string;
    sector_id?: string;
    location?: string;
    equipment_tag?: string;
    inspected_on: string;
    inspected_at: string;
    inspector?: string;
    inspector_document?: string;
    company_name?: string;
    notes?: string;
    answers: RespostaCampo[];
  };
  fotos: [string, Blob, string][]; // [item_id, foto, nome do arquivo]
};

export async function guardarChecklist(c: ChecklistGuardado) {
  await loja("readwrite", (s) => s.put(c), LOJA_CHECKLIST);
  avisar();
}
export const checklistsGuardados = () => loja<ChecklistGuardado[]>("readonly", (s) => s.getAll(), LOJA_CHECKLIST);
export const apagarChecklist = (id: string) => loja("readwrite", (s) => s.delete(id), LOJA_CHECKLIST).then(avisar);

/** Monta o envio para o servidor: o pacote em JSON e as fotos como f_<item>. */
export function checklistParaFormData(c: ChecklistGuardado) {
  const f = new FormData();
  f.append("payload", JSON.stringify(c.payload));
  for (const [item, foto, nome] of c.fotos) f.append(`f_${item}`, new File([foto], nome, { type: foto.type }));
  return f;
}

/* ---------- Recusas de atividade (0037) ---------- */

export type RecusaGuardada = {
  id: string; // gerado no aparelho; reenviar com o mesmo id não duplica
  criado: string;
  estado: "pendente" | "revisao";
  erro?: string;
  payload: Record<string, string>;
  fotos: [Blob, string][];
};

export async function guardarRecusa(r: RecusaGuardada) {
  await loja("readwrite", (s) => s.put(r), LOJA_RECUSA);
  avisar();
}
export const recusasGuardadas = () => loja<RecusaGuardada[]>("readonly", (s) => s.getAll(), LOJA_RECUSA);
export const apagarRecusa = (id: string) => loja("readwrite", (s) => s.delete(id), LOJA_RECUSA).then(avisar);

export function recusaParaFormData(r: RecusaGuardada) {
  const f = new FormData();
  f.append("payload", JSON.stringify(r.payload));
  r.fotos.forEach(([foto, nome], i) => f.append(`f_${i}`, new File([foto], nome, { type: foto.type })));
  return f;
}

/** Avisa os componentes da tela que a fila mudou. */
export const EVENTO_FILA = "ehs-fila-relatos";
function avisar() {
  window.dispatchEvent(new Event(EVENTO_FILA));
}

/** Apaga as páginas guardadas (ao sair do sistema). */
export async function limparPaginasGuardadas() {
  if (!("caches" in window)) return;
  // Todas as versões ("meu-paginas", "meu-paginas-v2"…): nada do usuário fica no celular depois de sair.
  const nomes = await caches.keys();
  await Promise.all(nomes.filter((n) => n.startsWith("meu-paginas")).map((n) => caches.delete(n)));
}
