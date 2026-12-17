# Levantamento fase 2 — telas — Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Telas do Levantamento (lista, novo/liberar, projeto, cadastros) no ambiente de teste, com projeto e card do Kanban ligados (criação, liberação, responsável, finalização, cancelamento, restauração).

**Architecture:** Páginas próprias em `levantamento/` no padrão do Kanban (módulos ES, SDK modular 12.19.0 por CDN, `css/kanban.css`). Toda gravação que envolve projeto + card é montada por funções **puras** em `levantamento/js/operacoes.js`, que devolvem uma lista de operações; um executor fino grava a lista num `writeBatch`. As mesmas listas são executadas nos testes de regras do emulador, provando que o que a tela grava passa nas regras. O Kanban muda só no mínimo (link, finalizar/cancelar/responsável de card ligado, arquivo/restauração levando `levantamentoId`).

**Tech Stack:** HTML/CSS/JS sem bundler; Firestore (Spark, sem Cloud Functions); regras v2; `node:test` + `@firebase/rules-unit-testing` v6 + emulador (JDK portátil).

**Spec:** `docs/superpowers/specs/2026-12-17-levantamento-fase2-telas-design.md` (sobre `docs/superpowers/specs/2026-12-16-levantamento-online-design.md`; onde divergem, vale o de 2026-12-17).

## Global Constraints

- Branch `levantamento`. Nada vai para `main` nem para produção. Publicar só com `npm run publicar:teste` (site `kanbanvr-teste.web.app`, coleções `teste_`).
- Regras novas só em `regras/desenvolvimento.rules`; `regras/producao.rules` **não muda**. `firestore.rules` e `firestore.indexes.json` são gerados (`node ambiente-teste/gerar.mjs`) — nunca editar à mão.
- Nunca instalar/alterar Java, `JAVA_HOME` ou `PATH` (Java 8 do Marcos). Os testes usam o JDK portátil já configurado em `testes/emulador.mjs`.
- Cards **não** ligados (`levantamentoId` ausente ou `""`) e outros departamentos: comportamento idêntico ao de hoje. Os 44 casos de `testes/regras/kanban-acessos.test.mjs` e os de `gerado-isolamento.test.mjs` continuam passando sem alteração.
- Visual: variáveis e classes de `css/kanban.css` (`.topbar` com borda laranja, `.btn`, `.overlay/.modal`, `.field`, Montserrat, `#FF7200`). Selects quadrados (raio 6px), nunca em pílula.
- Situações do projeto: `0` CADASTRADO (aguardando liberação, `responsavelEmail: ""`, sem `kanbanCardId`), `1` LIBERADO, `2` CONCLUIDO, `3` CANCELADO.
- Título do card: `Migração - <razão social>`, máx. 200 caracteres (`tituloCard` de `modelo.js`).
- Lotes: projeto + card + arquivo + auditoria num lote; itens/subitens em lotes de **até 6** gravações.
- Auditoria do Levantamento só com `acao` em `criar`, `finalizar`, `cancelar`.
- Quem vê/edita/finaliza/cancela projeto: responsável, supervisor de MIGRACAO, admin (sem `criadoPor`). Projeto em situação 0: só supervisor de MIGRACAO e admin.
- Commits terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. Duas pessoas editando o mesmo projeto ao mesmo tempo: cada gravação manda **só os campos que mudaram**, para não apagar a edição do outro → teste `opsEditarProjeto só inclui campos alterados` (Task 2).
2. Card do projeto apagado à mão ou ainda arquivado quando a aba Atividades abre: a aba mostra "Card não encontrado no Kanban" em vez de quebrar → `lerCardLigado` devolve `null` e a tela trata (Task 7, verificação manual listada).
3. Razão social com mais de 191 caracteres: título do card cortado em 200, sem erro de regra → teste `montarCard corta o título em 200` (Task 1).
4. Falha no meio da gravação dos itens (vários lotes de 6): repetir a operação não duplica nem estraga → itens usam o id do catálogo e `aplicarPadraoSistema` é idempotente → teste `aplicarPadraoSistema aplicado duas vezes dá o mesmo resultado` (Task 1).
5. Erro de rede/permissão em qualquer gravação: mensagem visível no padrão do Kanban (`modal-error`/`setStatus`), botão reabilitado → verificação manual listada nas Tasks 5–8.

---

