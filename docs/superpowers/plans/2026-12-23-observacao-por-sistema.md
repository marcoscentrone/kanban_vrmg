# Observação por sistema e 23 sistemas novos — Plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cada sistema guarda uma observação por item e por subitem, que vai para a linha do projeto quando ela entra; e 23 sistemas novos são criados com todo o cadastro marcado.

**Architecture:** Dois grupos novos dentro do sistema (`obsItens`, `obsSubitens`), um registro só quando há texto. Funções puras em `negocio.js`/`operacoes.js`, leitura em `dados.js`, telas Sistemas e Projeto usando-as. A criação dos 23 sistemas é um script em `efetivacao/` via REST do Firestore com o token do Firebase CLI.

**Tech Stack:** JS módulos sem build, Firebase SDK 12.19.0 (CDN), Firestore, `node:test`, emulador (`testes/emulador.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-23-observacao-por-sistema-design.md`

## Global Constraints

- Regra aprovada pelo Marcos (23/12/2026): ver = `entraNoLevantamento`; criar, editar e apagar = `entraNoLevantamento` (MIGRACAO comum e supervisor, e admin); sistema `padrao`: ninguém grava.
- Observação: até 5000 caracteres; só existe registro com texto (`trim()` não vazio); apagar o texto apaga o registro.
- `obsItens/{itemId}` = `{ observacao }`; `obsSubitens/{subitemId}` = `{ itemId, observacao }`.
- Sistema Padrão: sem observação (tela não mostra campo; regra nega).
- Linha que já está no projeto não muda. "Virar sistema novo" não copia observação.
- Os 23 nomes, exatamente: Alterdata WShop, Avance, Avanço, Contec, Diamante, Fácil, Ganso, Getway, VRMaster, Intersolid, JMaster, Linear, MAC Sistemas, Mobne, Profit, RCA PDV Itaocara, SIG, Sambanet, Senior, Sia Criare, Softcom, Telluria, Uniplus.
- Nada do banco do Ruan é usado. Siad não é tocado.
- Mudança de regra no mesmo commit: `regras/desenvolvimento.rules` + tela + testes PERMITE/NEGA + `matriz.md` (linha e assinatura, `git add -f`) + `COLECOES` em `ambiente-teste/gerar.mjs`. `regras/producao.rules` não muda.
- Antes de cada commit: `git checkout -- firestore.rules firestore.indexes.json`. Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Gravar no site de teste ou na produção só com o OK do Marcos. Navegador sem janela só com os perfis fixos `%LOCALAPPDATA%\kanban-testes\perfis\0..5`.

## Review Focus

- Observação só com espaços: tratada como vazia (apaga o registro, não grava).
- "Padrão do sistema" com item **não** marcado que tem observação: o item não entra, a observação não aparece.
- "+ subitem" de um item que já está no projeto: o subitem entra com a observação dele no sistema.
- Nome já existente com outra grafia ("LINEAR", "Facil"): o script reconhece pelo nome sem acento e sem caixa, e não confunde "Avance" com "Avanço".
- Salvar sistema com muitas observações e marcas: as gravações vão em lotes de 6, como hoje; nenhuma passa de 20 acessos.

---

### Task 1: Funções puras e leitura

**Files:**
- Modify: `levantamento/js/modelo.js`, `levantamento/js/negocio.js`, `levantamento/js/operacoes.js`, `levantamento/js/dados.js`
- Test: `testes/levantamento/negocio.test.mjs`, `testes/levantamento/operacoes.test.mjs`

**Interfaces:**
- Produces:
  - `caminhoObsItem(sistemaId, itemId)`, `caminhoObsSubitem(sistemaId, subitemId)` (modelo.js, com `c("obsItens")` / `c("obsSubitens")`).
  - Tipo `Obs = { itens: Map<itemId, string>, subitens: Map<subId, { itemId, texto }> }`; `OBS_VAZIA()` devolve um novo vazio.
  - `obsDosDocs(itens: [{id, observacao}], subitens: [{id, itemId, observacao}]) -> Obs` (negocio.js), ignorando texto vazio.
  - `listaDoSistema({ ..., obs })`: `obs` opcional; linha nova recebe `observacao: obs.itens.get(id)` / `obs.subitens.get(id)?.texto`, senão `""`.
  - `opsObsSistema({ sistemaId, antes: Obs, depois: Obs }) -> ops[]` (operacoes.js): texto novo ou mudado = `set` (`{ observacao }` / `{ itemId, observacao }`), texto que ficou vazio = `del`, igual = nada. Texto gravado com `trim()`.
  - `lerObsDoSistema(db, sistemaId) -> Promise<Obs>` (2 `getDocs`); `lerObsDoItem(db, sistemaId, itemId) -> Promise<Obs>` (`getDoc` de `obsItens/itemId` + `query(obsSubitens, where("itemId","==",itemId))`). Sistema vazio ou Padrão → `OBS_VAZIA()` sem ler.

- [ ] **Step 1: Testes que falham**

  `negocio.test.mjs`:
  - `"obsDosDocs: ignora texto vazio ou so espacos"`: entrada `[{id:"i1",observacao:"ver EAN"},{id:"i2",observacao:"  "}]`, `[{id:"s1",itemId:"i1",observacao:"x"}]` → `itens` tem só `i1 -> "ver EAN"`; `subitens.get("s1")` = `{itemId:"i1",texto:"x"}`.
  - `"listaDoSistema: linha nova leva a observacao do sistema"`: com `obs` tendo `i1 -> "ver EAN"` e `s1 -> "x"`, `r.itens.i1.observacao === "ver EAN"`, `r.subitens.s1.observacao === "x"`; sem `obs`, `""`.
  - `"listaDoSistema: linha ja no projeto nao recebe observacao"`: `itensAtuais: { i1: {...} }` → `r.itens.i1` não existe.

  `operacoes.test.mjs`:
  - `"opsObsSistema: grava novo, apaga esvaziado, ignora igual"`: antes `i1 "a"`, `i2 "b"`, `s1 {itemId:"i1",texto:"c"}`; depois `i1 "a"`, `i2 "  "`, `i3 " novo "`, `s1 {itemId:"i1",texto:"d"}` → ops (por caminho): `set obsItens/i3 {observacao:"novo"}`, `del obsItens/i2`, `set obsSubitens/s1 {itemId:"i1",observacao:"d"}`; nada para `i1`.

- [ ] **Step 2:** `npm run -s test:unid` → FAIL (funções não existem).
- [ ] **Step 3:** Implementar as interfaces acima.
- [ ] **Step 4:** `npm run -s test:unid` → todos passam.
- [ ] **Step 5: Commit** "Observacao por sistema: funcoes puras e leitura".

### Task 2: Regra de acesso (aprovada)

**Files:**
- Modify: `regras/desenvolvimento.rules`, `ambiente-teste/gerar.mjs` (`COLECOES` + `"obsItens", "obsSubitens"`), `.claude/skills/regras-de-acesso/matriz.md`
- Test: `testes/regras/levantamento-lista.test.mjs`

**Interfaces:**
- Consumes: `opsObsSistema` (Task 1), `aplicarOps` (`testes/regras/ambiente.mjs`).

- [ ] **Step 1: Testes que falham** (bloco `// ---- Observacao por sistema (aprovado em 23/12/2026) ----`):
  - PERMITE `"ana (comum da MIGRACAO) grava observacao do item no sistema"`: `set(sistemas/s1/obsItens/i1, {observacao:"ver EAN"})`.
  - PERMITE `"sup grava observacao do subitem no sistema"`: `{itemId:"i1", observacao:"x"}`.
  - PERMITE `"ana apaga observacao do sistema"`.
  - PERMITE `"ana le a observacao do sistema"`; NEGA `"carla (COMERCIAL) le a observacao do sistema"`.
  - NEGA `"carla (COMERCIAL) grava observacao no sistema"`.
  - NEGA `"ana grava observacao no sistema Padrao"` (item e subitem).
  - NEGA `"observacao com mais de 5000 caracteres"`, `"observacao vazia"`, `"campo a mais"`, `"subitem sem itemId"`.
  - PERMITE `"ana salva 6 observacoes num lote"` via `aplicarOps(como("ana"), opsObsSistema(...))`.
- [ ] **Step 2:** `node testes/emulador.mjs testes/regras/levantamento-lista.test.mjs` → os PERMITE falham.
- [ ] **Step 3:** Em `match /levantamento/dados/sistemas/{sistemaId}`, dois `match` novos:
  `obsItens/{itemId}`: read e delete = `entraNoLevantamento`; create/update = `sistemaId != 'padrao' && entraNoLevantamento && keys().hasOnly(['observacao']) && textoObrigatorio(d,'observacao',5000)`.
  `obsSubitens/{subitemId}`: igual, com `hasOnly(['itemId','observacao'])` e `textoObrigatorio(d,'itemId',100)`. Delete no Padrão: `sistemaId != 'padrao'` também.
  Matriz: linha nova "Observação por sistema `obsItens`, `obsSubitens`" e assinatura nova.
- [ ] **Step 4:** `npm run -s test:regras` → todos passam; `npm run -s publicar:teste -- --seco` → "tudo conferido".
- [ ] **Step 5: Commit** (regra + matriz + gerar + testes) "Observacao por sistema: regra (aprovada)".

### Task 3: Tela Sistemas

**Files:**
- Modify: `levantamento/js/sistemas.js`, `levantamento/css/levantamento.css`

**Interfaces:**
- Consumes: `lerObsDoSistema`, `opsObsSistema`, `OBS_VAZIA` (Task 1).

- [ ] **Step 1:** Em `abrir`: `est.obsAntes = ehPadrao ? OBS_VAZIA() : await lerObsDoSistema(...)` (junto com o padrão, `Promise.all`); `est.obsDepois` = cópia.
- [ ] **Step 2:** `linha(...)` ganha, fora do Padrão, `<input class="lev-obs-sis" maxlength="5000" data-obs-item=… [data-obs-sub=…]>` com o texto; `disabled` quando `est.soVer`. Evento `input` atualiza `est.obsDepois`.
- [ ] **Step 3:** `salvar`: `ops = [...opsSalvarSistema(...), ...opsObsSistema({ sistemaId, antes: est.obsAntes, depois: est.obsDepois })]`, em `emLotes(ops, 6)`, o primeiro lote com o nome (como hoje).
- [ ] **Step 4:** Trocar o aviso do Padrão: "Num projeto, os itens entram com o \"Possui\" como Verificar." (era "em branco").
- [ ] **Step 5:** `npm run -s test:unid` passa; `node testes/leituras/medir.mjs --so Sistemas` (perfis fixos) → anotar as leituras de abrir um sistema (esperado +2).
- [ ] **Step 6: Commit** "Sistemas: observacao por item e subitem".

### Task 4: Projeto recebe a observação

**Files:**
- Modify: `levantamento/js/projeto.js`

**Interfaces:**
- Consumes: `lerObsDoSistema`, `lerObsDoItem`, `listaDoSistema({ obs })` (Task 1).

- [ ] **Step 1:** `trazerDoSistema`: fora do sistema Padrão, ler `obs = await lerObsDoSistema(db, sistemaId)` junto com o padrão; passar `obs` a `listaDoSistema`.
- [ ] **Step 2:** `abrirIncluir` e "+ subitem": ler (e guardar em `est.obsDoItem[sistema|item]`) `lerObsDoItem`; `incluirDoCatalogo(padrao, botao, acao, obs)` repassa a `listaDoSistema`. Falha na leitura: segue sem observação (console.error).
- [ ] **Step 3:** `npm run -s test:unid` passa; `node testes/leituras/medir.mjs --so Projeto` → Itens/Finalizar sem mudança (113/114).
- [ ] **Step 4: Commit** "Projeto: linha nova leva a observacao do sistema".

### Task 5: Script dos 23 sistemas

**Files:**
- Create: `efetivacao/criar-sistemas.mjs`
- Test: `testes/efetivacao/criar-sistemas.test.mjs`
- Modify: `docs/efetivacao.md` (passo novo, depois da regra no ar)

**Interfaces:**
- Consumes: `clienteDeLeitura`, `tokenDoCli`, `docDoRest`, `camposParaRest`, `ehPrincipal`, `PROJETO` (`efetivacao/firestore-rest.mjs`).
- Produces:
  - `NOMES_SISTEMAS` (os 23, na ordem da spec).
  - `chaveDoNome(nome) -> string` (maiúsculas, sem acento, sem espaços nas pontas).
  - `planoDeSistemas({ nomes, existentes: [{id, nome}], catalogo: [{id, subitens:[{id}]}], marcas: { [sistemaId]: { itens:Set, subitens:Set } }, novoId: () => string }) -> { criar: [{id, nome}], marcar: [{ caminho, dados }] }`: nome existente (por `chaveDoNome`) reaproveita o id e não é recriado; marca que já existe não entra; nunca usa o id `padrao`.
- Uso: `node efetivacao/criar-sistemas.mjs [--teste] [--gravar]` — sem `--gravar` só mostra; `--teste` usa o prefixo `teste_` em todas as coleções. Catálogo lido de `catalogoPronto/atual`. Gravação com `:commit` em lotes de 500; criação com `currentDocument.exists: false`.

- [ ] **Step 1: Testes que falham:**
  - `"chaveDoNome: ignora acento e caixa"`: `chaveDoNome(" Fácil ") === chaveDoNome("FACIL")`; `chaveDoNome("Avance") !== chaveDoNome("Avanço")`.
  - `"planoDeSistemas: cria os que faltam e marca todo o catalogo"`: nomes `["Linear","Ganso"]`, existentes `[{id:"L1",nome:"LINEAR"}]`, catálogo `i1{s1,s2}`, `i2{}`, marcas `{L1:{itens:{i1}}}` → `criar = [{id:"n1",nome:"Ganso"}]`; `marcar` tem `L1/padraoSubitens/s1 {itemId:"i1"}`, `L1/padraoSubitens/s2`, `L1/padraoItens/i2 {}` e os 4 de `n1`; não tem `L1/padraoItens/i1`.
  - `"planoDeSistemas: rodar de novo nao faz nada"`: tudo existente e marcado → `criar` e `marcar` vazios.
  - `"planoDeSistemas: NOMES_SISTEMAS tem os 23 da spec"`: `length === 23`, contém `"RCA PDV Itaocara"` e `"Avanço"`.
- [ ] **Step 2:** `node --test testes/efetivacao/criar-sistemas.test.mjs` → FAIL.
- [ ] **Step 3:** Implementar; `principal()` imprime quantos criar e quantas marcas, e só grava com `--gravar`.
- [ ] **Step 4:** Testes passam; `node efetivacao/criar-sistemas.mjs --teste` (só leitura) → mostra 22 a criar, Linear reaproveitado, ~3.300 marcas. **Pedir o OK do Marcos** antes de `--teste --gravar`.
- [ ] **Step 5:** `docs/efetivacao.md`: passo "criar os 23 sistemas" (`--` sem gravar, conferir, `--gravar` com OK).
- [ ] **Step 6: Commit** "Script dos 23 sistemas com o cadastro todo marcado".

## Fechamento

- `npm run -s test:unid` e `npm run -s test:regras` → todos passam.
- `npm run -s publicar:teste -- --seco` → "tudo conferido, nada publicado".
- Revisão final da branch por um revisor novo.
- Pedir ao Marcos: `npm run publicar:teste`; depois o OK para `criar-sistemas.mjs --teste --gravar`.
