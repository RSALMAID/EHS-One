#!/usr/bin/env bash
# EHS One · sobe o ambiente LOCAL dos testes de fluxo (nunca o Supabase real):
#   1. banco e2e do zero (stub do Supabase + todas as migrações + dados fictícios);
#   2. PostgREST (API do banco) e o gateway de login de teste;
#   3. o sistema (next build + next start) apontando para esse gateway.
# Uso: e2e/ambiente/subir.sh   (precisa de psql/createdb e do PostgREST em $POSTGREST_BIN)
# Conexão com o Postgres pelas variáveis padrão (PGHOST, PGUSER, PGPASSWORD); banco: $E2E_DB (padrão ehs_e2e).
set -euo pipefail
cd "$(dirname "$0")/../.."
db="${E2E_DB:-ehs_e2e}"
pgrst="${POSTGREST_BIN:-postgrest}"
segredo="${E2E_JWT_SEGREDO:-segredo-local-de-teste-com-mais-de-32-caracteres}"
log="${E2E_LOG:-/tmp/ehs-e2e}"
mkdir -p "$log"

echo "1/3 banco $db"
dropdb --if-exists --force "$db"
createdb "$db"
psql -q -v ON_ERROR_STOP=1 -d "$db" -f supabase/tests/00_stub_supabase.sql >/dev/null
for f in $(ls supabase/migrations/*.sql | grep -v reverter | sort); do
  psql -q -v ON_ERROR_STOP=1 -d "$db" -f "$f" >/dev/null 2>"$log/migracao.err" || { echo "ERRO na migração $f"; tail -3 "$log/migracao.err"; exit 1; }
done
psql -q -v ON_ERROR_STOP=1 -d "$db" >/dev/null <<SQL
do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'authenticator') then
  create role authenticator login noinherit; end if; end \$\$;
alter role authenticator login password 'e2e' noinherit;
grant anon, authenticated, service_role to authenticator;
SQL
psql -q -v ON_ERROR_STOP=1 -d "$db" -f e2e/ambiente/dados.sql >/dev/null
# A empresa de demonstração (Etapa 15) entra junto: assim cada PR confere que o SQL da demo ainda roda.
sed 's/TROQUE-ESTA-SENHA/senha-da-demo-local/' supabase/demo/demo_1_empresa.sql | psql -q -v ON_ERROR_STOP=1 -d "$db" >/dev/null 2>"$log/demo.err" \
  && psql -q -v ON_ERROR_STOP=1 -d "$db" -f supabase/demo/demo_2_operacao.sql >/dev/null 2>>"$log/demo.err" \
  || { echo "ERRO no SQL da demo"; tail -3 "$log/demo.err"; exit 1; }

echo "2/3 PostgREST e gateway de login"
cat > "$log/pgrst.conf" <<CONF
db-uri = "postgres://authenticator:e2e@${PGHOST:-127.0.0.1}:${PGPORT:-5432}/$db"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$segredo"
server-port = 3001
server-host = "127.0.0.1"
CONF
pkill -f "postgrest .*pgrst.conf" 2>/dev/null || true; sleep 1
pkill -f "e2e/ambiente/gateway.mjs" 2>/dev/null || true
nohup "$pgrst" "$log/pgrst.conf" >"$log/postgrest.log" 2>&1 &
nohup node e2e/ambiente/gateway.mjs >"$log/gateway.log" 2>&1 &
for i in $(seq 1 30); do curl -sf http://127.0.0.1:3001/plans >/dev/null && break; sleep 1; done
curl -sf http://127.0.0.1:3001/plans >/dev/null || { echo "PostgREST não subiu"; tail "$log/postgrest.log"; exit 1; }

echo "3/3 sistema"
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY="$(node e2e/ambiente/gateway.mjs --anon)"
export NEXT_PUBLIC_SUPABASE_ANON_KEY
if [ "${E2E_SEM_BUILD:-}" != "1" ]; then npm run build >"$log/build.log" 2>&1 || { tail -20 "$log/build.log"; exit 1; }; fi
pkill -f "next start -p 3000" 2>/dev/null || true
pkill -f next-server 2>/dev/null || true
nohup npx next start -p 3000 >"$log/next.log" 2>&1 &
for i in $(seq 1 30); do curl -sf -o /dev/null http://127.0.0.1:3000/entrar && break; sleep 1; done
curl -sf -o /dev/null http://127.0.0.1:3000/entrar || { echo "Sistema não subiu"; tail "$log/next.log"; exit 1; }
echo "Ambiente pronto: http://127.0.0.1:3000 (logs em $log)"