## Mapa de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `levantamento/js/modelo.js` (mod.) | constantes: situações novas, `SITUACOES_PROJETO` |
| `levantamento/js/negocio.js` (novo) | lógica pura: pendências de finalização, padrão do sistema, montar card, lotes |
| `js/arquivo.js` (novo) | `dadosParaArquivo(card)` compartilhado (Kanban e Levantamento), leva `levantamentoId` |
| `levantamento/js/operacoes.js` (novo) | funções puras que devolvem listas de operações de gravação |
| `levantamento/js/executar.js` (novo) | executa uma lista de operações num `writeBatch` (CDN) |
| `levantamento/js/dados.js` (novo) | leituras/escutas do Levantamento (projetos, card ligado, catálogo, sistemas) |
| `levantamento/css/levantamento.css` (novo) | só o que falta além de `css/kanban.css` (tabelas, abas, itens) |
| `levantamento/index.html` + `js/lista.js` | lista de projetos (blocos aguardando/liberados), novo projeto, liberar |
| `levantamento/projeto.html` + `js/projeto.js` | tela do projeto: dados, editar, abas, finalizar/cancelar |
| `levantamento/sistemas.html` + `js/sistemas.js` | cadastro de sistemas e padrão de itens |
| `levantamento/itens.html` + `js/itens.js` | catálogo de itens e subitens (`temAtualizado`) |
| `js/kanban.js`, `js/relatorio.js`, `index.html` (mod.) | ligação com o projeto |
| `js/filtros-url.js` (novo) | lê `?dep=&resp=&card=` da URL do quadro (Task 10) |
| `regras/desenvolvimento.rules` (mod.) | regras da fase 2 |
| `testes/levantamento/negocio.test.mjs`, `operacoes.test.mjs` (novos) | unidade |
| `testes/regras/levantamento-fase2.test.mjs` (novo), `ambiente.mjs` (mod.) | regras executando as operações |

Formato de operação (usado nas Tasks 2–8):
`{ tipo: "set" | "update" | "delete", caminho: string, dados?: object }`; o valor `AGORA` (exportado por `operacoes.js`) é trocado por `serverTimestamp()` pelo executor. Coleções do Kanban chegam por parâmetro `col = { cards, finalizados, cancelados }` (em produção/teste vêm de `js/firebase-config.js`; nos testes, os nomes literais).

---

### Task 1: Lógica pura (`negocio.js`) e situações novas

**Files:**
- Modify: `levantamento/js/modelo.js`
- Create: `levantamento/js/negocio.js`
- Test: `testes/levantamento/negocio.test.mjs`, ajustar `testes/levantamento/modelo.test.mjs` se citar as situações antigas

**Interfaces:**
- Produces (modelo.js): `SIT_CADASTRADO=0`, `SIT_LIBERADO=1`, `SIT_CONCLUIDO=2`, `SIT_CANCELADO=3`; `SITUACOES_PROJETO` com descrições `"CADASTRADO"`, `"LIBERADO"`, `"CONCLUIDO"`, `"CANCELADO"`. Remover `SIT_NAO_INICIADO`/`SIT_EM_ANDAMENTO` (manter `SITUACOES_ATIVIDADE` como lista literal de 3 itens, sem uso novo).
- Produces (negocio.js):
  - `pendenciasFinalizacao({ subtarefas, itens, subitens, catalogo, colunaCard, colunaFinal }) -> string[]` — `itens`: `{[itemId]: {possui, migrado, validado, atualizado}}`; `subitens`: `{[subId]: {itemId, possui, migrado, validado}}`; `catalogo`: `{[itemId]: {descricao, temAtualizado, subitens: {[subId]: {descricao}}}}`. Lista vazia = pode finalizar.
  - `itemPreenchido(registro, possuiPadraoAnterior) -> boolean`
  - `aplicarPadraoSistema({ itensAtuais, padraoAnterior, padraoNovo }) -> {[itemId]: registro}` (só os que devem ser gravados)
  - `montarCard({ projetoId, razaoSocial, responsavel: {email, nome}, dataInicio, dataPrevista, departamento, criadoPor, AGORA }) -> object`
  - `emLotes(lista, tamanho = 6) -> any[][]`

