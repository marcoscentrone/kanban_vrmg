# Transferência de responsável com aceite — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O responsável (ou supervisor/admin) passa qualquer card do Kanban a um colega do mesmo departamento; o colega aceita ou recusa; tudo fica registrado. Card ligado leva o projeto do Levantamento junto.

**Architecture:** Coleção nova `kanban_transferencias`, com um documento por pedido. O card guarda `transferenciaId`, que é o pedido pendente ou `""`. Funções puras montam as listas de operações, que rodam num `writeBatch` (`levantamento/js/executar.js`). As regras conferem cada lote com `getAfter`. É o mesmo padrão da fase 2.

**Tech Stack:** HTML/JS sem build, Firebase modular SDK 12.19.0 (CDN), Firestore rules v2, testes `node:test` + emulador (`@firebase/rules-unit-testing`).

**Spec:** `docs/superpowers/specs/2026-12-18-transferencia-responsavel-design.md` (aprovado pelo Marcos em 2026-12-18, com as 9 decisões da revisão).

## Global Constraints

- **Quadro em uso:** o Kanban está em uso. Card sem pedido (`transferenciaId` ausente ou `""`) se comporta exatamente como hoje.
- **Onde as mudanças vão:**
  - regras só em `regras/desenvolvimento.rules`; `regras/producao.rules` não muda;
  - publicar só no teste (`npm run publicar:teste`), com OK do Marcos;
  - nada vai para a `main`.
- **Plano Spark:**
  - no máximo 20 acessos a documentos por lote; o aceite de card ligado deve ficar em ~6;
  - nenhum lote pode ser negado pelo limite de 1000 expressões. Use `negouPeloLimite` nos testes NEGA.
- **Formato dos dados:**
  - `status` ∈ `pendente | aceita | recusada | desistida | cancelada`; só sai de `pendente`; pedido nunca é apagado;
  - `motivo`: texto obrigatório, 1–200 caracteres (após `trim`);
  - formato de operação: `{ tipo: "set"|"update"|"delete", caminho, dados }`; `AGORA` vem de `levantamento/js/operacoes.js`.
- **Telas:** visual do quadro (`css/kanban.css`), caixas e selects quadrados (radius 4–6px). Textos em português.
- **Não fazer:**
  - não mexer em Java/JAVA_HOME/PATH;
  - parar só processos que você iniciou;
  - não mostrar senhas nem o e-mail do usuário em saídas.

## Review Focus

1. **Pedido aberto quando a supervisora troca o responsável direto.** Isso pode acontecer pelo modal do card ou pela tela do projeto. O mesmo lote deve fechar o pedido como `cancelada`. Nenhum pedido pode ficar pendente apontando para um card que já mudou de dono. (Testes: Task 2 e Task 4.)
2. **O colega perdeu o departamento entre o pedido e o aceite.** O aceite deve ser negado e a tela deve dizer por quê, sem travar o card. (Testes: Task 2 e Task 3.)
3. **Duas pessoas pedem ao mesmo tempo para o mesmo card.** O segundo lote deve ser negado, porque o card já tem `transferenciaId`. (Teste: Task 2.)
4. **Card ligado.** Depois do aceite, card e projeto devem ter o mesmo responsável. Finalizar ou cancelar pelo Levantamento com pedido aberto deve fechar o pedido. (Testes: Task 2 e Task 5.)
5. **Dados antigos e consultas.** Um card antigo sem o campo `transferenciaId` e uma pessoa com mais de 30 departamentos devem funcionar. No segundo caso, a consulta `array-contains-any` corta em 30, e a tela não quebra. (Testes: Task 1 e Task 3.)

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `js/transferencias.js` (novo) | puro: validação e listas de operações dos fluxos |
| `js/transferencias-dados.js` (novo) | leituras/escutas: pedidos para mim, pedido do card, histórico, colegas |
| `js/auditoria.js` (mod.) | ações `*_transf` e `registrarTransferencia` |
| `js/kanban.js`, `index.html`, `css/kanban.css` (mod.) | botão Passar para…, faixa, histórico, selo, "Para aceitar (n)"; fechar o pedido ao finalizar/cancelar/excluir/trocar direto |
| `levantamento/js/lista.js`, `levantamento/index.html` (mod.) | bloco "Projetos para você aceitar" |
| `levantamento/js/projeto.js`, `levantamento/projeto.html` (mod.) | Passar para…, faixa, histórico; fechar pedido ao finalizar/cancelar/trocar responsável |
| `regras/desenvolvimento.rules` (mod.) | regras de `kanban_transferencias`, exceção no card, projeto, `kanban_acessos` |
| `regras/indices.json`, `ambiente-teste/gerar.mjs` (mod.) | índices e prefixo `teste_` da coleção nova |
| `testes/kanban/transferencias.test.mjs` (novo) | unidade |
| `testes/regras/transferencias.test.mjs` (novo) | regras executando as mesmas operações |

