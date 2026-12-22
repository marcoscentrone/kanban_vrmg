# Efetivação: levar o branch `levantamento` à produção

Só com a aprovação do Marcos, e quem roda os passos que gravam é o Marcos. Nada na
produção é apagado: cards, quadros, pessoas, finalizadas, canceladas e auditoria
ficam como estão. Do teste vão só os **cadastros do Levantamento** (itens, subitens,
catálogo pronto, sistemas e padrões); projetos de teste ficam no teste.

Plano completo: [superpowers/plans/2026-12-22-efetivacao.md](superpowers/plans/2026-12-22-efetivacao.md).

## Por que nesta ordem

O site de teste publica regras, índices e site juntos; a produção não. A ordem
**regras → índices prontos → site** evita telas quebradas no meio do caminho:

- Se o site sair antes das regras, o catálogo cai na leitura item por item (mais
  lento, mas funciona) e a transferência de tarefa é recusada.
- Se sair antes dos índices, estas consultas falham com `failed-precondition` até o
  índice ficar pronto: Relatório (finalizadas e canceladas por período), lista de
  projetos de quem vê só os próprios, Auditoria (período e "Carregar mais" de
  supervisor e comum), Configuração (contagem de tarefas por departamento).
- O código antigo (quem estiver com a página aberta) continua funcionando com as
  regras novas: o ensaio prova isso com os dados reais.

## Antes do dia

1. `node efetivacao/copia-seguranca.mjs` — cópia de segurança (só lê). Fica em
   `C:\Users\<usuário>\kanban-copias\AAAA-MM-DD-HHmm\`, fora do repositório.
2. Ensaio no emulador local (cerca de 1 minuto). No PowerShell:
   `$env:ENSAIO_COPIA='<essa pasta>'; node testes/emulador.mjs testes/efetivacao/ensaio.mjs`
   (no Git Bash: `ENSAIO_COPIA=<essa pasta> node testes/emulador.mjs testes/efetivacao/ensaio.mjs`). As listas **(a)** e **(b)** de
   `ensaio.txt` têm de estar vazias; se não estiverem, **não efetivar**.
3. `node efetivacao/copiar-cadastros-levantamento.mjs` — mostra o que será copiado
   (só lê) e confere que a produção está vazia nesses destinos.
4. Pull Request `levantamento` → `main` revisado e aprovado (ainda sem merge).

Horário: de pouco uso, combinado com o Marcos.

## No dia (Marcos)

1. `firebase login --reauth`.
2. No branch `levantamento`: `node efetivacao/efetivar.mjs`. Ele faz, pedindo **SIM**
   antes de cada passo que grava:
   1. cópia de segurança nova (só lê);
   2. publica as regras (`firestore:rules`);
   3. publica os índices **sem apagar nenhum** (sem `--force`) e espera, consultando
      a cada 30 s, até todos ficarem prontos;
   4. copia os cadastros do Levantamento (só cria; para se já existir algo).
3. Merge do Pull Request no GitHub.
4. Na `main` atualizada: `firebase deploy --project kanbanvr --only hosting:producao`.
5. Conferência com o Marcos e mais uma pessoa da MIGRACAO: Quadro com as mesmas
   tarefas de antes; editar e mover um card; Relatório e Auditoria antigos;
   Configuração (contagens); Projetos (lista vazia); criar um projeto de verdade;
   Itens e Subitens e Sistemas com os cadastros copiados.
6. Aviso para todos: "Atualizamos o Kanban. Dê F5 (ou feche e abra a aba)."

Entre o commit das regras de produção no repositório e o passo 2.2, o
`npm run publicar:teste` para de propósito (o repositório está à frente do que está
no ar). Depois do passo 2.2 ele volta ao normal.

## Se algo der errado

- **Site:** Firebase console › Hosting › site `kanbanvr` › histórico de versões ›
  reverter para a anterior.
- **Regras:** copiar `regras-no-ar.rules` da pasta da cópia de segurança por cima de
  `firestore.rules`, rodar `firebase deploy --project kanbanvr --only firestore:rules`
  e depois `git checkout -- firestore.rules`.
- **Índices:** podem ficar; não atrapalham o site antigo.
- **Dados:** não precisam voltar (nada foi apagado). Os cadastros copiados podem ficar.