- [ ] **Step 1: Escrever os testes que falham** em `testes/levantamento/negocio.test.mjs`:
  - `pendencias: tudo concluido nao tem pendencia` → `[]`.
  - `pendencias: card fora da ultima coluna` → contém `"Mova o card para a última coluna do Kanban primeiro"`.
  - `pendencias: subtarefa nao feita` → contém `Subtarefa "Instalação do servidor" não está feita` para `{nome:"Instalação do servidor", estado:"fazendo"}`.
  - `pendencias: item SIM sem validado` → contém `Clientes: falta validar`.
  - `pendencias: item SIM sem migrado, validado e atualizado` → `Clientes: falta migrar, validar, atualizar`.
  - `pendencias: item sem temAtualizado nao cobra atualizado` → `[]` com `migrado:true, validado:true, atualizado:false, temAtualizado:false`.
  - `pendencias: item VERIFICAR bloqueia` → `Validade do estoque: possui está VERIFICAR`.
  - `pendencias: item NAO nao conta` → `[]`.
  - `pendencias: subitem SIM de item NAO nao conta` → `[]`.
  - `pendencias: subitem SIM sem validado de item SIM bloqueia` → `Produtos › Reforma tributária: falta validar`; subitem nunca cobra atualizado.
  - `itemPreenchido`: falso para `{possui: 2}` com padrão `2`; verdadeiro se `possui` difere do padrão, se alguma caixa marcada, ou se `observacao` não vazia.
  - `aplicarPadraoSistema: primeira vez cria todos do padrao` (itensAtuais `{}`) → registro `{possui, migrado:false, validado:false, atualizado:false, observacao:""}` por item do padrão.
  - `aplicarPadraoSistema: nao mexe nos ja preenchidos`.
  - `aplicarPadraoSistema aplicado duas vezes dá o mesmo resultado` (Review Focus 4).
  - `montarCard`: `titulo` `"Migração - SUPERMERCADO EXEMPLO LTDA"`, `departamento:"MIGRACAO"`, `coluna` = 1ª coluna de `colunasDe(departamento)` (`js/colunas.js`), `subtarefas` = `subtarefasIniciais(lerPadroes(departamento))` (`js/subtarefas.js`), `prioridade:"media"`, `descricao:""`, `inicioPrevisto`/`fimPrevisto` = datas, `levantamentoId`, `responsavel`=nome, `responsavelEmail`, `criadoPor`, `criadoEm`/`atualizadoEm` = `AGORA`, `finalizadoEm:null`.
  - `montarCard corta o título em 200` (razão social de 250 letras → `titulo.length === 200`).
  - `emLotes`: 13 itens → tamanhos `[6,6,1]`; lista vazia → `[]`.

- [ ] **Step 2: Rodar e ver falhar**
  Run: `node --test testes/levantamento/negocio.test.mjs`
  Expected: FAIL (módulo `negocio.js` não existe).

- [ ] **Step 3: Implementar** `negocio.js` e as constantes em `modelo.js`. Importa só módulos puros (`./modelo.js`, `../../js/colunas.js`, `../../js/subtarefas.js`). Mensagens exatamente como nos testes; ordem: coluna, subtarefas (na ordem do card), itens (ordem de `catalogo`), subitens logo após o item pai.

- [ ] **Step 4: Rodar e ver passar**
  Run: `npm run test:unid`
  Expected: todos passam (os 24 anteriores + os novos).

- [ ] **Step 5: Commit**
  `git add levantamento/js/modelo.js levantamento/js/negocio.js testes/levantamento/` · mensagem `Levantamento: regras de negocio puras (pendencias, padrao do sistema, card)`

---

### Task 2: Operações de gravação (`operacoes.js`, `executar.js`, `js/arquivo.js`)

**Files:**
- Create: `js/arquivo.js`, `levantamento/js/operacoes.js`, `levantamento/js/executar.js`
- Test: `testes/levantamento/operacoes.test.mjs`

**Interfaces:**
- Consumes: Task 1 (`montarCard`, `SIT_*`, `caminhoProjeto`, `caminhoAuditoria`, `caminhoSenha`, `caminhoItemProjeto`, `caminhoSubitemProjeto`, `tituloCard`).
- Produces:
  - `js/arquivo.js`: `dadosParaArquivo(card) -> object` — os mesmos campos de hoje em `kanban.js` **mais** `levantamentoId` quando o card tiver.
  - `operacoes.js`: `export const AGORA`; todas devolvem `Op[]`:
    - `opsCriarProjeto({ projetoId, cardId, auditId, dados: {razaoSocial, cnpj, dataInicio, dataPrevista}, responsavel /* {email,nome} | null */, departamento, usuarioEmail, col })`
    - `opsLiberar({ projetoId, projeto, cardId, responsavel, departamento, usuarioEmail, col })`
    - `opsEditarProjeto({ projetoId, antes, depois, col })`
    - `opsFinalizar({ projetoId, projeto, card, auditId, usuarioEmail, col })`
    - `opsCancelar({ projetoId, projeto, card, auditId, usuarioEmail, col })`
    - `opsReabrir({ projetoId, cardArquivado, colArquivo, colunaFinalId, col })`
    - `opsTrocarResponsavelCard({ card, novo: {email, nome}, col })`
    - `opsExcluirCadastrado({ projetoId, itemIds, subitemIds })`
  - `executar.js`: `executarOps(db, ops) -> Promise<void>` (um `writeBatch`; `AGORA` → `serverTimestamp()`, inclusive em objetos aninhados de 1 nível).

