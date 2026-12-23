# Itens por sistema — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** catálogo só cadastra (com excluir), sistemas viram lista de marcar, e o projeto guarda a própria lista de itens/subitens trazida do sistema, com "Incluir item", "Virar sistema novo" e linhas inativas para o que saiu do catálogo.

**Architecture:** regras puras novas em `levantamento/js/negocio.js` (lista do sistema, pendências, sistema a partir do projeto) e operações em `levantamento/js/operacoes.js`, testadas sem Firebase; as três telas (`itens.js`, `sistemas.js`, `projeto.js`) só chamam essas funções. Permissões em `regras/desenvolvimento.rules` (teste primeiro); a produção recebe numa efetivação menor com um script de conversão dos sistemas.

**Tech Stack:** JS puro (módulos), Firebase SDK 12.19.0 (CDN), Firestore; testes `node --test` e emulador (`testes/emulador.mjs`, JDK portátil).

**Spec:** `docs/superpowers/specs/2026-12-22-itens-por-sistema-design.md` (aprovada em 22/12/2026).

## Global Constraints

- Branch `itens-por-sistema` (a partir da `main` em produção). Nada na `main` sem aprovação; publicar no teste e efetivar só com o OK do Marcos (ele roda `firebase login --reauth`, `npm run publicar:teste`, `efetivar.mjs`).
- Mudança de permissão: skill `regras-de-acesso` — mostrar "Como está / Como fica" e esperar o OK **antes** de editar `regras/desenvolvimento.rules`. `regras/producao.rules` só muda na efetivação.
- Limite de 20 acessos por lote nas regras: gravar listas em lotes de 6 (`emLotes(ops, 6)`, como hoje).
- A aba Itens e a finalização leem o catálogo pelo documento pronto (`lerCatalogoCompleto` / `catalogoComoMapa`); nunca item por item.
- Visual do Kanban (`css/kanban.css`, classes `btn`, `btn-ghost`, `btn-sm`, `lev-*` já existentes).
- Textos da tela, exatos: "Escolha o sistema do cliente para trazer os itens", "excluído do cadastro", "possui não respondido", "Incluir item", "Virar sistema novo", "Tirar do projeto".
- Ids: linha do projeto = id do item/subitem do catálogo; padrão do sistema = id do catálogo.
- Ao adicionar módulo novo: `node testes/ambiente-teste/preload.mjs --gravar`.

## Review Focus

1. Trocar de sistema num projeto já preenchido: nada do que já está na lista muda (possui, caixas, observação) — teste em Task 2 (`listaDoSistema` não devolve linha existente).
2. Item excluído do catálogo com subitens ainda na lista do projeto: item e subitens inativos e fora das pendências — teste em Task 2.
3. Sistema com mais de 6 itens: gravar a lista em vários lotes sem estourar o limite das regras — teste de regras em Task 1 (lote de 6 com item+subitens passa) e `emLotes` na Task 6.
4. "Virar sistema novo" com nome repetido (maiúsculas/minúsculas) ou só espaços: recusado — teste em Task 2 (`nomeDeSistemaValido`).
5. Página antiga aberta (código da `main`) gravando padrão com `possui`/`observacao` depois das regras novas: recusa esperada só no cadastro de Sistemas; o ensaio da efetivação (Task 7) lista o caso e ele vai como "recusa aprovada".

---

### Task 1: Permissões (regras) do novo formato

**Files:**
- Modify: `regras/desenvolvimento.rules` (blocos `itens`/`subitens` do projeto ~L982-1027, `sistemas`/`padraoItens`/`padraoSubitens` ~L1098-1128, `catalogoSubitens` ~L1150)
- Modify: `.claude/skills/regras-de-acesso/matriz.md` (linhas Sistemas e Itens do projeto; assinatura)
- Test: `testes/regras/levantamento-lista.test.mjs` (novo)

