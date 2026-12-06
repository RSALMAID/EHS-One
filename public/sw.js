// EHS One · service worker do Meu EHS
// Guarda a última versão de cada página do Meu EHS para abrir sem internet.
// Só mexe em GET; formulários e server actions passam direto.
// Trocar a VERSAO apaga o que ficou guardado da versão anterior (inclusive telas de módulos retirados).
const VERSAO = "v2";
const PAGINAS = `meu-paginas-${VERSAO}`;
const ESTATICOS = `estaticos-${VERSAO}`;
const OFFLINE = "/offline";

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(ESTATICOS).then((c) => c.add(OFFLINE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((nomes) =>
        Promise.all(
          nomes
            .filter((n) => (n.startsWith("estaticos-") && n !== ESTATICOS) || (n.startsWith("meu-paginas") && n !== PAGINAS))
            .map((n) => caches.delete(n)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Arquivos do Next com hash no nome: primeiro o guardado.
  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icone/")) {
    e.respondWith(
      caches.match(req).then(
        (r) =>
          r ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copia = res.clone();
              caches.open(ESTATICOS).then((c) => c.put(req, copia));
            }
            return res;
          }),
      ),
    );
    return;
  }

  // Páginas do Meu EHS: primeiro a rede; sem rede, a última versão guardada.
  if (req.mode === "navigate" && (url.pathname === "/meu" || url.pathname.startsWith("/meu/"))) {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok && !res.redirected) {
            const copia = res.clone();
            caches.open(PAGINAS).then((c) => c.put(req, copia));
          }
          return res;
        })
        .catch(() =>
          caches
            .open(PAGINAS)
            .then((c) => c.match(req, { ignoreSearch: true, ignoreVary: true }))
            .then((r) => r || caches.match(OFFLINE)),
        ),
    );
  }
});