- [ ] **Step 1: Testes que falham** em `testes/levantamento/operacoes.test.mjs` (col = `{cards:"kanban_cards", finalizados:"cards_finalizados", cancelados:"cards_cancelados"}`):
  - `criar com responsavel`: 3 ops — `set` projeto (`situacao:1`, `kanbanCardId`, `responsavelEmail`, `criadoPor`, `dataCadastro:AGORA`, `origem:{tipo:"manual",id:""}`, **sem** `tipoProjetoId`), `set` `kanban_cards/<cardId>` (= `montarCard`), `set` auditoria `acao:"criar"`.
  - `criar sem responsavel`: 2 ops — projeto `situacao:0`, `responsavelEmail:""`, sem `kanbanCardId`; auditoria `criar`; nenhum card.
  - `liberar`: `update` projeto `{situacao:1, responsavelEmail, responsavelNome, kanbanCardId, atualizadoEm:AGORA}` + `set` card; sem auditoria.
  - `opsEditarProjeto só inclui campos alterados` (Review Focus 1): `antes`/`depois` diferindo só em `quantidadeLoja` → 1 op `update` com `{quantidadeLoja, atualizadoEm}`.
  - `editar razao social de projeto liberado atualiza titulo do card`; `editar datas atualiza inicioPrevisto/fimPrevisto do card`; `editar responsavel atualiza responsavel/responsavelEmail do card`; projeto em situação 0 não gera op de card.
  - `finalizar`: `set` `cards_finalizados/<id>` com `levantamentoId`, `status:"finalizado"`, `arquivadoEm:AGORA`, `arquivadoPor`; `delete` card; `update` projeto `situacao:2`; `set` auditoria `finalizar`.
  - `cancelar`: idem com `cards_cancelados`, `"cancelado"`, `situacao:3`, auditoria `cancelar`.
  - `reabrir`: `set` card (campos de hoje em `restaurarCard` + `levantamentoId`), `delete` arquivo, `update` projeto `situacao:1`.
  - `trocar responsavel no card`: `update` card + `update` projeto `responsavelEmail/responsavelNome`.
  - `dadosParaArquivo sem levantamentoId nao cria o campo` (card não ligado continua igual ao de hoje).

- [ ] **Step 2: Rodar e ver falhar** — `node --test testes/levantamento/operacoes.test.mjs` → FAIL (módulos ausentes).
- [ ] **Step 3: Implementar.** Campos da auditoria: exatamente os que `auditoriaLevValida` aceita em `regras/desenvolvimento.rules` (ler a função antes). `executar.js` importa `writeBatch, doc, serverTimestamp` do CDN 12.19.0, como `kanban.js`.
- [ ] **Step 4: Rodar e ver passar** — `npm run test:unid` → todos passam.
- [ ] **Step 5: Commit** — `Levantamento: operacoes de gravacao projeto+card como listas puras`.

---

### Task 3: Regras da fase 2

**Files:**
- Modify: `regras/desenvolvimento.rules`, `testes/regras/ambiente.mjs`, `testes/regras/levantamento-projetos.test.mjs`, `testes/regras/levantamento-dados.test.mjs`
- Create: `testes/regras/levantamento-fase2.test.mjs`

**Interfaces:**
- Consumes: Task 2 (`ops*`, `AGORA`).
- Produces (ambiente.mjs): `aplicarOps(db, ops) -> Promise` (compat `batch`; `AGORA` → `FieldValue.serverTimestamp()`); `projetoBase` sem `tipoProjetoId` e com `situacao: 1`.

Mudanças nas regras (todas dentro de `desenvolvimento.rules`):
- `camposObrigatoriosProjeto()` sem `tipoProjetoId`.
- `podeVerProjeto(a,p)`: `entraNoLevantamento(a) && (veTodosProjetos(a) || (p.situacao != 0 && p.responsavelEmail == meuEmail()))`.
- Criar: situação 0 só `veTodosProjetos`, `responsavelEmail == ""`, sem `kanbanCardId`; situação 1 como hoje (card no mesmo lote, `cardDoMesmoLote`); nenhuma outra situação na criação.
- Atualizar:
  - 0 → 1 (liberar) só `veTodosProjetos`, com `responsavelValido` e `cardDoMesmoLote`.
  - 1 → 2 exige, depois do lote, card inexistente em `kanban_cards` e existente em `cards_finalizados` (mesmo id); 1 → 3 idem com `cards_cancelados`.
  - 2/3 → 1 exige card existente depois do lote em `kanban_cards` com `levantamentoId == projetoId`.
  - mudar `responsavelEmail` em situação 1 exige card depois do lote com o mesmo `responsavelEmail`.
