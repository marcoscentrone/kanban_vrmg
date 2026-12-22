# Levantamento — fase 2: telas — desenho

Data: 2026-12-17 · Conversado com o Marcos (brainstorm com esboços no navegador).
Complementa `2026-12-16-levantamento-online-design.md` (fase 1: dados e regras). Onde este
documento muda algo da fase 1, **vale este**.

## Para que serve

A equipe de MIGRACAO deixa de usar a planilha e o `.exe` do Ruan para registrar o levantamento de
cada cliente. O trabalho do dia a dia continua no Kanban (o card mostra **em que passo** a
migração está). O Levantamento é onde se **anota o que foi feito**: o questionário do cliente e a
situação de cada item migrado. Os dois andam juntos: nascem juntos e terminam juntos.

Fluxo real, nas palavras do Marcos:
1. A supervisora cria o projeto só com razão social, CNPJ, responsável, data de início e prevista.
2. O card aparece no Kanban do responsável, que agenda o kick off com o cliente.
3. No kick off o responsável pergunta o questionário inteiro (sistema, lojas, banco unificado,
   regime tributário…) e vai editando o projeto com as respostas.
4. Ao longo do trabalho marca os itens migrados, validados e atualizados.
5. Finaliza (no Kanban ou no projeto) quando tudo está concluído.

## Metas

- Telas do Levantamento no site, com **o mesmo layout e as mesmas cores do Kanban**
  (`css/kanban.css`: Montserrat, laranja `#FF7200`, topo com a linha laranja, `.btn`, `.modal`,
  `.field`). A organização segue o sistema do Ruan (menu Projetos | Sistemas | Itens e Subitens;
  lista de projetos; tela do projeto com abas).
- Mesmas regras de permissão do Kanban para criar, editar, excluir, finalizar e cancelar.
- Card e projeto ligados: criação, liberação, responsável, finalização e cancelamento.

## Fora do escopo (não fazer nesta fase)

- Executar SQL (fase 4, agente local). Botões de SQL não aparecem nesta fase.
- Pastas no Google Drive (fase 3), Artia (fase 6).
- Publicar em produção. Tudo vai para o **ambiente de teste** (`kanbanvr-teste.web.app`,
  coleções `teste_`, branch `levantamento`). Produção só na efetivação, com aprovação do Marcos.

## Contra-metas (seria fracasso mesmo funcionando)

- Qualquer mudança de comportamento no Kanban para cards **não** ligados a um projeto, ou para
  outros departamentos.
- Um erro no Levantamento derrubar o quadro do Kanban.
- Projeto e card ficarem em estados diferentes (um finalizado e o outro aberto).
- Visual diferente do Kanban.

## Restrições

- Firebase Spark, sem Cloud Functions: toda gravação é feita pelo navegador e protegida pelas
  regras do Firestore. Num lote, no máximo 20 acessos a documentos feitos pelas regras (o
  emulador não aplica): projeto + card num lote; itens/subitens em lotes de até ~6.
- Limite de 1000 expressões por requisição das regras (ver fase 1: ler o cadastro uma vez com
  `meuAcessoLev()`, validar só as chaves alteradas).
- O Java 8 da máquina do Marcos não pode ser tocado; os testes usam o JDK portátil já configurado.
- Regras novas vão em `regras/desenvolvimento.rules`; `regras/producao.rules` não muda.
  `npm run publicar:teste` gera, testa e publica só no teste.

## Abordagens consideradas

- **A — Páginas próprias do Levantamento no mesmo site (escolhida pelo Marcos).** Pasta
  `levantamento/` com páginas e JS no padrão do Kanban (módulos ES, mesmo login, mesmo
  `firebase-config.js`, mesmo CSS). O Kanban muda só em pontos pequenos (abaixo).
  Mexe o mínimo no Kanban em uso; cada parte se testa separada.
- B — Área dentro da página do quadro (`index.html`/`kanban.js`). Descartada: mexe pesado no
  arquivo principal do Kanban em uso; um erro do Levantamento derrubaria o quadro.
- C — Adaptar o `app.js` do Ruan (~3.700 linhas, Bootstrap, feito para o Flask). Descartada:
  visual diferente e toda a camada de dados teria de ser reescrita.

## O que foi decidido

### Criação e liberação

- Janela **"Novo projeto"** com só cinco campos: razão social, CNPJ, responsável, data de início,
  data prevista. Nada de tipo de projeto nem sistema na criação.
- Mesmas regras de criação do Kanban:
  - Pessoa comum de MIGRACAO cria **só para si**: o projeto já nasce **liberado** e o card nasce
    junto (lote), como hoje.
  - Supervisora de MIGRACAO (ou admin) cria **com** responsável → nasce liberado, com card; ou
    **sem** responsável → fica **"Cadastrado — aguardando liberação"**, **sem card**.