---

### Task 1: Operações puras (`js/transferencias.js`)

**Files:** Create `js/transferencias.js`, `testes/kanban/transferencias.test.mjs`

**Interfaces — Produces:**
- `col = { cards, transferencias }`: nomes das coleções; em produção/teste vêm de `js/firebase-config.js`, onde se acrescenta `COLECAO_TRANSFERENCIAS = "kanban_transferencias"`.
- `validarPedido({ card, para, motivo }) -> string | null`. Devolve a mensagem de erro, ou `null` se está tudo certo:
  - `"Esta tarefa não tem responsável para passar."` se `!card.responsavelEmail`;
  - `"Já existe um pedido aberto para esta tarefa."` se `card.transferenciaId`;
  - `"Escolha o colega."` se `!para`;
  - `"O colega já é o responsável."` se `para.email === card.responsavelEmail`;
  - `"Escreva o motivo (até 200 caracteres)."` se o motivo, depois do `trim`, estiver vazio ou passar de 200.
- `opsPedirTransferencia({ pedidoId, card, para:{email,nome}, motivo, usuario:{email,nome}, col }) -> Op[]`:
  - `set` do pedido com `{ cardId, cardTitulo, departamento, inicioPrevisto, fimPrevisto, levantamentoId (""), deEmail, deNome, paraEmail, paraNome, motivo (trim), pedidoPor: usuario.email, pedidoEm: AGORA, status: "pendente", respondidoPor: "", respondidoEm: null }`;
  - `update` do card `{ transferenciaId: pedidoId, atualizadoEm: AGORA }`.
- `opsAceitarTransferencia({ pedido, usuario, col }) -> Op[]`:
  - `update` do pedido `{ status: "aceita", respondidoPor, respondidoEm: AGORA }`;
  - `update` do card `{ responsavel: paraNome, responsavelEmail: paraEmail, transferenciaId: "", atualizadoEm: AGORA }`;
  - se `pedido.levantamentoId`: `update caminhoProjeto(levantamentoId)` `{ responsavelEmail, responsavelNome, atualizadoEm: AGORA }`.
  - `pedido` traz `id`.
- `opsFecharTransferencia({ pedidoId, cardId, status, usuario, col }) -> Op[]`:
  - `status` ∈ `recusada|desistida|cancelada`;
  - `update` do pedido `{ status, respondidoPor, respondidoEm: AGORA }`;
  - se `cardId`, também `update` do card `{ transferenciaId: "", atualizadoEm: AGORA }`;
  - `cardId: null` serve para lotes que apagam o card (finalizar/cancelar/excluir).

- [ ] **Step 1: Testes que falham** (`testes/kanban/transferencias.test.mjs`):
  - `validarPedido`: as 5 mensagens acima; um card antigo **sem** o campo `transferenciaId` passa; um motivo com 200 caracteres passa e com 201 não.
  - `opsPedirTransferencia`: a lista exata (2 ops, caminhos `kanban_transferencias/<id>` e `kanban_cards/<cardId>`, dados acima); motivo `"  x  "` vira `"x"`.
  - `opsAceitarTransferencia`: card comum → 2 ops; card ligado (`levantamentoId: "p1"`) → 3 ops, a terceira em `levantamento/dados/projetos/p1`.
  - `opsFecharTransferencia`: com `cardId` → 2 ops; com `cardId: null` → 1 op; com `status: "aceita"` → lança erro.
- [ ] **Step 2:** Acrescentar `"testes/kanban/*.test.mjs"` ao `test:unid` se ainda não estiver lá. Rodar `node --test testes/kanban/transferencias.test.mjs`. Expected: FAIL, módulo inexistente.
- [ ] **Step 3:** Implementar `js/transferencias.js`. Ele importa `AGORA` de `../levantamento/js/operacoes.js` e `caminhoProjeto` de `../levantamento/js/modelo.js`. Acrescentar `COLECAO_TRANSFERENCIAS` em `js/firebase-config.js`.
- [ ] **Step 4:** `npm run test:unid`. Expected: tudo verde.
- [ ] **Step 5: Commit:** `Transferencia: operacoes puras`.

### Task 2: Regras, índices e ambiente de teste