- Apagar: só situação 0 e `veTodosProjetos`.
- `kanban_cards`:
  - create com `levantamentoId != ""` exige projeto depois do lote com `kanbanCardId == cardId`.
  - update de card ligado que muda `responsavelEmail`: novo ≠ `""`, `responsavelValido`, e projeto depois do lote com o mesmo e-mail.
  - delete de card ligado exige projeto depois do lote em situação 2 ou 3.
  - Sem mudança para card sem `levantamentoId`.
- `catalogoItens`: aceitar `temAtualizado` (bool).

- [ ] **Step 1: Testes que falham** em `levantamento-fase2.test.mjs` (mesmo `caso(...)` com `negouPeloLimite` dos arquivos existentes; usar `aplicarOps` com as funções da Task 2):
  - PERMITE sup cria projeto sem responsavel (situação 0); NEGA ana cria projeto sem responsável.
  - NEGA ana lê projeto em situação 0; PERMITE sup lê.
  - PERMITE sup libera para ana (opsLiberar); NEGA ana libera; NEGA liberar sem o card no lote; NEGA liberar para carla (COMERCIAL).
  - NEGA beto lê projeto criado por beto e liberado para ana (quem criou e não é responsável não vê).
  - PERMITE ana finaliza (opsFinalizar); NEGA projeto ir para 2 sem arquivar o card; NEGA apagar card ligado sem mudar o projeto; NEGA carla finaliza card ligado (não edita o projeto).
  - PERMITE ana cancela (opsCancelar).
  - PERMITE ana reabre (opsReabrir) e o projeto volta para 1; NEGA reabrir projeto sem recriar o card.
  - PERMITE sup troca responsável no card para beto (opsTrocarResponsavelCard); NEGA trocar para `""`; NEGA trocar para carla; NEGA trocar só no card sem o projeto.
  - NEGA criar card com `levantamentoId` de projeto existente fora da criação (ligar card avulso).
  - PERMITE sup apaga projeto em situação 0; NEGA apagar projeto em situação 1.
  - PERMITE gravar `temAtualizado:false` no catálogo (sup); NEGA `temAtualizado:"x"`.
  - PERMITE card sem `levantamentoId` continua criando/atualizando/apagando como hoje (um caso de cada, ana).
- [ ] **Step 2:** Ajustar os testes existentes à mudança de significado (situação 0 → `situacao: 1` no `projetoBase`, retirar casos que dependiam de `criadoPor` dar leitura, remover `tipoProjetoId`). Registrar cada caso alterado na mensagem de commit.
- [ ] **Step 3: Rodar e ver falhar** — `npm run test:regras` → os novos casos falham pelas regras (não por erro de sintaxe; conferir que nenhum `negouPeloLimite`).
- [ ] **Step 4: Implementar as regras.** Ler o cadastro uma vez (`meuAcessoLev()`), validar só chaves alteradas. Comentários em português no estilo do arquivo.
- [ ] **Step 5: Rodar e ver passar** — `npm run test:regras` → todos passam, incluindo `kanban-acessos` (44) e `gerado-isolamento` (14) sem alteração; `npm run test:unid` verde.
- [ ] **Step 6: Commit** — `Levantamento: regras da fase 2 (liberacao, finalizar/cancelar/reabrir ligados)`.

---

### Task 4: Ligação no Kanban

**Files:**
- Modify: `js/kanban.js`, `js/relatorio.js`, `index.html`
- (usa `js/arquivo.js`, `levantamento/js/operacoes.js`, `levantamento/js/negocio.js`, `levantamento/js/executar.js`, `levantamento/js/dados.js` da Task 5 — se ainda não existir, criar aqui só `lerProjeto`, `lerItensDoProjeto`, `lerCatalogo`)

**Interfaces:**
- Consumes: Tasks 1–3; `dados.js`: `lerProjeto(db, id) -> Promise<object|null>`, `lerItensDoProjeto(db, id) -> Promise<{itens, subitens}>`, `lerCatalogo(db) -> Promise<catalogo>`.

