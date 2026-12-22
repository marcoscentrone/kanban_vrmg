# Efetivação: levar o que está no teste para a produção

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** publicar em kanbanvr.web.app (produção) o site, as regras e os índices do branch `levantamento`, e copiar os cadastros do Levantamento do teste para a produção, sem apagar nem reescrever nenhum dado que já existe.

**Architecture:** teste e produção são o mesmo projeto Firebase (`kanbanvr`); o teste usa coleções `teste_`. Efetivar = (1) `regras/producao.rules` passa a ser `regras/desenvolvimento.rules`, (2) índices novos, (3) cadastros do Levantamento copiados de `teste_…` para as coleções sem prefixo, (4) branch `levantamento` entra na `main` e o site `producao` é publicado. Antes de tudo: cópia de segurança da produção (só leitura) e um ensaio geral no emulador local com essa cópia e as regras novas.

**Tech Stack:** Node (scripts), Firestore REST (token do Firebase CLI, como em `ambiente-teste/copiar-cadastros.mjs`), emulador do Firestore com o JDK portátil (`testes/emulador.mjs`), Firebase CLI para publicar.

**Spec:** as decisões do Marcos nesta conversa (seção "Decisões do Marcos", no fim) e `docs/efetivacao.md` (ordem regras → índices prontos → site).

## Global Constraints

