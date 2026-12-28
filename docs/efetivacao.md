# Efetivação: levar um branch à produção

Só com a aprovação do Marcos, e quem roda os passos que gravam é o Marcos. Cards,
quadros, pessoas, finalizadas, canceladas e auditoria ficam como estão.

Efetivações:

- **22/12/2026, `levantamento`** (feita): regras e índices do Levantamento e cópia dos
  cadastros do teste (`copiar-cadastros-levantamento.mjs`). Plano:
  [superpowers/plans/2026-12-22-efetivacao.md](superpowers/plans/2026-12-22-efetivacao.md).
- **`itens-por-sistema`** (a fazer): regras novas da lista do projeto e dos sistemas, e
  conversão do padrão dos sistemas para a lista de marcar
  (`converter-sistemas.mjs`: SIM vira marcado; NÃO e VERIFICAR saem). Plano:
  [superpowers/plans/2026-12-22-itens-por-sistema.md](superpowers/plans/2026-12-22-itens-por-sistema.md).

- **28/12/2026, `checklist`**: regras do checklist e da Pasta do projeto, site com o botão
  Conectar ao banco e o CSP do agente local. Sem índices novos. Dados: depois do site, em
  Configurações › Checklist, "Cadastrar o checklist padrão" (as 53 atividades do Ruan).

## Por que nesta ordem

A produção não publica regras, índices e site juntos. A ordem
**regras → índices prontos → dados → site** evita telas quebradas no meio do caminho:

- Se o site sair antes das regras, as gravações novas (linha do projeto sem "possui",
  sistema como lista de marcar) são recusadas.
- Se sair antes dos índices, consultas novas falham com `failed-precondition` até o
  índice ficar pronto.
- Quem estiver com a página antiga aberta continua trabalhando com as regras novas;
  o ensaio prova isso com os dados reais. Exceção aprovada (itens-por-sistema): salvar
  um sistema na tela antiga de Sistemas é recusado até dar F5.

## Antes do dia

1. Com o OK do Marcos: copiar `regras/desenvolvimento.rules` por cima de
   `regras/producao.rules`, rodar `node ambiente-teste/gerar.mjs` e fazer o commit no
   branch. A partir daí o `npm run publicar:teste` para de propósito até o passo 2.2.
2. `node efetivacao/copia-seguranca.mjs` — cópia de segurança (só lê). Fica em
   `C:\Users\<usuário>\kanban-copias\AAAA-MM-DD-HHmm\`, fora do repositório.
3. Ensaio no emulador local (cerca de 1 minuto). No PowerShell:
   `$env:ENSAIO_COPIA='<essa pasta>'; node testes/emulador.mjs testes/efetivacao/ensaio.mjs`
   (no Git Bash: `ENSAIO_COPIA=<essa pasta> node testes/emulador.mjs testes/efetivacao/ensaio.mjs`).
   As listas **(a)** e **(b)** de `ensaio.txt` têm de estar vazias; se não estiverem,
   **não efetivar**. As "recusas já aprovadas" não bloqueiam.
4. `node efetivacao/converter-sistemas.mjs` — mostra o que a conversão vai mudar (só lê).
   `node efetivacao/copiar-catalogo.mjs` — mostra o que o cadastro de Itens e Subitens da
   produção recebe do teste e o que sai (só lê).
   `node efetivacao/criar-sistemas.mjs --producao` — mostra os 23 sistemas que vão ser criados (ou
   aproveitados, como o Linear) e quantas marcas (só lê).
5. Pull Request do branch → `main` revisado e aprovado (ainda sem merge).

Horário: de pouco uso, combinado com o Marcos.

## No dia (Marcos)

1. `firebase login --reauth`.
2. No branch do pedido: `node efetivacao/efetivar.mjs`. Ele faz, pedindo **SIM**
   antes de cada passo que grava:
   1. cópia de segurança nova (só lê);
   2. publica as regras (`firestore:rules`);
   3. publica os índices **sem apagar nenhum** (sem `--force`) e espera, consultando
      a cada 30 s, até todos ficarem prontos;
   4. converte o padrão dos sistemas (só mexe no que existe; rodar de novo não faz nada).
   Depois do passo 2, com o OK do Marcos e nesta ordem (cada um pede SIM):
   1. `node efetivacao/copiar-catalogo.mjs --gravar` — o cadastro de Itens e Subitens da
      produção fica igual ao do teste (mesmos ids; o que só existe na produção sai);
   2. `node efetivacao/criar-sistemas.mjs --producao --gravar` —
   cria os 23 sistemas com todo o cadastro marcado (cerca de 3.800 gravações; rodar
   de novo só completa o que faltar).
3. Merge do Pull Request no GitHub.
4. Na `main` atualizada: `firebase deploy --project kanbanvr --only hosting:producao`.
5. Conferência com o Marcos e mais uma pessoa da MIGRACAO: Quadro com as mesmas
   tarefas de antes; editar e mover um card; Itens e Subitens (excluir só num item de
   teste; arrastar para mudar a ordem dos itens e dos subitens); Sistemas (abrir como
   supervisor cria o sistema "Padrão", que é todo o cadastro; as caixas marcadas nos
   outros são os SIM de antes; antes do dia, conferir que nenhum sistema de produção já
   se chama "Padrão"); num projeto, escolher o sistema e ver os itens chegarem (no
   Padrão, com o "Possui" como Verificar; a observação do sistema vai para a linha).
6. Aviso para todos: "Atualizamos o Kanban. Dê F5 (ou feche e abra a aba)."

## Se algo der errado

- **Site:** Firebase console › Hosting › site `kanbanvr` › histórico de versões ›
  reverter para a anterior.
- **Regras:** copiar `regras-no-ar.rules` da pasta da cópia de segurança por cima de
  `firestore.rules`, rodar `firebase deploy --project kanbanvr --only firestore:rules`
  e depois `git checkout -- firestore.rules`.
- **Índices:** podem ficar; não atrapalham o site antigo.
- **Padrão dos sistemas:** o de antes está no `producao.json` da cópia de segurança
  (`levantamento/dados/sistemas/*/padraoItens` e `padraoSubitens`).