- [ ] **Step 1:** Leitura dos cards (`kanban.js` ~l.400, `relatorio.js` ~l.105) passa a guardar `levantamentoId: typeof dados.levantamentoId === "string" ? dados.levantamentoId : ""`.
- [ ] **Step 2:** `dadosParaArquivo` de `kanban.js` passa a vir de `js/arquivo.js` (apagar a cópia local).
- [ ] **Step 3:** `finalizarTarefa`/`cancelarTarefa`: se `card.levantamentoId`, carregar projeto (sem permissão → `erroModal` "Você não pode finalizar esta tarefa: ela está ligada a um projeto do Levantamento que você não edita."), calcular `pendenciasFinalizacao` (só no finalizar) e, havendo pendências, listá-las no `erroModal`; senão `executarOps(db, opsFinalizar|opsCancelar(...))`. Card não ligado: código de hoje, intocado.
- [ ] **Step 4:** `salvarTarefa` em card ligado: responsável vazio ou fora de MIGRACAO → `erroModal` "Card ligado a um projeto do Levantamento precisa de um responsável da MIGRACAO."; responsável trocado → grava com `opsTrocarResponsavelCard` (+ os demais campos no mesmo lote) e mantém `registrarEdicao`.
- [ ] **Step 5:** `relatorio.js` `restaurarCard`: card com `levantamentoId` usa `opsReabrir`; sem, código de hoje.
- [ ] **Step 6:** Link "Levantamento" na topbar de `index.html` (`a#linkLevantamento.btn-ghost`, `href="levantamento/"`, oculto por padrão), mostrado em `mostrarAtalhoAdmin` quando `permissao.admin || permissao.departamentos.includes("MIGRACAO")`.
- [ ] **Step 7: Verificar** — `npm run test:regras` e `npm run test:unid` verdes; `node ambiente-teste/gerar.mjs` sem erro e `ambiente-teste/site/js/kanban.js` importando o `modelo.js` prefixado (grep por `teste_` no `ambiente-teste/site/levantamento/js/modelo.js`).
- [ ] **Step 8: Commit** — `Kanban: card ligado ao Levantamento (finalizar, cancelar, responsavel, restaurar)`.

---

### Task 5: Base das páginas + lista de projetos

**Files:**
- Create: `levantamento/index.html`, `levantamento/js/lista.js`, `levantamento/js/dados.js` (completar), `levantamento/css/levantamento.css`

**Interfaces:**
- Consumes: `protegerPagina`, `ajustarSubmenu`, `montarBarraUsuario` (`js/auth.js`); `COLECAO_*` e `db` (`js/firebase-config.js`); `colunasDe` (`js/colunas.js`).
- Produces (`dados.js`): `escutarProjetos(db, { permissao, email }, callback) -> unsubscribe` (supervisor/admin: todos; comum: `responsavelEmail == email`), `lerDepartamentoMigracao(db) -> Promise<object>`, `pessoasDaMigracao(db) -> Promise<{email,nome}[]>`, `nomeDaColunaDoCard(card, departamento) -> string` (Finalizado/Cancelado para arquivados).

- [ ] **Step 1:** `index.html` no padrão de `relatorio.html`: `.board-shell` > `.topbar` (h1 `Levantamento de <span>Migração</span>`, subtítulo, `a.btn-ghost` "← Voltar ao quadro" para `../`), `nav.submenu` Projetos | Sistemas | Itens e Subitens. Quem não é de MIGRACAO nem admin vê "Acesso só para o departamento MIGRACAO."
- [ ] **Step 2:** Bloco "Cadastrados — aguardando liberação" (só supervisor/admin) e bloco "Liberados", colunas e filtros exatamente como no spec; situação = `nomeDaColunaDoCard`. Usuário comum: só o bloco Liberados com os projetos dele.
- [ ] **Step 3: Verificar** — `npm run gerar:teste`; abrir com `npm run simulacao` não cobre estas páginas, então a verificação visual é no site de teste depois da Task 9. Aqui: `node --check` em cada `.js` novo e `npm run test:unid` verde.
- [ ] **Step 4: Commit** — `Levantamento: lista de projetos`.

---

### Task 6: Novo projeto e liberar

**Files:** Modify `levantamento/index.html`, `levantamento/js/lista.js`

- [ ] **Step 1:** Modal "Novo projeto" (`.overlay/.modal`, `.field`): razão social, CNPJ (`validarCnpj`/`normalizarCnpj`), responsável (supervisor/admin: select de `pessoasDaMigracao` com opção "— deixar aguardando liberação —"; comum: o próprio nome fixo, como `.campo-dono`), data de início, data prevista (prevista ≥ início). Aviso `.aviso` sobre o card. Salvar → `executarOps(db, opsCriarProjeto(...))` com ids de `doc(collection(...)).id`.
- [ ] **Step 2:** Botão **Liberar** na linha: exige responsável escolhido → `opsLiberar`. Botão **Excluir** (só situação 0) → confirma → `opsExcluirCadastrado`.
- [ ] **Step 3:** Erros: mensagem no `modal-error`, botão reabilitado (Review Focus 5).
- [ ] **Step 4: Verificar** — `node --check`; `npm run test:regras` verde.
- [ ] **Step 5: Commit** — `Levantamento: novo projeto e liberacao`.

