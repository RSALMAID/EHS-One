# Homologação do EHS One

Ambiente de teste separado do oficial, com dados fictícios (empresa DEMO).

- **Banco:** projeto Supabase `ehs-one-homolog` (outra conta, plano grátis).
- **Site:** projeto Vercel `ehs-one-homolog`, que publica o branch `homologacao`.
- **Montar ou atualizar o banco:** GitHub › Actions › "Montar homologação" › Run workflow.
  Roda as migrações que faltam e recria a demo (segredos `HOMOLOG_DB_URL` e `HOMOLOG_DEMO_SENHA`).

## Rotina de cada mudança

1. A mudança vai para o branch `homologacao`; o site de teste se atualiza sozinho.
2. Se houver SQL novo: rodar o botão "Montar homologação".
3. Conferir no site de teste (login gestor.demo@example.com).
4. Só então: merge em `main` e SQL no banco oficial.