- [ ] **Step 1: Mostrar ao Marcos "Como está / Como fica"** e esperar o OK. Mudanças: item do projeto aceita `descricao` (texto ≤255) e `temAtualizado` (bool) e `possui` passa a ser opcional (se presente, 1/2/3); subitem do projeto aceita `descricao`; sistema aceita `padrao` (bool); `padraoItens/{id}` só `{}`; `padraoSubitens/{id}` só `{ itemId }`; `catalogoSubitens` continua aceitando `perguntar` (docs antigos) mas a tela não grava mais. Quem pode: igual a hoje (editar projeto; supervisão/admin para sistemas e catálogo).
- [ ] **Step 2: Testes (falham)** em `levantamento-lista.test.mjs`, com `ACESSOS_LEV`/`projetoBase` de `testes/regras/ambiente.mjs`:
  - `ana` (responsável) cria `itens/i1` `{ projetoId, descricao: "PRODUTOS", temAtualizado: true, migrado: false, validado: false, atualizado: false, observacao: "" }` sem `possui` → PERMITE; com `possui: 4` → NEGA.
  - `ana` cria `subitens/s1` `{ projetoId, itemId: "i1", descricao: "EAN" }` → PERMITE.
  - `sup` grava `sistemas/x` `{ nome: "PADRÃO (sistema novo)", padrao: true }` → PERMITE; `ana` → NEGA.
  - `sup` grava `padraoItens/i1` `{}` → PERMITE; `{ possui: 1, observacao: "" }` → NEGA; `padraoSubitens/s1` `{ itemId: "i1" }` → PERMITE.
  - lote de `ana` com 6 operações (1 item + 5 subitens) no projeto → PERMITE.
- [ ] **Step 3:** `node testes/emulador.mjs testes/regras/levantamento-lista.test.mjs` → FAIL nos casos novos.
- [ ] **Step 4:** alterar as regras (só o descrito no Step 1); `node ambiente-teste/gerar.mjs`.
- [ ] **Step 5:** `npm run -s test:regras` → todos passam (ajustar testes antigos de padrão com `possui` para o formato novo, sem relaxar nenhum NEGA). Atualizar `matriz.md` e a assinatura.
- [ ] **Step 6: Commit** `Regras: lista propria do projeto e sistemas como lista de marcar`.

### Task 2: Regras de negócio puras

**Files:**
- Modify: `levantamento/js/negocio.js`
- Test: `testes/levantamento/negocio.test.mjs`

**Interfaces:**
- Consumes: `RESP_SIM`, `RESP_NAO`, `RESP_VERIFICAR` (`modelo.js`).
- Produces:
  - `listaDoSistema({ catalogo, padrao, ehPadrao, itensAtuais, subitensAtuais }) -> { itens: {[id]: dadosItem}, subitens: {[id]: dadosSub} }` — só o que ainda não está na lista; `dadosItem = { descricao, temAtualizado, possui?, migrado:false, validado:false, atualizado:false, observacao:"" }` (`possui: RESP_SIM` se `!ehPadrao`, ausente se `ehPadrao`); `dadosSub = { itemId, descricao, possui?, migrado:false, validado:false, observacao:"" }`. Ignora ids que não estão no `catalogo` (mapa de `catalogoComoMapa`). `padrao = { itens: Set<itemId>, subitens: Map<subId, itemId> }` (o mesmo formato que `lerPadraoDoSistema` devolve na Task 5 e `opsSalvarSistema` recebe na Task 3).
  - `linhaAtiva(itemId, subId, catalogo) -> boolean` — subitem ativo só se item e subitem existem no catálogo.
  - `pendenciasFinalizacao(...)` (mesma assinatura): só itens da lista e ativos; SIM → migrado+validado(+atualizado se `temAtualizado`); VERIFICAR bloqueia; NÃO não conta; sem `possui` → `"<NOME>: possui não respondido"`; lista sem itens → `"Escolha o sistema do cliente para trazer os itens"`; subitens não contam. Nome vem da linha (`descricao`) se o catálogo não tiver.
  - `sistemaDoProjeto({ itens, subitens, catalogo }) -> { itens: [itemId], subitens: [[subId, itemId]] }` — subitem migrado e ativo; item ativo se migrado ou com subitem migrado.
  - `nomeDeSistemaValido(nome, sistemas) -> string|""` — mensagem de erro ou "" (vazio/espaços → "Informe o nome do sistema."; repetido sem diferenciar maiúsculas → "Já existe um sistema com este nome.").
  - `podeTirar(itemId, itens, subitens) -> boolean` — falso se o item ou algum subitem dele tem `possui`, caixa marcada ou observação.
- Remove: `aplicarPadraoSistema`, `itemPreenchido` (e seus testes).

