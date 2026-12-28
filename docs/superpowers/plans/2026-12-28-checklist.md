# Checklist da migração — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** cadastro de etapas/tarefas do checklist nas Configurações e aba Checklist no projeto, onde cada tarefa é marcada NÃO/SIM com data e observação.

**Architecture:** funções puras em `levantamento/js/checklist-modelo.js` (seed, edição do cadastro, linhas da aba, resposta); leitura/gravação em `dados.js`; tela nova `levantamento/checklist.html` + `js/checklist.js`; aba no projeto em `js/projeto-checklist.js` (como `projeto-transf.js`). O cadastro é um documento só, gravado numa transação (lê, aplica a mudança, grava).

**Tech Stack:** JS puro em módulos, Firebase 12.19.0 (CDN), Firestore, `node --test`, emulador de regras.

**Spec:** docs/superpowers/specs/2026-12-28-checklist-design.md (regras aprovadas pelo Marcos em 28/12/2026).

## Global Constraints

- Cadastro: `levantamento/dados/checklist/atual` = `{ etapas: [{ id, nome, tarefas: [{ id, descricao }] }], atualizadoEm }`.
- Resposta: `levantamento/dados/projetos/{id}/checklist/{tarefaId}` = `{ projetoId, etapa, descricao, feito, data, observacao, atualizadoEm }`; sem documento = NÃO.
- Limites: nome da etapa e descrição da tarefa 1–255; observação até 5000; data `AAAA-MM-DD` ou vazia.
- Regra do cadastro: ver = quem entra; criar/editar = quem entra (MIGRACAO comum + supervisor, admin); apagar o documento = supervisão (`veTodosProjetos`).
- Regra do projeto: ver = `podeVerProjeto`; criar/editar/apagar = `podeEditarProjeto`.
- A aba só lê quando é aberta. O checklist não trava o Finalizar.
- Coleção nova `checklist` entra em `COLECOES` (ambiente-teste/gerar.mjs); matriz.md com linha e assinatura nova.
- Nada em `regras/producao.rules`. Nada na main, nada publicado sem o Marcos.

## Review Focus

1. Duas pessoas editando o cadastro ao mesmo tempo: uma não pode apagar a mudança da outra (transação lê de novo).
2. Tarefa excluída do cadastro com resposta no projeto: continua aparecendo, inativa, sem editar.
3. Projeto concluído/cancelado ou quem só vê: aba sem campos editáveis.
4. Digitando a observação enquanto outra gravação re-renderiza: não perde o texto.
5. Cadastro ainda não criado: a tela oferece "Cadastrar o checklist padrão"; a aba avisa.

---

### Task 1: funções puras

**Files:**
- Create: `levantamento/js/checklist-modelo.js`
- Modify: `levantamento/js/modelo.js` (caminhos)
- Test: `testes/levantamento/checklist.test.mjs`

**Interfaces:**
- Produces:
  - modelo.js: `caminhoChecklist()` → `${RAIZ}/${c("checklist")}/atual`; `caminhoChecklistProjeto(pid, tid)`.
  - `CHECKLIST_INICIAL` (5 etapas, 28 tarefas, ids `e1..e5` e `t01..t28`, na ordem da planilha).
  - `validarCadastro(cad) → string[]` (vazio = ok).
  - `comEtapa(cad, id, nome)`, `renomearEtapa(cad, id, nome)`, `semEtapa(cad, id)`, `comTarefa(cad, etapaId, id, descricao)`, `renomearTarefa(cad, etapaId, id, descricao)`, `semTarefa(cad, etapaId, id)`, `moverEtapa(cad, de, para, depois)`, `moverTarefa(cad, etapaId, de, para, depois)`: todas devolvem cadastro novo, sem mexer no original; nome com `trim()`.
  - `linhasDoChecklist(cad, respostas) → [{ nome, linhas: [{ tarefaId, descricao, feito, data, observacao, inativa }] }]`: respostas é `{ tarefaId: doc }`; respostas de tarefa que saiu do cadastro entram no fim da etapa de mesmo nome, ou num bloco novo com o nome copiado; `inativa: true`.
  - `respostaNova({ projetoId, etapa, descricao, antes, campo, valor, hoje }) → dados` (sem `atualizadoEm`): `feito` vira true com data vazia → data = hoje; voltar para NÃO mantém a data.
  - `hojeISO(date)` → `AAAA-MM-DD` no horário local.

- [ ] Step 1: testes — seed tem 5 etapas e 28 tarefas e passa em `validarCadastro`; nome vazio/só espaços e 256 caracteres dão erro; id repetido dá erro; cada edição devolve novo e não muda o original; `moverTarefa` só dentro da etapa; `linhasDoChecklist` sem respostas = tudo NÃO; tarefa removida com resposta aparece inativa no fim da etapa; etapa removida vira bloco próprio; `respostaNova` SIM preenche hoje, SIM com data mantém, NÃO mantém data; `hojeISO(new Date(2026,11,5))` = `2026-12-05`.
- [ ] Step 2: `node --test testes/levantamento/checklist.test.mjs` → FAIL (módulo não existe).
- [ ] Step 3: implementar.
- [ ] Step 4: mesmo comando → PASS; `npm run -s test:unid` → tudo passa.
- [ ] Step 5: commit.