- **Liberar** = a supervisora (ou admin) escolhe o responsável; nesse momento o card é criado
  (mesmo lote que grava o responsável e o `kanbanCardId` no projeto). Ninguém "pega para si" um
  projeto aguardando liberação (diferente dos cards sem responsável do Kanban).
- Card criado: título `Migração - <razão social>`, departamento `MIGRACAO`, o responsável, as
  subtarefas-padrão de MIGRACAO, a primeira lista do departamento (como na fase 1).
- Auditoria: grava **criar**, **finalizar** e **cancelar** (fase 1). Liberar não grava.

### Quem vê o quê

- Tela de projetos da **supervisora** (e admin): dois blocos.
  - "Cadastrados — aguardando liberação": só ela vê. Colunas: razão social, CNPJ, responsável
    (escolher), início, prevista, situação "Cadastrado", botão **Liberar**.
  - "Liberados": todos os projetos com responsável. Colunas: razão social, CNPJ, responsável,
    início, prevista, **situação = nome da coluna onde o card está no Kanban** (Demanda, Análise,
    Fazendo…; Finalizado/Cancelado quando arquivado). Busca por razão social/CNPJ, filtro por
    responsável e por situação. Botão Abrir.
- **Pessoa comum** de MIGRACAO: a mesma tela, só com os projetos dela (sem o bloco amarelo).
- **Ver, editar, finalizar e cancelar um projeto: o responsável, a supervisora de MIGRACAO e o
  admin** — a mesma leitura que o Kanban faz dos cards (o Kanban só carrega para o usuário comum
  os cards em que ele é o responsável). Quem criou mas não é o responsável não vê o projeto
  (na prática só a supervisora cria para outra pessoa). Isso muda a regra da fase 1, que deixava
  quem criou ver e editar. (Conferido com o Marcos.)

### Tela do projeto

- Cabeçalho: razão social, CNPJ, responsável, situação, link "Ver card no Kanban"; botões
  Editar, Finalizar, Cancelar.
- **Dados do levantamento** (o questionário, começa vazio): sistema atual, quantidade de lojas,
  regime tributário, modelo do banco, banco unificado, usuário e **senha do banco**, tem backup,
  gera planilhas, softhouse sabe, tem T.I., quem valida, disponibilidade, observação, datas.
  Preenchido pela janela **Editar**.
- **Senha do banco**: só anotação para a equipe conectar no banco do cliente. Fica **visível**
  para quem vê o projeto. Continua gravada em `privado/senhaBanco` (fora das listas e relatórios).
- **Aba Atividades = as subtarefas do card**, lidas do card na hora (não copiadas): nome, estado
  (a fazer ○ / fazendo ◑ / feito ✓) e comentário 💬, com resumo "Feitas: X de Y" e botão "Abrir o
  card no Kanban". **Só leitura** — muda-se no Kanban. Se o card estiver arquivado, ler do
  arquivo (`cards_finalizados`/`cards_cancelados`).
- **Aba Itens do sistema**: lista do catálogo, com Possui (SIM/NÃO/VERIFICAR), Migrado,
  Validado, Atualizado (caixas de marcar) e Observação; subitens abrem com ▾ e têm só Possui,
  Migrado, Validado e Observação. Caixas de seleção quadradas (raio 6px, como o filtro), não em
  pílula.
- Itens são criados quando o **sistema** é informado pela primeira vez na edição, com o "possui"
  do padrão daquele sistema. Trocar o sistema depois pergunta antes de aplicar o padrão novo, e
  só nos itens ainda não preenchidos (como no Ruan). "Já preenchido" = possui diferente do
  padrão anterior, alguma caixa marcada ou observação escrita. *(decisão minha, aceita)*
- Antes da liberação (situação 0) a supervisora pode editar tudo no projeto. *(decisão minha,
  aceita)*

### Finalizar e cancelar — card e projeto juntos

- Finalizar no Kanban finaliza o projeto; finalizar no projeto finaliza o card. Idem cancelar.
- **Finalizar só é possível** (dos dois lados) quando:
  - todas as subtarefas do card estão **feito**;
  - todo item/subitem com Possui = SIM está marcado **migrado** e **validado**, e também
    **atualizado** quando o item do catálogo tiver essa opção;
  - nenhum item/subitem está com Possui = **VERIFICAR**.
  Itens com Possui = NÃO não contam. Se faltar algo, um aviso lista o que falta e as linhas
  pendentes ficam em destaque.
- Além disso, **o card precisa estar na última coluna** do departamento (como o Kanban já exige
  para o botão Finalizar). Fora dela, o Finalizar do projeto fica bloqueado com o aviso "mova o
  card para a última coluna do Kanban primeiro". (Decisão do Marcos.)
- Cancelar não exige nada disso.
- **Excluir = Cancelar**, como no Kanban ("Excluir tarefa" lá já cancela). Apagar de verdade só
  existe para projeto em situação 0 (cadastro errado, ainda sem card), e só supervisora/admin.
  *(decisão minha, aceita pelo Marcos)*