- [ ] **Step 1: Testes (falham)**, um por regra:
  - `listaDoSistema` sistema migrado → item com `possui: 1`; `ehPadrao` → sem `possui`; item já na lista não volta (Review Focus 1); id fora do catálogo é ignorado.
  - pendências: SIM sem atualizado com `temAtualizado:true` → `"PRODUTOS: falta atualizar"`; subitem VERIFICAR não aparece; item sem possui → `"PRODUTOS: possui não respondido"`; lista vazia → `"Escolha o sistema do cliente para trazer os itens"`; item excluído do catálogo com subitens → não aparece (Review Focus 2).
  - `sistemaDoProjeto`: item não migrado com subitem migrado → item e subitem entram; item migrado, subitem não → só o item.
  - `nomeDeSistemaValido("  ", …)`, `("alterdata", [{nome:"ALTERDATA"}])` (Review Focus 4).
  - `podeTirar` com observação no subitem → false.
- [ ] **Step 2:** `node --test testes/levantamento/negocio.test.mjs` → FAIL.
- [ ] **Step 3:** implementar.
- [ ] **Step 4:** `npm run -s test:unid` → PASS.
- [ ] **Step 5: Commit** `Levantamento: regras da lista propria do projeto`.

### Task 3: Operações (gravações)

**Files:**
- Modify: `levantamento/js/operacoes.js`
- Test: `testes/levantamento/operacoes.test.mjs`

**Interfaces:**
- Consumes: `listaDoSistema`, `sistemaDoProjeto` (Task 2).
- Produces:
  - `opsSalvarItemCatalogo({ itemId, dados, subitens, excluidos = [] })` — subitem grava só `{ descricao }`; `excluidos` (ids de subitens) viram `del`.
  - `opsExcluirItemCatalogo({ itemId, subitemIds })` — `del` dos subitens e do item.
  - `opsSalvarSistema({ sistemaId, nome, padrao, antes, depois })` — `antes/depois = { itens: Set<id>, subitens: Map<subId,itemId> }`; grava `{ nome, padrao: !!padrao }`, `set` `{}`/`{ itemId }` do que foi marcado, `del` do desmarcado.
  - `opsListaDoProjeto({ projetoId, itens, subitens })` — `set` de cada linha (saída de `listaDoSistema`).
  - `opsTirarDoProjeto({ projetoId, itemId, subitemIds })` — `del` do item e subitens.
  - `opsMarcarItem` — inalterado (linha já existe; `update` do campo).
- Remove: `opsItensDoPadrao`.

- [ ] **Step 1: Testes (falham):** subitem sem `perguntar`; excluído vira `del`; `opsSalvarSistema` desmarcar subitem → `del` em `padraoSubitens/s1`; `opsListaDoProjeto` grava `descricao`.
- [ ] **Step 2:** `node --test testes/levantamento/operacoes.test.mjs` → FAIL. **Step 3:** implementar. **Step 4:** `npm run -s test:unid` → PASS.
- [ ] **Step 5: Commit** `Levantamento: operacoes do catalogo, sistemas e lista do projeto`.

### Task 4: Tela Itens e Subitens

**Files:** Modify `levantamento/js/itens.js`, `levantamento/itens.html` (botão "Excluir item" no modal), `levantamento/js/catalogo.js` e `levantamento/js/dados.js` (formato sem `perguntar`), `testes/leituras/dados.mjs` (sem `perguntar`).

- [ ] Subitem: descrição + botão lixeira (`title="Excluir subitem"`); salvo → `confirm("Excluir o subitem \"X\"? Nos projetos que já usam, ele fica inativo.")` e entra em `excluidos`; novo → só sai da lista.
- [ ] "Excluir item" no modal (só item já salvo): `confirm` com o mesmo aviso; `opsExcluirItemCatalogo` + `opsCatalogoPronto(lista sem o item)` num lote.
- [ ] Testes: `testes/levantamento/catalogo.test.mjs` — `comItem`/`semItem(lista, id)` (nova, em `catalogo.js`) tira o item do documento pronto.
- [ ] `npm run -s test:unid` e `node testes/leituras/medir.mjs --so "Itens e Subitens"` → sem aviso, 2 leituras.
- [ ] **Commit** `Itens e Subitens: excluir item e subitem, sem perguntar ao cliente`.

### Task 5: Tela Sistemas