---

### Task 7: Tela do projeto

**Files:** Create `levantamento/projeto.html`, `levantamento/js/projeto.js`; Modify `levantamento/js/dados.js`

**Interfaces:** Produces (`dados.js`): `lerCardLigado(db, cardId, col) -> Promise<card|null>` (procura em `cards`, depois `finalizados`, depois `cancelados`), `escutarItensDoProjeto(db, id, cb)`, `lerSenha(db, id)`, `lerSistemas(db)`, `lerPadraoDoSistema(db, sistemaId)`.

- [ ] **Step 1:** Cabeçalho (razão social, CNPJ, responsável, situação, link "Ver card no Kanban" → `../`), botões Editar / Finalizar / Cancelar (Excluir = Cancelar).
- [ ] **Step 2:** "Dados do levantamento" em grade, com a **senha visível**. Modal Editar com o questionário completo (campos e códigos do spec da fase 1), sistema, datas e responsável (só supervisor/admin). Salvar → `opsEditarProjeto` (+ `privado/senhaBanco` se mudou). Ao informar/trocar o sistema: `aplicarPadraoSistema` → `emLotes(…, 6)` → um `executarOps` por lote; ao trocar, `confirm("Aplicar o padrão do sistema novo nos itens ainda não preenchidos?")`.
- [ ] **Step 3:** Aba Atividades: `lerCardLigado`; lista nome, estado (○ a fazer / ◑ fazendo / ✓ feito, de `ESTADO_INFO`), comentário 💬, resumo "Feitas: X de Y", botão "Abrir o card no Kanban". Card ausente → "Card não encontrado no Kanban." (Review Focus 2). Só leitura.
- [ ] **Step 4:** Aba Itens: catálogo em ordem, Possui (select SIM/NÃO/VERIFICAR com cores verde/cinza/amarelo, raio 6px), Migrado/Validado/Atualizado (checkbox; "não se aplica" se `temAtualizado === false`), Observação; subitens com ▾. Cada mudança grava só aquele item (`update` do doc do item).
- [ ] **Step 5:** Finalizar: `pendenciasFinalizacao` → se houver, faixa de aviso listando e destacando linhas; senão confirma → `opsFinalizar`. Cancelar: confirma → `opsCancelar`.
- [ ] **Step 6: Verificar** — `node --check`; `npm run test:unid` e `npm run test:regras` verdes.
- [ ] **Step 7: Commit** — `Levantamento: tela do projeto`.

---

### Task 8: Cadastros (Sistemas, Itens e Subitens)

**Files:** Create `levantamento/sistemas.html`, `levantamento/js/sistemas.js`, `levantamento/itens.html`, `levantamento/js/itens.js`

- [ ] **Step 1:** Itens e Subitens: lista do catálogo; criar/editar item (`descricao` ≤ 255, `tipoItem` 1/2, `temAtualizado` checkbox padrão marcado, `observacao`), subitens (`descricao`, `perguntar`). Escrita só supervisor de MIGRACAO/admin; os demais veem só leitura.
- [ ] **Step 2:** Sistemas: criar/editar (`nome` ≤ 60) e o padrão por item/subitem (Possui + observação), gravando em lotes de 6.
- [ ] **Step 3: Verificar** — `node --check`; testes verdes.
- [ ] **Step 4: Commit** — `Levantamento: cadastros de sistemas e itens`.

---

### Task 9: Publicar no teste e conferir

**Files:** Modify `README.md` (seção "Ambiente de teste": como entrar no Levantamento)

- [ ] **Step 1:** `npm run publicar:teste -- --seco` → gera e roda todas as suítes, sem publicar. Expected: unidade e regras verdes, "produção confere".
- [ ] **Step 2:** **Pedir o OK do Marcos** e então `npm run publicar:teste`. Expected: deploy completo só de `firestore:rules,firestore:indexes,hosting:teste`.
- [ ] **Step 3:** Conferência manual no `kanbanvr-teste.web.app` (anotar o resultado no ledger): faixa TESTE em todas as páginas do Levantamento; criar sem responsável (sup) → aparece só no bloco amarelo; liberar → card no Kanban do responsável; editar sistema → itens aparecem; finalizar com pendência → aviso; mover card para a última coluna, concluir tudo, finalizar → card e projeto finalizados; restaurar no relatório → projeto volta para Liberado; produção `kanbanvr.web.app` sem mudança.
- [ ] **Step 4: Commit** — `README: Levantamento no ambiente de teste`.

