#!/usr/bin/env bash
# EHS One · monta ou atualiza o banco de HOMOLOGAÇÃO (nunca o oficial).
# Roda as migrações que ainda faltam, em ordem, e (opcional) recria a empresa de demonstração.
# Uso: HOMOLOG_DB_URL=... HOMOLOG_DEMO_SENHA=... supabase/homologacao/montar.sh [sim|nao]
#   sim (padrão) = recriar a demo depois das migrações.
set -euo pipefail
cd "$(dirname "$0")/../.."
url="${HOMOLOG_DB_URL:?Falta o segredo HOMOLOG_DB_URL (conexão do banco de homologação).}"
demo="${1:-sim}"

# Arruma o endereço colado: tira espaços, aspas e quebras de linha; codifica símbolos da senha (@, #, /, ...).
url=$(URL="$url" python3 - <<'PY'
import os, sys, urllib.parse as u
s = os.environ["URL"].strip().strip('"').strip("'").strip()
if not (s.startswith("postgresql://") or s.startswith("postgres://")):
    sys.exit("O segredo HOMOLOG_DB_URL precisa começar com postgresql:// (copie o endereço inteiro do Session pooler).")
esquema, resto = s.split("://", 1)
if "@" not in resto:
    sys.exit("O segredo HOMOLOG_DB_URL está sem usuário e senha (falta a parte postgres.xxx:SENHA@).")
cred, host = resto.rsplit("@", 1)
if ":" not in cred:
    sys.exit("O segredo HOMOLOG_DB_URL está sem a senha depois de postgres.xxx:")
usuario, senha = cred.split(":", 1)
if "[YOUR-PASSWORD]" in senha or senha.strip() == "":
    sys.exit("No segredo HOMOLOG_DB_URL, troque [YOUR-PASSWORD] pela senha do banco (sem colchetes).")
senha = u.quote(u.unquote(senha), safe="")
print(f"{esquema}://{usuario}:{senha}@{host}")
PY
) || exit 1

# Trava 1: nunca os projetos oficiais (EHS One e ErgoContexto).
for ref in jbisdnithfyuqlhzdaya ervhmwoswvubsdylpxpl; do
  case "$url" in *"$ref"*) echo "PARADO: esta conexão é de um projeto oficial ($ref). Use só a do ehs-one-homolog."; exit 1;; esac
done
q() { psql "$url" -X -q -v ON_ERROR_STOP=1 "$@"; }
if ! q -tAc "select 1" >/dev/null 2>/tmp/conexao.err; then
  echo "PARADO: não consegui entrar no banco de homologação. Motivo:"; sed 's/postgres\.[a-z0-9]*/postgres.***/g' /tmp/conexao.err | head -3
  exit 1
fi

# Trava 2: o banco precisa estar marcado como homologação. Na 1ª vez, só marca se não houver empresa real.
marcado=$(q -tAc "select to_regclass('ops.ambiente') is not null and exists (select 1 from ops.ambiente where nome = 'homologacao')" 2>/dev/null || echo f)
if [ "$marcado" != "t" ]; then
  reais=0
  if [ "$(q -tAc "select to_regclass('public.organizations') is not null")" = "t" ]; then
    reais=$(q -tAc "select count(*) from public.organizations where id <> 'de000000-0000-4000-a000-000000000001'")
  fi
  if [ "$reais" != "0" ]; then echo "PARADO: este banco tem $reais empresa(s) e não está marcado como homologação."; exit 1; fi
  q -c "create schema if not exists ops; revoke all on schema ops from public;
        create table if not exists ops.ambiente (nome text primary key, marcado_em timestamptz not null default now());
        create table if not exists ops.migracoes (arquivo text primary key, rodado_em timestamptz not null default now());
        insert into ops.ambiente (nome) values ('homologacao') on conflict do nothing;"
  echo "Banco marcado como homologação."
fi

# Migrações que faltam, na mesma ordem dos testes (sem os *_reverter.sql).
novas=0
for f in $(ls supabase/migrations/*.sql | grep -v reverter | sort); do
  nome=$(basename "$f")
  [ "$(q -tAc "select exists (select 1 from ops.migracoes where arquivo = '$nome')")" = "t" ] && continue
  echo "Rodando $nome"
  q -f "$f" >/dev/null
  q -c "insert into ops.migracoes (arquivo) values ('$nome')"
  novas=$((novas + 1))
done
echo "Migrações novas: $novas"

if [ "$demo" = "sim" ]; then
  : "${HOMOLOG_DEMO_SENHA:?Falta o segredo HOMOLOG_DEMO_SENHA (senha dos logins da demo).}"
  sed "s/^select set_config('demo.senha', 'TROQUE-ESTA-SENHA', false);/select set_config('demo.senha', :'senha', false);/" \
    supabase/demo/demo_1_empresa.sql | q -v senha="$HOMOLOG_DEMO_SENHA" >/dev/null
  q -f supabase/demo/demo_2_operacao.sql >/dev/null
  echo "Demo recriada."
fi

echo "Conferência:"
q -c "select (select count(*) from ops.migracoes) as migracoes,
  (select count(*) from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE') as tabelas,
  (select count(*) from pg_tables where schemaname = 'public' and not rowsecurity) as tabelas_sem_rls,
  (select count(*) from public.organizations) as empresas,
  (select count(*) from public.aprs where organization_id = 'de000000-0000-4000-a000-000000000001') as aprs_demo"
