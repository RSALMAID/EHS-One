#!/usr/bin/env bash
# EHS One · roda todos os testes do banco num Postgres local (nunca no Supabase de produção).
# Uso: supabase/tests/rodar_todos.sh [nome_do_banco]   (padrão: ehs_teste)
# Cria o banco do zero: stub do Supabase + todas as migrações (sem os *_reverter.sql),
# depois roda cada NNNN_testes.sql. Cada teste roda numa transação e termina em ROLLBACK.
set -u
cd "$(dirname "$0")/../.."
db="${1:-ehs_teste}"
# Os testes comparam com current_date; o sistema conta o dia no horário de Brasília.
# Sem isto, entre 21h e meia-noite (já é amanhã em UTC) alguns testes falhavam à toa.
export PGTZ="${PGTZ:-America/Sao_Paulo}"
dropdb --if-exists "$db" && createdb "$db" || exit 1
psql -q -v ON_ERROR_STOP=1 -d "$db" -f supabase/tests/00_stub_supabase.sql >/dev/null || exit 1
for f in $(ls supabase/migrations/*.sql | grep -v reverter | sort); do
  psql -q -v ON_ERROR_STOP=1 -d "$db" -f "$f" >/dev/null 2>/tmp/ehs_mig.err || { echo "ERRO na migração $f"; tail -3 /tmp/ehs_mig.err; exit 1; }
done
echo "Banco $db montado com $(ls supabase/migrations/*.sql | grep -vc reverter) migrações."
falhas=0
for t in $(ls supabase/tests/[0-9]*_testes.sql | sort); do
  saida=$(psql -v ON_ERROR_STOP=1 -d "$db" -f "$t" 2>&1)
  if echo "$saida" | grep -q "todos os testes passaram"; then
    echo "ok     $(basename "$t") ($(echo "$saida" | grep -c 'ok:') verificações)"
  else
    echo "FALHOU $(basename "$t"): $(echo "$saida" | grep -m1 ERROR)"; falhas=$((falhas+1))
  fi
done
[ "$falhas" -eq 0 ] && echo "Todos os testes passaram." || { echo "$falhas arquivo(s) com falha."; exit 1; }
