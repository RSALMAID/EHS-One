// EHS One · gateway LOCAL dos testes: imita o login do Supabase (qualquer senha) e repassa /rest/v1 ao PostgREST.
// Só para o banco de teste com dados fictícios (e2e/ambiente/dados.sql). Nunca usar com o Supabase real.
import http from "node:http";
import crypto from "node:crypto";
const SEGREDO = process.env.E2E_JWT_SEGREDO ?? "segredo-local-de-teste-com-mais-de-32-caracteres";
const POSTGREST = process.env.E2E_POSTGREST ?? "http://127.0.0.1:3001";
const USUARIOS = {
  "ehs@demo.local": "00000000-0000-0000-0000-0000000000a1",
  "gestor@demo.local": "00000000-0000-0000-0000-0000000000a2",
  "trabalhador@demo.local": "00000000-0000-0000-0000-0000000000a3",
  "executivo@demo.local": "00000000-0000-0000-0000-0000000000a4",
  "auditor@demo.local": "00000000-0000-0000-0000-0000000000a5",
  "ehs-b@demo.local": "00000000-0000-0000-0000-0000000000b9",
  "ehs-c@demo.local": "00000000-0000-0000-0000-0000000000c9",
  // Logins da empresa de demonstração (supabase/demo/demo_1_empresa.sql e demo_2_operacao.sql)
  "ehs.demo@example.com": "de000000-0000-4000-a000-0000000000a1",
  "gestor.demo@example.com": "de000000-0000-4000-a000-0000000000a2",
  "trabalhador.demo@example.com": "de000000-0000-4000-a000-0000000000a3",
  "executivo.demo@example.com": "de000000-0000-4000-a000-0000000000a4",
  "auditor.demo@example.com": "de000000-0000-4000-a000-0000000000a5",
};
const b64 = (o) => Buffer.from(typeof o === "string" ? o : JSON.stringify(o)).toString("base64url");
export function jwt(payload) {
  const h = b64({ alg: "HS256", typ: "JWT" });
  const p = b64(payload);
  const s = crypto.createHmac("sha256", SEGREDO).update(`${h}.${p}`).digest("base64url");
  return `${h}.${p}.${s}`;
}
const porId = Object.fromEntries(Object.entries(USUARIOS).map(([e, i]) => [i, e]));
function usuario(id) {
  return {
    id, aud: "authenticated", role: "authenticated", email: porId[id], email_confirmed_at: "2026-01-01T00:00:00Z",
    app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, created_at: "2026-01-01T00:00:00Z",
    factors: [{ id: "f-" + id, factor_type: "totp", status: "verified", friendly_name: "teste", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" }],
  };
}
function sessao(id) {
  const exp = Math.floor(Date.now() / 1000) + 3600 * 24;
  const access_token = jwt({ sub: id, role: "authenticated", aud: "authenticated", email: porId[id], aal: "aal2",
    amr: [{ method: "password", timestamp: exp - 86400 }, { method: "totp", timestamp: exp - 86400 }], session_id: "s-" + id, exp });
  return { access_token, token_type: "bearer", expires_in: 86400, expires_at: exp, refresh_token: id, user: usuario(id) };
}
const corpo = (req) => new Promise((ok) => { const c = []; req.on("data", (d) => c.push(d)); req.on("end", () => ok(Buffer.concat(c))); });
const json = (res, st, o) => { res.writeHead(st, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
const idDoToken = (req) => {
  const t = (req.headers.authorization ?? "").replace(/^Bearer /, "");
  try { return JSON.parse(Buffer.from(t.split(".")[1], "base64url").toString()).sub; } catch { return null; }
};
// Chave anon de teste (assinada com o segredo local): node gateway.mjs --anon
if (process.argv.includes("--anon")) {
  console.log(jwt({ role: "anon", iss: "supabase", exp: 4102444800 }));
  process.exit(0);
}

const ATRASO = Number(process.env.E2E_ATRASO_MS ?? 0);

http.createServer(async (req, res) => {
  if (ATRASO) await new Promise((r) => setTimeout(r, ATRASO));
  const url = new URL(req.url, "http://x");
  const b = await corpo(req);
  if (url.pathname === "/auth/v1/token") {
    const d = b.length ? JSON.parse(b.toString()) : {};
    const id = url.searchParams.get("grant_type") === "password" ? USUARIOS[d.email] : d.refresh_token;
    if (!id || !porId[id]) return json(res, 400, { error: "invalid_grant", error_description: "Invalid login credentials", code: "invalid_credentials" });
    return json(res, 200, sessao(id));
  }
  if (url.pathname === "/auth/v1/user") {
    const id = idDoToken(req);
    return id && porId[id] ? json(res, 200, usuario(id)) : json(res, 401, { code: 401, msg: "invalid" });
  }
  if (url.pathname.startsWith("/auth/v1/logout")) { res.writeHead(204); return res.end(); }
  if (url.pathname.startsWith("/auth/v1/")) return json(res, 200, {});
  if (url.pathname.startsWith("/storage/v1/")) return json(res, 200, req.method === "POST" ? { signedURL: "/vazio.png", Key: "x" } : []);
  if (url.pathname.startsWith("/rest/v1/")) {
    if (process.env.E2E_LOG_REQ) console.log(Date.now() % 100000, req.method, url.pathname.slice(8), url.search.slice(0, 120));
    const destino = POSTGREST + url.pathname.slice(8) + url.search;
    const cab = { ...req.headers }; delete cab.host; delete cab["content-length"];
    const r = await fetch(destino, { method: req.method, headers: cab, body: ["GET", "HEAD"].includes(req.method) ? undefined : b });
    const h = {}; r.headers.forEach((v, k) => { if (!["content-encoding", "transfer-encoding", "content-length"].includes(k)) h[k] = v; });
    res.writeHead(r.status, h); return res.end(Buffer.from(await r.arrayBuffer()));
  }
  json(res, 404, {});
}).listen(54321, "127.0.0.1", () => console.log("gateway ok"));