- Essas travas valem **só para cards ligados** (`levantamentoId`). Os demais cards do Kanban
  continuam finalizando como hoje.
- Quem pode arquivar o card pelo Kanban mas não pode editar o projeto (ex.: alguém de fora da
  MIGRACAO que criou o card) **não** finaliza/cancela o card ligado: recebe um aviso.
  *(decisão minha, aceita)*
- As travas de subtarefas e itens são conferidas pela **tela**; as regras garantem que projeto e
  card mudam de situação **no mesmo lote**. *(decisão minha, aceita)*
- Subitem cujo item pai está com Possui = NÃO não conta. *(decisão minha, aceita)*
- **Restaurar** um card ligado (relatório do Kanban) **reabre o projeto** (volta para situação 1)
  no mesmo lote. (Decisão do Marcos.) As regras precisam permitir 2/3 → 1 nesse caso.

### Responsável

- Trocar o responsável no projeto troca o do card, e trocar no card (Kanban) troca o do projeto,
  na mesma gravação (lote).
- Num card ligado, o Kanban **não** deixa o responsável vazio nem aceita alguém de fora da
  MIGRACAO (tela e regras). *(decisão minha, aceita)*

### Outros campos sincronizados *(decisão minha, aceita)*

- Mudar a razão social muda o título do card (`Migração - <razão social>`, até 200 caracteres).
- Data de início e prevista do projeto preenchem as datas do card ao criar/liberar e quando
  mudam no projeto.

### Cards de MIGRACAO sem projeto

- Os cards de MIGRACAO que já existem ficam como estão, sem projeto. Criar card de MIGRACAO
  direto no Kanban **continua permitido** e o card fica sem levantamento; não há como ligar um
  card existente a um projeto. (Decisão do Marcos.)

### Cadastros (menu)

- **Sistemas**: nome e o padrão de itens/subitens (possui + observação), como no Ruan.
- **Itens e Subitens**: catálogo. Item ganha o campo **`temAtualizado`** (bool; quando false a
  coluna Atualizado mostra "não se aplica" e não conta na finalização).
- **Tipos de Projeto sai** (não há menu nem escolha). O roteiro do projeto é o das
  subtarefas-padrão do departamento MIGRACAO, já editáveis na área administrativa do Kanban.
- Escrita nos cadastros: admin e supervisor de MIGRACAO (fase 1).

### Mudanças no Kanban (pequenas, só no teste até a efetivação)

1. Link "Levantamento" no quadro, visível só para quem é de MIGRACAO ou admin.
2. Finalizar/cancelar um card ligado: aplica as travas acima e atualiza o projeto no mesmo lote.
3. Arquivo/restauração (`dadosParaArquivo`, restauração em `relatorio.js`) passam a levar
   `levantamentoId`; restaurar um card ligado reabre o projeto no mesmo lote.
4. Trocar o responsável de um card ligado troca o do projeto; responsável vazio ou de fora da
   MIGRACAO é recusado.
5. A leitura dos cards (ativos e arquivados) **não muda**: responsável, supervisor do
   departamento e admin — os mesmos que veem o projeto, então a aba Atividades sempre consegue
   ler o card.

### Mudanças nos dados/regras em relação à fase 1

- `tipoProjetoId` deixa de ser obrigatório (não é mais usado). `tiposProjeto/atividadesModelo` e
  a subcoleção `atividades` ficam sem uso nesta fase (não apagar as regras; só não usar).
  `levantamento/js/modelo.js` atualiza os nomes das situações para os novos significados.
- `situacao` do projeto: 0 CADASTRADO (aguardando liberação, sem responsável e sem card),
  1 LIBERADO (em andamento, com card), 2 CONCLUIDO, 3 CANCELADO.
- Projeto em situação 0 pode ter `responsavelEmail` vazio e não tem `kanbanCardId`; só
  admin/supervisor de MIGRACAO criam, leem e liberam esses projetos.
- Liberar: a atualização que grava `responsavelEmail` e `kanbanCardId` exige o card criado no
  mesmo lote (mesma checagem `cardDoMesmoLote` da criação).
- `catalogoItens/{id}.temAtualizado` (bool, padrão true).
- Produção ainda tem 0 projetos, então mudar significados não afeta dados reais.

## Deixado para quem constrói

- Nomes de arquivos/funções dentro de `levantamento/`, divisão em módulos, ordem das telas.
- Como mostrar o aviso de pendências (modal ou faixa), desde que liste o que falta.
- Quanto das travas de finalização o servidor (regras) consegue garantir sem estourar limites;
  o mínimo nas regras é: projeto e card mudam de situação juntos no mesmo lote.
- Testes: regras no emulador (`npm run test:regras`) para cada mudança de permissão; testes de
  unidade (`npm run test:unid`) para a lógica pura (pendências de finalização, montagem do card).
