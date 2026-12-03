// Fila de relatos feitos sem internet, guardada no próprio celular (IndexedDB).
// Só roda no navegador.

const BANCO = "ehs-one";
const LOJA = "relatos";

export type RelatoGuardado = { id?: number; criado: string; campos: [string, string | Blob, string?][] };

function abrir(): Promise<IDBDatabase> {
  return new Promise((ok, falha) => {
    const req = indexedDB.open(BANCO, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(LOJA, { keyPath: "id", autoIncrement: true });
    req.onsuccess = () => ok(req.result);
    req.onerror = () => falha(req.error);
  });
}

async function loja<T>(modo: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await abrir();
  return new Promise((ok, falha) => {
    const req = fn(db.transaction(LOJA, modo).objectStore(LOJA));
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

/** Avisa os componentes da tela que a fila mudou. */
export const EVENTO_FILA = "ehs-fila-relatos";
function avisar() {
  window.dispatchEvent(new Event(EVENTO_FILA));
}

/** Apaga as páginas guardadas (ao sair do sistema). */
export async function limparPaginasGuardadas() {
  if ("caches" in window) await caches.delete("meu-paginas");
}