### Task 10: Ir do projeto ao card filtrado, e do card ao projeto

Pedido do Marcos durante a conferência da Task 9 (2026-12-17):
1. "Ver card no Kanban" abre o quadro já filtrado no departamento e no responsável do projeto.
2. No card, um botão **Levantamento** ao lado da etiqueta MIGRACAO, só nos cards ligados a um projeto (`levantamentoId`).

**Files:**
- Create: `js/filtros-url.js`, `testes/kanban/filtros-url.test.mjs` (ou a pasta de testes de unidade do quadro que já existir)
- Modify: `js/kanban.js` (início dos filtros e desenho do card), `css/kanban.css` (estilo do botão), `levantamento/js/projeto.js` (links)

**Interfaces:**
- Produces: `filtrosDaUrl(search: string, { departamentos: string[], soVeProprias: boolean }) -> { departamento: string, responsavel: string, cardId: string }`. Função pura. Departamento fora de `departamentos` vira `""`. Com `soVeProprias`, o responsável vira `""`, porque o usuário comum já fica travado nele mesmo. E-mail em minúsculas.
- Produces: `linkDoQuadro({ departamento, responsavelEmail, cardId }) -> string`, no formato `../index.html?dep=MIGRACAO&resp=<email>&card=<id>`, com `encodeURIComponent`.

- [ ] **Step 1: Testes que falham** de `filtrosDaUrl`:
  - `?dep=MIGRACAO&resp=Ana@x` com MIGRACAO permitido → `{departamento:"MIGRACAO", responsavel:"ana@x", cardId:""}`;
  - departamento que a pessoa não tem → `departamento:""`;
  - `soVeProprias` → `responsavel:""`;
  - sem parâmetros → tudo `""`.
  Teste também de `linkDoQuadro`: e-mail com `+` e `@` codificado.
- [ ] **Step 2:** Rodar e ver falhar (módulo inexistente).
- [ ] **Step 3:** Implementar `js/filtros-url.js`.
- [ ] **Step 4: Quadro** (`js/kanban.js`):
  - Ao iniciar, depois de carregar os departamentos da pessoa, os filtros da URL têm prioridade sobre o `localStorage`: departamento → `filtroDepartamento` (e `lembrarDepartamento()`); responsável → `filtroResponsavel`. `preencherSelectResponsavel()` já mantém a escolha se a pessoa existir no departamento.
  - Depois, `history.replaceState` limpa a URL, para um F5 não ficar preso ao filtro.
  - Com `card=`, rolar até o card e destacá-lo por ~2 s com uma classe CSS. Se o card não estiver no quadro, não faz nada.
- [ ] **Step 5: Botão no card:**
  - Em `task-tags`, quando `card.levantamentoId`, ao lado da etiqueta: `<a class="tag-lev" href="levantamento/projeto.html?id=<levantamentoId>">Levantamento</a>`.
  - O clique leva, na mesma aba, à tela do projeto (`levantamento/projeto.html?id=`), onde se edita o projeto. Só isso: o clique não abre também o modal de edição do card do Kanban, nem começa a arrastar o card (`stopPropagation`; `draggable=false` no link).
  - Estilo quadrado (radius 6px), cor laranja do quadro, mesmo tamanho da `tag-dept`.
  - Card sem `levantamentoId` fica exatamente como hoje.
- [ ] **Step 6: Projeto** (`levantamento/js/projeto.js`): "Ver card no Kanban →" (cabeçalho) e "Abrir o card no Kanban →" (aba Atividades) usam `linkDoQuadro({ departamento: "MIGRACAO", responsavelEmail: projeto.responsavelEmail, cardId: card.id })`.
- [ ] **Step 7: Verificar:**
  - `node --check` nos arquivos;
  - `npm run test:unid` verde;
  - `npm run test:regras` verde (nenhuma regra muda);
  - `npm run publicar:teste -- --seco` verde.
- [ ] **Step 8: Commit:** `Kanban: filtro pela URL e botao Levantamento no card ligado`.
- [ ] **Step 9:** **Pedir o OK do Marcos** e publicar no teste. Conferência manual:
  - abrir um projeto → "Ver card no Kanban" → quadro em MIGRACAO, filtrado no responsável, card destacado;
  - F5 volta ao normal;
  - botão Levantamento só nos cards ligados; o clique vai para a tela do projeto (mesma aba);
  - usuário comum: abre filtrado no departamento, travado nele mesmo;
  - produção sem mudança.