**Files:** Modify `regras/desenvolvimento.rules`, `regras/indices.json`, `ambiente-teste/gerar.mjs`; Create `testes/regras/transferencias.test.mjs`

**Interfaces — Consumes:** as funções da Task 1 (os testes rodam as mesmas listas via `aplicarOps` de `testes/regras/ambiente.mjs`).

- [ ] **Step 1: Testes de regras que falham** (`testes/regras/transferencias.test.mjs`, mesmo padrão `caso(descricao, deve, fn)` de `levantamento-fase2.test.mjs`, com `ACESSOS_LEV`). Use a base: card `t1` (MIGRACAO, responsável ana, sem `transferenciaId`), card `t2` ligado a `p1`, card `t3` sem responsável, e o colega beto (MIGRACAO). PERMITE / NEGA:
  - **Pedido:**
    - ana pede `t1` → beto (PERMITE);
    - sup pede `t1` → beto (PERMITE);
    - beto pede `t1` (NEGA: não é o responsável);
    - ana pede `t1` → carla, de outro departamento (NEGA);
    - ana pede `t1` → ana (NEGA);
    - ana pede `t3`, sem responsável (NEGA);
    - segundo pedido com `t1` já tendo `transferenciaId` (NEGA);
    - pedido sem atualizar o card no lote (NEGA);
    - pedido com motivo vazio, ou com 201 caracteres (NEGA).
  - **Aceite:**
    - beto aceita (PERMITE);
    - carla aceita o pedido do beto (NEGA);
    - beto aceita mudando também `titulo` do card (NEGA);
    - beto aceita, mas foi tirado da MIGRACAO depois do pedido (NEGA);
    - beto aceita o card ligado `t2`, com o projeto `p1` no lote (PERMITE);
    - beto aceita `t2` sem o projeto no lote (NEGA).
  - **Fechar o pedido:**
    - beto recusa (PERMITE);
    - ana desiste (PERMITE);
    - sup desiste de pedido da ana (PERMITE);
    - beto "desiste" (NEGA);
    - qualquer um volta um pedido `aceita` para `pendente` (NEGA);
    - qualquer um apaga um pedido (NEGA).
  - **Junto com outras ações:**
    - sup troca o responsável de `t1` direto com o pedido aberto e fecha o pedido como `cancelada` no lote (PERMITE); a mesma troca sem fechar o pedido (NEGA);
    - ana finaliza `t1` (arquivo + delete) com pedido aberto e fecha o pedido no lote (PERMITE); sem fechar (NEGA).
  - **Leitura:**
    - ana, beto e sup leem o pedido (PERMITE); carla não lê (NEGA);
    - beto consulta `where paraEmail == beto, status == pendente` (PERMITE);
    - ana consulta `kanban_acessos` com `departamentos array-contains-any ["MIGRACAO"]` (PERMITE); carla, só da COMERCIAL, lê o cadastro da ana (NEGA).
  - **Regressão:** os testes atuais do Kanban e da fase 2 continuam verdes sem mudança.
  - Em todo NEGA, `negouPeloLimite(erro.message) === false`.
- [ ] **Step 2:** `npm run test:regras` (antes, conferir que a porta 8089 está livre). Expected: os novos FAIL.
- [ ] **Step 3: Regras:**
  - `match /kanban_transferencias/{id}`:
    - leitura por participante (`deEmail`, `paraEmail`, `pedidoPor`), supervisor do departamento ou admin;
    - criação só `pendente`, por quem pode mexer no card (responsável, ou supervisor do departamento, ou admin), com o card do lote (`getAfter`) tendo `transferenciaId == id` e, antes do lote, sem pedido; o colega precisa ter o departamento do card (`kanban_acessos`) e ser diferente de `deEmail`; campos e tamanhos do Global Constraints;
    - update só `pendente` → final: `aceita`/`recusada` pelo `paraEmail`; `desistida` por `pedidoPor`/`deEmail`/supervisor/admin; `cancelada` por supervisor/admin, ou por quem pode mexer no card quando ele sai do quadro no lote. No lote, o card fica com `transferenciaId == ""` ou não existe mais;
    - sem delete.
  - `kanban_cards`:
    - `transferenciaId` só muda junto com o pedido do mesmo lote;
    - nova alternativa no `allow update`: o `paraEmail` do pedido pendente muda só `responsavel`, `responsavelEmail`, `transferenciaId`, `atualizadoEm`, com o pedido `aceita` no lote (`getAfter`);
    - troca de responsável com `transferenciaId != ""` só fechando o pedido no lote;
    - `allow delete` exige pedido fechado (`getAfter`) quando há `transferenciaId`;
    - card ligado: `responsavelLigadoOk` aceita o projeto mudando no mesmo lote.
  - Projeto (`atualizacaoOk`): troca de responsável permitida também ao colega quando `cardDepois(d)` tem `responsavelEmail == d.responsavelEmail` e o pedido indicado pelo `transferenciaId` de antes do card está `aceita` depois do lote.
  - `kanban_acessos`: leitura também quando `resource.data.departamentos.hasAny(meusDeps())`.
  - Atualizar o comentário de contagem de acessos por lote.