**Files:** Modify `levantamento/js/sistemas.js`, `levantamento/sistemas.html`, `levantamento/js/dados.js` (`lerPadraoDoSistema` → `{ itens: Set, subitens: Map }`; `lerSistemas` traz `padrao`).

- [ ] Modal: nome, caixa "Padrão para sistema novo", e a lista do catálogo com uma caixa por item e por subitem (subitem recuado). Marcar subitem marca o item; desmarcar o item desmarca os subitens.
- [ ] Lista de sistemas mostra "(padrão)" ao lado do nome do padrão.
- [ ] `node testes/leituras/medir.mjs --so Sistemas` → sem aviso; leituras ≤ as de hoje (22).
- [ ] **Commit** `Sistemas: lista de marcar e sistema padrao`.

### Task 6: Projeto — lista própria, incluir, tirar, virar sistema novo

**Files:** Modify `levantamento/js/projeto.js`, `levantamento/projeto.html`; preload (`node testes/ambiente-teste/preload.mjs --gravar` se mudar import).

- [ ] Aba Itens desenha só as linhas do projeto (`est.itens`/`est.subitens`), nome do catálogo ou da linha; linha inativa (`!linhaAtiva`) com classe `lev-inativo`, controles `disabled` e o texto "excluído do cadastro". Sem linhas: "Escolha o sistema do cliente para trazer os itens".
- [ ] Ao salvar o projeto com sistema novo/trocado: `listaDoSistema` (com `ehPadrao` do sistema) → `opsListaDoProjeto` em `emLotes(…, 6)`; o `confirm` vira "Trazer para o projeto os itens do sistema que ainda não estão na lista?". Sai o botão "Aplicar padrão do sistema" e `aplicarPadrao*`.
- [ ] "Incluir item": `<select>` com itens do catálogo fora da lista (+ subitens dele, todos marcados por padrão); grava com `listaDoSistema(…, ehPadrao: true)` só para os escolhidos. Na linha de um item, "+ subitem" lista subitens do catálogo fora da lista.
- [ ] "Tirar do projeto" na linha do item quando `podeTirar`; `confirm` e `opsTirarDoProjeto`.
- [ ] "Virar sistema novo" (só `veTodosProjetos`): `prompt` do nome, `nomeDeSistemaValido`, `sistemaDoProjeto` → `opsSalvarSistema({ padrao:false, antes:vazio, depois })` em lotes de 6; aviso "Sistema \"X\" criado com N itens."
- [ ] Finalizar usa a `pendenciasFinalizacao` nova.
- [ ] `testes/leituras/medir.mjs`: telas "Projeto, aba Itens" e "Finalizar sem abrir Itens" com textos esperados novos; sem aviso e leituras ≤ as de hoje (113/114).
- [ ] `npm run -s test:unid` → PASS.
- [ ] **Commit** `Projeto: lista propria de itens, incluir, tirar e virar sistema novo`.

### Task 7: Conversão para a produção e fechamento

**Files:** Create `efetivacao/converter-sistemas.mjs`; Modify `efetivacao/efetivar.mjs` (passo 4 roda a conversão em vez da cópia de cadastros), `testes/efetivacao/gravacoes-main.mjs` (gravação "salvar sistema" do código antigo marcada como recusa aprovada), `docs/efetivacao.md`; Test `testes/efetivacao/converter-sistemas.test.mjs`.

**Interfaces:** `converterPadrao(docs) -> { gravar: [{caminho, dados}], apagar: [caminho] }` — `padraoItens` com `possui: 1` → `{}`; `possui` 2/3 → apagar; `padraoSubitens` com `possui: 1` → `{ itemId }`; resto → apagar.

- [ ] Teste (falha) → implementar → passa. Script: `--seco` padrão (mostra), `--gravar` com `currentDocument.exists: true` (só mexe no que existe), lê e grava via REST como `copiar-cadastros-levantamento.mjs`.
- [ ] Rodar tudo: `npm run -s test:unid`, `npm run -s test:regras`, `node testes/leituras/medir.mjs`, ensaio com cópia nova; `npm run publicar:teste -- --seco`.
- [ ] Revisão final (revisor separado), correções, e pedir ao Marcos para publicar no teste.
- [ ] **Commit** `Itens por sistema: conversao dos sistemas e roteiro da efetivacao`.