- Nada na produção é apagado ou sobrescrito: cards, quadros (departamentos), pessoas (acessos), finalizados, cancelados, auditoria e transferências ficam como estão.
- Copiar do teste para a produção **só os cadastros do Levantamento**: `catalogoItens` (+ `catalogoSubitens`), `catalogoPronto`, `sistemas` (+ `padraoItens`, `padraoSubitens`). Projetos de teste **não** vão.
- Os scripts que só leem a produção podem rodar com o OK do plano. **Toda escrita na produção** (regras, índices, cópia dos cadastros, site, merge na `main`) precisa do OK do Marcos na hora, e quem roda é o Marcos (`firebase login --reauth`).
- Cópia de segurança e relatórios ficam **fora do repositório** (o repositório está no Google Drive): `C:\Users\<usuário>\kanban-copias\AAAA-MM-DD-HHmm\`. Nenhum dado de produção é commitado.
- Java 8 da máquina não é tocado; o emulador usa o JDK portátil, só no processo dele.
- Senhas (privado/senhaBanco) nunca aparecem em tela nem em relatório; na cópia de segurança vão como estão, no arquivo local.
- Qualquer mudança de regra segue a skill `regras-de-acesso`: mostrar "Como está / Como fica" e esperar o OK do Marcos.
- Horário da efetivação: de pouco uso, combinado com o Marcos; ao fim, todos dão F5.

## Review Focus

1. Card antigo que a regra nova recusa (ex.: mais de 10 etapas, prioridade fora da lista, campo de tipo errado): ninguém consegue editar → o ensaio (Task 2) lista todos antes, e eles são corrigidos ou a efetivação para.
2. Página antiga aberta no navegador (código da `main`) depois que a regra nova entra: criar, editar, mover, finalizar, cancelar e restaurar têm de continuar passando → ensaio com as gravações do código da `main` (Task 2).
3. Índice ainda sendo criado quando o site novo entra: Relatório, Auditoria e listas dão erro → o script espera todos ficarem prontos (Task 4) antes de liberar o passo do site.
4. Copiar cadastros por cima de algo que já existe na produção → o script recusa se o destino já tem documentos (Task 3), e o ensaio prova isso.
5. `firebase deploy --only firestore:indexes` oferecendo apagar índices que não estão no arquivo → responder **não**; o script usa a opção que não apaga (Task 4).

---

### Task 1: Cópia de segurança da produção (só leitura)

**Files:**
- Create: `efetivacao/firestore-rest.mjs` (token do CLI, `listarColecoes(caminho)`, `listarDocumentos(colecao)`, conversão REST ↔ JSON)
- Create: `efetivacao/copia-seguranca.mjs`
- Test: `testes/efetivacao/firestore-rest.test.mjs`
- Modify: `package.json` (`test:unid` inclui `testes/efetivacao/*.test.mjs`)

**Interfaces:**
- Produces: `valorDoRest(v)` (valor REST do Firestore → JS: `stringValue`, `integerValue`→Number, `doubleValue`, `booleanValue`, `nullValue`, `timestampValue`→`{__ts:"ISO"}`, `arrayValue`, `mapValue`) e `valorParaRest(x)` (o inverso); `docDoRest(doc)` → `{ caminho, dados }` (caminho sem o prefixo `projects/…/documents/`).
- Produces: pasta `C:\Users\<usuário>\kanban-copias\<AAAA-MM-DD-HHmm>\` com `producao.json` (`{ "<caminho>": dados, … }`, todas as coleções sem prefixo `teste_`, com subcoleções, recursivo via `:listCollectionIds`), `regras-no-ar.rules` (o que está publicado hoje, lido como em `publicar.mjs`) e `resumo.txt` (quantos documentos por coleção).

- [ ] Teste: `valorParaRest(valorDoRest(v))` devolve `v` para cada tipo acima, incluindo mapa dentro de lista e timestamp; `docDoRest` corta o prefixo do caminho.
- [ ] Rodar e ver falhar (módulo não existe).
- [ ] Implementar os dois arquivos. Coleções com nome começando por `teste_` ficam de fora. Só `GET`/`listCollectionIds`: o script não tem nenhuma chamada de escrita (o teste confere que o arquivo não contém `PATCH`, `POST` de `commit`, nem `DELETE`).
- [ ] Rodar os testes: passam.
- [ ] Marcos roda `node efetivacao/copia-seguranca.mjs` (só leitura). Esperado: `resumo.txt` com as coleções da produção (kanban_cards, kanban_acessos, kanban_departamentos, cards_finalizados, cards_cancelados, kanban_auditoria e as que existirem) e contagem batendo com o que a tela mostra (ex.: MIGRACAO com as tarefas da imagem).
- [ ] Commit: `Efetivacao: copia de seguranca da producao (so leitura)`.

### Task 2: Ensaio geral no emulador com os dados reais

**Files:**
- Create: `testes/efetivacao/ensaio.mjs` (carrega `producao.json` no emulador com as regras desligadas, liga as regras novas, roda as conferências, grava `ensaio.txt` na pasta da cópia)
- Create: `testes/efetivacao/gravacoes-main.mjs` (as gravações que o código da `main` faz, transcritas de `git show main:js/kanban.js`, `main:js/admin.js`, `main:js/relatorio.js`)

**Interfaces:**
- Consumes: `producao.json` da Task 1 (caminho por `ENSAIO_COPIA=<pasta>`), `iniciarAmbiente`/`como` de `testes/regras/ambiente.mjs`.
- Produces: `ensaio.txt` com quatro listas: (a) cards que a regra nova recusa ao editar, com o motivo; (b) gravações do código da `main` que a regra nova recusa; (c) cards com responsável e sem e-mail; (d) pessoas que perdem ou ganham acesso a algo.

- [ ] Para cada card de `kanban_cards`: como o responsável (se tiver cadastro) e como um supervisor do departamento, ler e gravar a edição mínima que a tela nova faz (`{ titulo: <o mesmo>, atualizadoEm: serverTimestamp() }`). Recusa → lista (a).
- [ ] Para uma amostra de cards por departamento (até 5): cada gravação do código da `main` — criar, editar (gravação completa do modal), mover de lista, finalizar (lote arquivo + apagar), cancelar, restaurar do arquivo, aprovar acesso — como admin, supervisor e comum. Recusa onde a `main` permitia hoje → lista (b).
- [ ] Listas (c) e (d) só leem a cópia (sem emulador para a (c)).
- [ ] Rodar com `node testes/emulador.mjs testes/efetivacao/ensaio.mjs` e `ENSAIO_COPIA` apontando para a pasta da Task 1. Esperado: (a) e (b) vazias. **Se não estiverem vazias, a efetivação para** e eu mostro ao Marcos cada caso com a correção proposta (dado ou regra; regra segue a skill `regras-de-acesso`).
- [ ] O ensaio só usa o emulador local (projeto `demo-kanban`); nada vai para a nuvem.
- [ ] Commit (só código, nunca o `ensaio.txt`): `Efetivacao: ensaio geral com a copia da producao`.

### Task 3: Script que copia os cadastros do Levantamento

**Files:**
- Create: `efetivacao/copiar-cadastros-levantamento.mjs`
- Test: `testes/efetivacao/copiar-cadastros.test.mjs`

**Interfaces:**
- Consumes: `firestore-rest.mjs` (Task 1).
- Produces: `caminhoDeProducao(caminhoTeste)` (tira `teste_` de cada coleção do caminho: `teste_levantamento/dados/teste_sistemas/s1/teste_padraoItens/i1` → `levantamento/dados/sistemas/s1/padraoItens/i1`); `ehCadastro(caminhoTeste)` (verdadeiro só para `catalogoItens`, `catalogoSubitens`, `catalogoPronto`, `sistemas`, `padraoItens`, `padraoSubitens` dentro de `teste_levantamento/dados`).

- [ ] Testes: `caminhoDeProducao` do exemplo acima; `ehCadastro` verdadeiro para os seis e falso para `teste_levantamento/dados/teste_projetos/p1`, `…/teste_resumosCnpj/x`, `…/teste_auditoria/a`, `teste_kanban_cards/c1`.
- [ ] Rodar e ver falhar.
- [ ] Implementar: lê do teste, monta a lista, e **para sem gravar** se qualquer coleção de destino já tiver documento na produção. `--seco` (padrão) mostra quantos documentos iriam por coleção e nada grava; `--gravar` grava em lotes de até 500 com `commit` do REST (mesmos ids, mesmos dados). Sem opção de sobrescrever.
- [ ] Rodar os testes: passam. Rodar `--seco` (só lê). Esperado: contagens iguais às telas de Itens e Subitens e Sistemas no kanbanvr-teste, e "produção vazia, pode copiar".
- [ ] Commit: `Efetivacao: copiar so os cadastros do Levantamento`.

### Task 4: Regras e índices de produção no repositório + script do dia

**Files:**
- Modify: `regras/producao.rules` (passa a ter o conteúdo de `regras/desenvolvimento.rules`)
- Modify: `firestore.rules`, `firestore.indexes.json` (gerados por `node ambiente-teste/gerar.mjs`)
- Modify: `.claude/skills/regras-de-acesso/SKILL.md` e `matriz.md` (dizem que a produção agora tem as regras novas)
- Create: `efetivacao/efetivar.mjs`
- Test: `testes/efetivacao/indices.test.mjs`

**Interfaces:**
- Produces: `indicesProntos(resposta)` → `{ prontos: n, total: n, faltam: [nome] }` a partir da resposta de `GET …/databases/(default)/collectionGroups/-/indexes` (estado `READY`).

- [ ] **Antes de mexer em `producao.rules`:** seguindo a skill `regras-de-acesso`, mostrar ao Marcos "Como está (produção hoje) / Como fica" para cada coleção que muda, gerado do diff entre `regras/producao.rules` e `regras/desenvolvimento.rules`, com quem ganha e quem perde. Esperar o OK.
- [ ] Teste de `indicesProntos` (todos `READY` → faltam vazio; um `CREATING` → aparece em faltam). Rodar e ver falhar; implementar; passar.
- [ ] Copiar o conteúdo; gerar; rodar em paralelo `npm run -s test:unid` e `REGRAS_ARQUIVO=regras/producao.rules node testes/emulador.mjs` (todas as regras). Esperado: tudo passa, incluindo `kanban-dono.test.mjs` (a R2 agora está na produção).
- [ ] `efetivar.mjs` faz o dia, passo a passo, e pede `SIM` antes de cada escrita: (1) nova cópia de segurança (Task 1); (2) `firebase deploy --only firestore:rules`; (3) `firebase deploy --only firestore:indexes` sem `--force` (não apaga índice) e espera, consultando a cada 30 s, até `indicesProntos` sem faltas; (4) `copiar-cadastros-levantamento.mjs --gravar`; (5) avisa para fazer o merge e publicar o site (Task 5). Para em qualquer erro e mostra como voltar (regras: `regras-no-ar.rules` da cópia).
- [ ] `publicar.mjs` continua conferindo "produção no ar = `producao.rules`": até o passo (2) rodar, o `publicar:teste` vai parar — é esperado e está escrito na saída do script.
- [ ] Commit: `Efetivacao: regras novas na producao (repositorio) e script do dia`. **Ainda não publica nada.**

### Task 5: Merge na `main` e o dia da efetivação

**Files:**
- Modify: `docs/efetivacao.md` (passos reais, com os comandos e o horário combinado)
- Modify: `README.md` (produção com Levantamento)

- [ ] Rodar tudo de novo (unidade, regras nas duas versões, contador de leituras, ensaio com uma cópia nova). Esperado: verde e listas (a) e (b) do ensaio vazias.
- [ ] Revisão final por um revisor separado, com foco no Review Focus acima.
- [ ] Com OK do Marcos: Pull Request `levantamento` → `main` (sem merge automático). O Marcos aprova e faz o merge.
- [ ] No horário combinado, o Marcos roda `node efetivacao/efetivar.mjs` (passos 1 a 4) e depois, na `main`, `firebase deploy --only hosting:producao`.
- [ ] Conferência com o Marcos e mais uma pessoa da MIGRACAO: abrir o Quadro (tarefas iguais às de antes), editar e mover um card, Relatório e Auditoria antigos, Configuração (contagens), Projetos (lista vazia), criar um projeto de verdade, Itens e Subitens e Sistemas com os cadastros copiados.
- [ ] Aviso para todos: "Atualizamos o Kanban. Dê F5 (ou feche e abra a aba)."
- [ ] Se algo der errado: site → Firebase console, Hosting, histórico de versões, reverter para a anterior; regras → publicar `regras-no-ar.rules` da cópia. Dados não precisam voltar (nada foi apagado); os cadastros copiados podem ficar.
- [ ] Commit: `Efetivacao: passos do dia documentados`.

---

## O que não está neste plano

- Corrigir cards antigos com dado fora da regra: só se o ensaio achar algum; aí vira uma pergunta ao Marcos com a correção proposta.
- Restrição da chave da API e domínios autorizados (pendência de segurança): depois da troca de domínio.
- Fases 3–6 do Levantamento.

## Decisões do Marcos

- 22/12/2026: copiar **só os cadastros** do Levantamento (itens, subitens, sistemas e padrões). Projetos de teste ficam no teste.
- 22/12/2026: na produção já existem quadros e tarefas em uso por várias pessoas; **nada pode ser excluído**.
- A correção do e-mail do responsável vai junto na efetivação (não precisa ir antes, sozinha).