- [ ] **Step 4:** `regras/indices.json`: índices `kanban_transferencias` (`paraEmail` ASC, `status` ASC) e (`cardId` ASC, `pedidoEm` DESC). `ambiente-teste/gerar.mjs`: acrescentar `"kanban_transferencias"` à lista de coleções prefixadas.
- [ ] **Step 5:** `npm run test:regras` e `npm run test:unid`. Expected: tudo verde. Depois, `node ambiente-teste/gerar.mjs`: o `firestore.rules` gerado contém `teste_kanban_transferencias`.
- [ ] **Step 6: Commit:** `Transferencia: regras, indices e ambiente de teste`.

### Task 3: Leituras e auditoria

**Files:** Create `js/transferencias-dados.js`; Modify `js/auditoria.js`

**Interfaces — Produces:**
- `escutarPedidosParaMim(db, col, email, aoMudar, aoFalhar) -> unsubscribe`: consulta `paraEmail == email && status == "pendente"`; `aoMudar([{ id, ...dados }])`.
- `lerPedido(db, col, id) -> pedido | null`.
- `lerHistorico(db, col, cardId, { email, veTodos }) -> pedido[]` (mais novo primeiro):
  - quem vê tudo consulta por `cardId`;
  - os demais fazem três consultas, por `cardId` + `deEmail`, `paraEmail` ou `pedidoPor` = email, e juntam por id. Se a regra do emulador aceitar a consulta só por `cardId` para quem lê o card, use a consulta única e anote a decisão no ledger.
- `colegasDoDepartamento(db, colAcessos, departamento, meusDepartamentos) -> [{email,nome}]`:
  - consulta `array-contains-any` com no máximo os 30 primeiros de `meusDepartamentos`;
  - filtra quem tem `departamento`;
  - ordena por nome (`nomeDoEmail`).
- `js/auditoria.js`:
  - `ACOES` ganha `pediu_transf: "pediu a transferência"`, `aceitou_transf: "aceitou a transferência"`, `recusou_transf: "recusou a transferência"`, `desistiu_transf: "desistiu da transferência"`, `cancelou_transf: "cancelou a transferência"`;
  - `registrarTransferencia(pedido, acao, usuario)` grava `{ tarefaId: cardId, tarefaTitulo: cardTitulo, departamento, responsavelEmail: deEmail, acao, alvo: "responsavel", campo: "responsavel", de: deEmail, para: paraEmail, por… }` com `motivo` em `para` quando for `pediu_transf`;
  - em `aceitou_transf`, uma segunda linha com `responsavelEmail: paraEmail` (decisão 7 do spec).

- [ ] **Step 1:** Teste de unidade para a parte pura de `colegasDoDepartamento`. Extraia `filtrarColegas(docs, departamento) -> [{email,nome}]` e teste: sem departamentos, de outro departamento, ordem por nome. Teste também que `fatiar30(lista)` corta em 30. Ver falhar.
- [ ] **Step 2:** Implementar; `npm run test:unid` verde. Para a auditoria: `npm run test:regras` confirma que a regra atual de `kanban_auditoria` aceita as linhas novas. Se não aceitar, ajuste a regra, com caso PERMITE/NEGA em `testes/regras/transferencias.test.mjs`.
- [ ] **Step 3: Commit:** `Transferencia: leituras e auditoria`.

### Task 4: Telas do Kanban

**Files:** Modify `js/kanban.js`, `index.html`, `css/kanban.css`

**Interfaces — Consumes:** Tasks 1 e 3; `executarOps` de `levantamento/js/executar.js`.

- [ ] **Step 1: Modal do card.** Mostrar só a quem pode mexer, card com responsável e sem pedido:
  - botão **"Passar para…"**, que abre um pequeno overlay com o select dos colegas do departamento (menos o responsável), o motivo (`maxlength=200`) e Enviar;
  - `validarPedido` → `opsPedirTransferencia` → `registrarTransferencia(…, "pediu_transf")`.
