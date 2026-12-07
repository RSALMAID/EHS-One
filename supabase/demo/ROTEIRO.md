# Roteiro de apresentação · Metalúrgica Demonstração (DEMO)

Empresa fictícia criada pelos SQLs desta pasta. Todos os nomes têm "(fictício)" e os CAs começam com 99.
Duração: 20 a 25 minutos.

## Antes da reunião

- Crie a demo no dia da reunião (as datas ficam em relação a "hoje"): rode `demo_1_empresa.sql` e depois `demo_2_operacao.sql`.
- Logins (todos com a senha escolhida na parte 1):

| Perfil | E-mail | Para mostrar |
|---|---|---|
| Profissional EHS | ehs.demo@example.com | tudo; pede MFA no 1º acesso (app autenticador) |
| Gestor | gestor.demo@example.com | Gestão sem MFA: o melhor login para a apresentação |
| Trabalhador | trabalhador.demo@example.com | Meu EHS no celular |
| Executivo | executivo.demo@example.com | só o Painel |
| Auditor | auditor.demo@example.com | só leitura |

- Abra duas janelas: uma no computador (gestor) e outra no celular ou em janela anônima estreita (trabalhador).

## 1. Painel (3 min) · login executivo

- TF, TG, acidentes com afastamento e eventos do ano: o cliente vê o resultado antes do processo.
- Plano de ação: ações em aberto, atrasadas, aguardando validação, eficácia.
- PGR por nível de risco, APR/PT do momento e EPI.
- Mostre o filtro por unidade (Unidade Fabril × Centro de Distribuição) e "Imprimir / salvar PDF".

## 2. PGR (3 min) · login gestor

- GRO/PGR: inventário com 30 riscos em 6 setores, matriz 5×5 da empresa.
- Abra um risco alto (ruído na usinagem ou atropelamento por empilhadeira) e mostre os controles e a ação ligada.
- Revisões: a revisão 1 está publicada e não muda mais.
- Exportar inventário em Excel.

## 3. APR digital (5 min)

- APR › aba "Outras pesquisas" (todas): 10 APRs, uma em cada situação.
- Abra "Troca de rolamento do torno CNC T-03" (em execução): perigos marcados, EPIs do cadastro, bloqueio de energias, assinaturas do emissor e do responsável.
- Mostre a "expirada" (Lixamento manual) e explique a validade em horas que a empresa define.
- Mostre um rascunho para explicar que só vale depois das assinaturas.

## 4. Permissão de trabalho (4 min)

- PT: 6 permissões, uma em cada situação.
- Abra a do espaço confinado (suspensa): leitura de gases, vigia, motivo da suspensão.
- Abra a de altura (liberada): exige APR válida, checklist completo e todos assinados.
- Encerrada (solda): checklist de encerramento e quem recebeu a área.

## 5. EPI (3 min)

- Itens com estoque baixo (luva anticorte, respirador PFF2) e com CA vencido (respirador semifacial, touca árabe): o sistema avisa e não trava a entrega.
- Ficha de um trabalhador: entregas assinadas no celular, com código de verificação.

## 6. Eventos e plano de ação (5 min)

- Eventos (todos): 20 registros de acidente a desvio; os novos estão como "relatado".
- Abra o acidente "Corte profundo na mão" (concluído): investigação 5 porquês, causa raiz e ações concluídas.
- Abra "Diluente no olho": a ação não foi eficaz, virou ação nova, e o evento só fecha quando ela terminar.
- Plano de ação › Todas as ações: devolvida, aguardando validação, reprogramada com motivo, cancelada.

## 7. Celular do trabalhador (2 min) · login trabalhador

- Meu EHS: meus EPIs assinados, relatar um desvio com foto em menos de um minuto.
- Volte ao login gestor: o relato aparece em Eventos como "relatado".

## Depois da reunião

- Para recomeçar com tudo limpo: rode a parte 1 e a parte 2 de novo.
- Para tirar a demo do sistema: rode `demo_apagar.sql`. Ele apaga só a empresa DEMO e os 5 logins dela.