### Task 2: regras, testes de regra, matriz, COLECOES

**Files:**
- Modify: `regras/desenvolvimento.rules`, `ambiente-teste/gerar.mjs`, `.claude/skills/regras-de-acesso/matriz.md`
- Test: `testes/regras/levantamento-checklist.test.mjs`

- [ ] Step 1: testes (fixture como levantamento-lista: p1 com responsável ana):
  - cadastro: PERMITE ana, beto, sup, admin criarem `atual` válido; NEGA carla; NEGA id `outro`; NEGA campo a mais; NEGA etapas não-lista; NEGA mais de 30 etapas; NEGA `atualizadoEm` diferente de `request.time`; PERMITE ler ana; NEGA ler carla; NEGA ana apagar; PERMITE sup apagar.
  - projeto: PERMITE ana criar resposta válida; NEGA beto; PERMITE sup; NEGA projetoId diferente; NEGA descrição vazia; NEGA data `28/12/2026`; NEGA observação de 5001; NEGA feito não-bool; NEGA campo a mais; PERMITE ana ler; NEGA beto ler; PERMITE ana apagar; NEGA carla apagar.
- [ ] Step 2: `node ambiente-teste/gerar.mjs && node testes/emulador.mjs testes/regras/levantamento-checklist.test.mjs` → FAIL nos PERMITE.
- [ ] Step 3: regras: `match /levantamento/dados/checklist/{docId}` (read entra; create/update `docId == 'atual'` && entra && `hasOnly(['etapas','atualizadoEm'])` && `etapas is list && size() <= 30` && `atualizadoEm == request.time`; delete veTodosProjetos) e, dentro do projeto, `match /checklist/{tarefaId}` com `checklistValido(d)` no padrão de `atividadeValida`. `"checklist"` em COLECOES. Linhas na matriz e assinatura nova.
- [ ] Step 4: mesmo comando → PASS; `npm run -s test:regras` → tudo passa.
- [ ] Step 5: commit.

### Task 3: dados + tela Configurações › Checklist

**Files:**
- Modify: `levantamento/js/dados.js` (`lerChecklist(db)` → cadastro ou null; `gravarChecklist(db, mudar)` em `runTransaction`: lê, `mudar(cad)`, valida, grava com `serverTimestamp()`; `lerRespostasChecklist(db, pid)` → `{ tarefaId: dados }`), `gestao.html`, `sistemas.html`, `itens.html` (link "Checklist" no submenu, depois de "Itens e Subitens")
- Create: `levantamento/checklist.html`, `levantamento/js/checklist.js`
- Modify: `testes/ambiente-teste/preload.mjs`, `testes/ambiente-teste/faixa-config.test.mjs`, `testes/leituras/medir.mjs` (página nova)

- Tela: etapas em blocos com o nome num campo (grava ao sair), "× etapa" (com confirmação), lista de tarefas com campo, × e pegador para arrastar dentro da etapa; pegador no título da etapa para arrastar etapas; "+ Nova tarefa" por etapa e "+ Nova etapa" no topo. Sem cadastro: botão "Cadastrar o checklist padrão" grava `CHECKLIST_INICIAL`. Quem não entra no Levantamento: aviso, como as outras telas.
- [ ] Step 1: incluir a página em `PAGINAS` do preload e na lista do faixa-config.test → `npm run -s test:unid` FAIL.
- [ ] Step 2: criar página e script; `node testes/ambiente-teste/preload.mjs --gravar`.
- [ ] Step 3: `npm run -s test:unid` → PASS; `npm run -s publicar:teste -- --seco` → OK.
- [ ] Step 4: commit.

### Task 4: aba Checklist no projeto

**Files:**
- Create: `levantamento/js/projeto-checklist.js` (`iniciarChecklist({ db, projetoId, est, editavel, usuario })`, `abrirChecklist()`)
- Modify: `levantamento/projeto.html` (botão `data-aba="checklist"` e `<section id="abaChecklist">`), `levantamento/js/projeto.js` (`abrirAba`), `levantamento/css/levantamento.css` (faixa laranja da etapa)

- Primeira abertura: lê cadastro + respostas; tabela por etapa (faixa laranja), colunas Tarefa, Foi feito? (NÃO/SIM), Data, Observações. Grava ao mudar (`setDoc` com `respostaNova` + `serverTimestamp`). Não editável: `editavel()` falso ou linha inativa. Não re-renderiza com foco num campo de texto.
- [ ] Step 1: `npm run -s test:unid` e `npm run -s publicar:teste -- --seco` → OK.
- [ ] Step 2: commit.

## Verificação final

- `npm run -s test:unid` → tudo passa.
- `npm run -s test:regras` → tudo passa.
- `npm run -s publicar:teste -- --seco` → OK.
- `git checkout -- firestore.rules firestore.indexes.json` antes de cada commit.