- [ ] **Step 2: Pedido aberto no card.**
  - No modal: faixa *"Aguardando {paraNome} aceitar · motivo"* e botão **Desistir**, para quem pediu, o responsável, o supervisor ou o admin.
  - No quadro: selo `.tag-transf` *"aguardando aceite"* no `task-tags`.
- [ ] **Step 3: Histórico** no modal: seção recolhível "Histórico de transferências" (`lerHistorico`), com data, de → para, motivo e status.
- [ ] **Step 4: Topo.**
  - Botão **"Para aceitar (n)"**, visível só com n > 0, via `escutarPedidosParaMim`. Ele abre um overlay com a lista: título, departamento, de quem, motivo, datas, **Aceitar**/**Recusar**.
  - Aceitar: `opsAceitarTransferencia` + auditoria. Recusar: `opsFecharTransferencia(recusada)` + auditoria.
  - Erro `permission-denied` no aceite: *"Não foi possível aceitar: confira se você ainda está no departamento desta tarefa."*
- [ ] **Step 5: Fechar o pedido junto com outras ações**, quando `card.transferenciaId`:
  - finalizar, cancelar e excluir o card (comum e ligado): acrescentar `opsFecharTransferencia({ cardId: null, status: "cancelada" })` ao mesmo lote. Hoje esses caminhos gravam direto; troque por lote onde for preciso;
  - salvar o modal com responsável trocado: incluir `transferenciaId: ""` no update do card e fechar o pedido como `cancelada` no lote, mais a auditoria `cancelou_transf`.
- [ ] **Step 6: Verificar:** `node --check js/kanban.js`; `npm run test:unid`; `npm run test:regras`. Expected: tudo verde.
- [ ] **Step 7: Commit:** `Kanban: passar tarefa com aceite`.

### Task 5: Telas do Levantamento

**Files:** Modify `levantamento/js/lista.js`, `levantamento/index.html`, `levantamento/js/projeto.js`, `levantamento/projeto.html`, `levantamento/js/operacoes.js` (se precisar)

- [ ] **Step 1: Lista.** Bloco **"Projetos para você aceitar"**, visível com n > 0: pedidos para mim com `levantamentoId`, com razão social (o título do pedido), de quem, motivo, **Aceitar**/**Recusar**. Mesmas funções da Task 4.
- [ ] **Step 2: Projeto (`situação 1`).**
  - Botão **"Passar para…"** para quem pode mexer no card ligado, com a mesma faixa de aguardando/Desistir e o mesmo histórico.
  - Finalizar e cancelar acrescentam `opsFecharTransferencia({ cardId: null, status: "cancelada" })` quando o card tem `transferenciaId`.
  - Na troca de responsável pelo Editar (supervisão), o mesmo fechamento com o card: `transferenciaId: ""` no update do card.
- [ ] **Step 3: Teste de regras.** Em `testes/regras/transferencias.test.mjs`:
  - finalizar pelo Levantamento (`opsFinalizar` + fechar o pedido) com pedido aberto: PERMITE;
  - sem fechar o pedido: NEGA;
  - `opsEditarProjeto` com troca de responsável + fechar o pedido: PERMITE.
- [ ] **Step 4: Verificar:** `node --check`; `npm run test:unid`; `npm run test:regras`; `npm run publicar:teste -- --seco` (até a etapa 3/4). Expected: tudo verde.
- [ ] **Step 5: Commit:** `Levantamento: passar projeto com aceite`.

### Task 6: Publicar no teste e conferir

- [ ] **Step 1:** README, seção "Ambiente de teste": um parágrafo sobre "Passar para…" e "Para aceitar".
- [ ] **Step 2:** **Pedir o OK do Marcos.** Ele roda `firebase login --reauth`, se o login tiver vencido, e `npm run publicar:teste`.
- [ ] **Step 3: Conferência manual** (anotar no ledger):
  1. ana pede para beto e o card mostra "aguardando aceite";
  2. beto vê "Para aceitar (1)", aceita e o card vai para o quadro dele;
  3. no card ligado, o projeto muda de responsável junto;
  4. recusar e desistir não mudam o card;
  5. a supervisora troca direto com pedido aberto e o pedido aparece cancelado no histórico;
  6. finalizar com pedido aberto funciona e cancela o pedido;
  7. o relatório de auditoria mostra as linhas;
  8. a produção kanbanvr.web.app fica sem mudança.
- [ ] **Step 4: Commit:** `README: transferencia no ambiente de teste`.
