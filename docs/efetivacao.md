# Efetivação: ordem para levar o branch `levantamento` à produção

Só com a aprovação do Marcos. O site de teste publica regras, índices e site juntos; a produção não: a ordem abaixo evita telas quebradas no meio do caminho.

1. **Regras de produção.** Copiar as regras aprovadas (R1 catálogo pronto, R2 dono do card fixo e as regras do Levantamento) para `regras/producao.rules` e publicar só as regras. Rodar antes os testes de regras contra elas (`REGRAS_ARQUIVO=regras/producao.rules`).
2. **Índices.** Publicar `firestore:indexes` e **esperar** todos ficarem *Ativado* no console do Firebase (Firestore › Índices). Enquanto um índice está sendo criado, as consultas que dependem dele falham com `failed-precondition`:
   - Relatório: finalizadas e canceladas por período (todos);
   - Levantamento: lista de quem vê só os próprios projetos (responsável + situação);
   - Auditoria: período e "Carregar mais" de supervisor e usuário comum;
   - Configuração: contagem de tarefas por departamento e lista.
3. **Site.** Só então publicar o site de produção.

Se o site sair antes da regra R1, o catálogo cai na leitura item por item (mais lento, mas funciona). Se sair antes dos índices, as telas acima mostram erro até o índice ficar pronto.
