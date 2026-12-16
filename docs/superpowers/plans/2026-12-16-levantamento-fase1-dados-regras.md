# Levantamento online — Fase 1: dados e regras no Firestore — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ter os dados do Levantamento no Firestore (`levantamento/dados/...`), protegidos por regras testadas no emulador. Nada é copiado do Neon (lá só há projetos de teste).

**Architecture:** As regras novas entram no mesmo `firestore.rules` do Kanban e reaproveitam `souAdmin()`, `temCadastro()`, `meusDeps()`, `supervisionaDepto()`. Um módulo ES puro (`levantamento/js/modelo.js`) guarda constantes, caminhos e validações, e será usado pelas telas (fase 2).

**Tech Stack:** Node 24 (ESM, `node:test`), `@firebase/rules-unit-testing` + `firebase` (testes), Firebase CLI 15 (emulador), JDK 21 portátil só para o emulador.

**Spec:** `docs/superpowers/specs/2026-12-16-levantamento-online-design.md`

## Global Constraints

- **O Java da máquina não pode mudar.** O Java 8 do sistema é usado em outro projeto. Não instalar Java, não mexer em `JAVA_HOME` nem no PATH do Windows. O emulador usa um JDK 21 portátil em `%LOCALAPPDATA%\kanban-ferramentas\jdk-21`, colocado no PATH só do processo do emulador.
- **Nada de teste, script ou documentação pode ser publicado.** O Hosting publica a raiz do repositório (`"public": "."`). `firebase.json` precisa ignorar `package.json`, `package-lock.json`, `testes/**` e `docs/**`.
- **Os testes rodam no projeto `demo-kanban`**, nunca no `kanbanvr`.
- **Os nomes das subcoleções são exatamente os do spec:** `atividades`, `itens`, `subitens`, `privado`, `atividadesModelo`, `padraoItens`, `padraoSubitens`, `catalogoItens`, `catalogoSubitens`, `auditoria`.
- **Departamento:** a string `"MIGRACAO"`. Os cards continuam em `kanban_cards` nesta fase.
- **Datas de calendário:** texto `AAAA-MM-DD` ou `""`. `dataCadastro`, `atualizadoEm` e `em` são timestamps.
- **Sem cópia do Neon:** não ler nem gravar nada no Neon. `origem.tipo` é só `manual` ou `artia`.
- **Textos de tela e mensagens em português**, sem acento nos comentários de código, como no resto do repo.

## Review Focus

1. **Trocar o responsável por alguém sem MIGRACAO** (ou um usuário comum trocando para outra pessoa) é recusado. Teste na Task 3.
2. **Supervisor de outro departamento** (ex.: COMERCIAL) não vê nem cria projeto, mesmo sendo supervisor. Teste na Task 3.
3. **Projeto criado sem o card no mesmo lote**, ou com card de outro departamento ou de outro responsável, é recusado: nunca fica projeto sem card. Teste na Task 3.
4. **Usuário comum fazendo consulta por collection group** (relatório entre projetos) é recusado, e não vê atividades de projetos alheios. Teste na Task 4.
5. **Razão social com mais de 189 caracteres**: o título do card é cortado em 200, sem quebrar a validação do card no Kanban. Teste na Task 2.
---

### Task 1: Ferramentas de teste e os testes atuais das regras

**Files:**
- Create: `package.json`, `testes/emulador.mjs`, `testes/regras/ambiente.mjs`, `testes/regras/kanban-acessos.test.mjs`
- Modify: `firebase.json`, `.gitignore`

**Interfaces:**
- Produces:
  - `iniciarAmbiente(): Promise<RulesTestEnvironment>`: projeto `demo-kanban`, com as regras lidas de `firestore.rules`.
  - `semearAcessos(env, acessos: Record<email, dados>): Promise<void>`: grava em `kanban_acessos` sem passar pelas regras.
  - `como(env, nome: string): Firestore`: Firestore compat autenticado como `nome + "@vrbelohorizonte.com.br"`, com `email_verified: true`.
  - A constante `D = "@vrbelohorizonte.com.br"`.
  - Scripts npm: `test:regras` e `test:unid`.

- [ ] **Step 1: Criar o `package.json`**

`{"name":"kanban-vrmg","private":true,"type":"module"}`, com `devDependencies` para `@firebase/rules-unit-testing` e `firebase`, e os scripts:
- `"test:regras": "node testes/emulador.mjs"`
- `"test:unid": "node --test testes/levantamento/"`

Rodar `npm install`. Conferir que o `.gitignore` tem `node_modules/`.

- [ ] **Step 2: Ajustar o `firebase.json`**

- Acrescentar ao `hosting.ignore`: `"package.json"`, `"package-lock.json"`, `"testes/**"`, `"docs/**"`.
- Acrescentar `"emulators": {"firestore": {"port": 8089}, "ui": {"enabled": false}}`.

- [ ] **Step 3: Escrever `testes/emulador.mjs`**

- Lê `JDK21_HOME`. O padrão é `path.join(process.env.LOCALAPPDATA, "kanban-ferramentas", "jdk-21")`.
- Se `bin/java.exe` não existir lá, sai com código 1 e esta mensagem: `JDK 21 não encontrado em <caminho>. Baixe o zip do Temurin 21 (https://adoptium.net) e descompacte nessa pasta. Não instale Java na máquina.`
- Senão, roda `firebase emulators:exec --project demo-kanban --only firestore "node --test testes/regras/"` com `spawnSync(..., {shell: true, stdio: "inherit"})`. No `env` do filho, `PATH = <jdk>/bin + path.delimiter + PATH` e `JAVA_HOME = <jdk>`.
- Sai com o código do filho.

- [ ] **Step 4: Colocar o JDK portátil**

O JDK 21 já baixado está em `C:\Users\Marcos_VRBH\AppData\Local\Temp\claude\s\289291056895\scratchpad\jdk_dl\jdk-21.0.13.1+2`. Copiar o conteúdo dessa pasta para `%LOCALAPPDATA%\kanban-ferramentas\jdk-21`. Se ela não existir mais, baixar o zip Temurin 21 x64 e descompactar nesse destino.

Conferir:
- `"%LOCALAPPDATA%\kanban-ferramentas\jdk-21\bin\java.exe" -version` responde 21;
- `java -version`, sem caminho, continua respondendo `1.8.0_491`.

- [ ] **Step 5: Escrever `testes/regras/ambiente.mjs` e `kanban-acessos.test.mjs`**

- `ambiente.mjs` exporta o que está em Interfaces.
- `kanban-acessos.test.mjs` traz os 44 casos de `C:\Users\Marcos_VRBH\AppData\Local\Temp\claude\s\289291056895\scratchpad\rulestest\teste.mjs` (as mesmas sementes e as mesmas asserções), um `test()` do `node:test` por caso. Cada caso chama `env.clearFirestore()` e semeia de novo.

- [ ] **Step 6: Rodar**

Run: `npm run test:regras`
Expected: `# pass 44` e `# fail 0`.

- [ ] **Step 7: Commit**

```bash
git add package.json package-lock.json firebase.json .gitignore testes/
git commit -m "Testes: emulador do Firestore com JDK portatil e os casos de kanban_acessos"
```

---

### Task 2: Módulo compartilhado do Levantamento

**Files:**
- Create: `levantamento/js/modelo.js`
- Test: `testes/levantamento/modelo.test.mjs`

**Interfaces:**
- Produces (todas exportadas, ESM puro, sem imports do Firebase):
  - **Constantes:** `DEPARTAMENTO = "MIGRACAO"`, `RAIZ = "levantamento/dados"`.
  - **Tabelas fixas:** `SITUACOES_PROJETO`, `SITUACOES_ATIVIDADE`, `RESPOSTAS`, `MODELOS_BANCO`, `PERIODOS`, `REGIMES`, `TIPOS_ITEM`. Cada uma é um array `[{id: number, descricao: string}]` com os ids e descrições do spec.
  - **Códigos:** `SIT_NAO_INICIADO=0`, `SIT_EM_ANDAMENTO=1`, `SIT_CONCLUIDO=2`, `SIT_CANCELADO=3`, `RESP_SIM=1`, `RESP_NAO=2`, `RESP_VERIFICAR=3`.
  - **Caminhos:** `caminhoProjeto(id)`, `caminhoAtividade(pid, aid)`, `caminhoItemProjeto(pid, itemId)`, `caminhoSubitemProjeto(pid, subId)`, `caminhoSenha(pid)`, `caminhoTipo(id)`, `caminhoModelo(tipoId, mid)`, `caminhoSistema(id)`, `caminhoPadraoItem(sid, itemId)`, `caminhoPadraoSubitem(sid, subId)`, `caminhoCatalogoItem(id)`, `caminhoCatalogoSubitem(itemId, subId)`, `caminhoAuditoria(id)`. Todos devolvem `string`, por exemplo `"levantamento/dados/projetos/15/atividades/3"`.
  - `normalizarCnpj(valor): string`: só os dígitos.
  - `validarCnpj(valor): boolean`: o mesmo algoritmo de dígitos verificadores de `project_service.validar_cnpj`. Recusa tamanho diferente de 14 e todos os dígitos iguais.
  - `tituloCard(razaoSocial: string): string`: `"Migração - " + razão social sem espaços nas pontas`, cortado em 200 caracteres.
  - `dataTexto(valor): string`: aceita `"AAAA-MM-DD"`, `""`, `null` ou `undefined`. Devolve `"AAAA-MM-DD"` ou `""`. Lança `Error("Data inválida: <valor>")` para qualquer outra coisa.

- [ ] **Step 1: Escrever os testes**

`modelo.test.mjs`:
- `validarCnpj("11.222.333/0001-81") === true`;
- `validarCnpj("11222333000180") === false`;
- `validarCnpj("00000000000000") === false`;
- `normalizarCnpj("11.222.333/0001-81") === "11222333000181"`;
- `tituloCard("  CIDADE NOVA ") === "Migração - CIDADE NOVA"`;
- `tituloCard("X".repeat(255)).length === 200`;
- `caminhoAtividade("15","3") === "levantamento/dados/projetos/15/atividades/3"`;
- `caminhoCatalogoSubitem("7","40") === "levantamento/dados/catalogoItens/7/catalogoSubitens/40"`;
- `dataTexto(null) === ""`;
- `dataTexto("2026-10-12") === "2026-10-12"`;
- `assert.throws(() => dataTexto("12/10/2026"))`;
- `PERIODOS.find(p => p.id === 4).descricao === "SOBRE AGENDAMENTO"`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run test:unid`. Expected: FAIL, com `Cannot find module`.

- [ ] **Step 3: Implementar `levantamento/js/modelo.js`**

- [ ] **Step 4: Rodar**

Run: `npm run test:unid`. Expected: PASS.

- [ ] **Step 5: Commit**

`git commit -m "Levantamento: modulo compartilhado (constantes, caminhos, CNPJ, titulo do card)"`

---

### Task 3: Regras — acesso ao Levantamento e documento do projeto

**Files:**
- Modify: `firestore.rules`. Novo bloco `match /levantamento/dados/projetos/{projetoId}`, depois do bloco de `cards_cancelados`.
- Test: `testes/regras/levantamento-projetos.test.mjs`

**Interfaces:**
- Consumes: Task 1 (`iniciarAmbiente`, `semearAcessos`, `como`, `D`).
- Produces (funções de regra no escopo `/databases/{database}/documents`, para a Task 4 usar):
  - `ehDaMigracao()`: `temCadastro() && 'MIGRACAO' in meusDeps()`.
  - `entraNoLevantamento()`: `souAdmin() || (doDominio() && ehDaMigracao())`.
  - `veTodosProjetos()`: `souAdmin() || supervisionaDepto('MIGRACAO')`.
  - `podeVerProjeto(p)` e `podeEditarProjeto(p)`: `p` é o map de dados do projeto. Vale `entraNoLevantamento()` e (`veTodosProjetos()`, ou `p.responsavelEmail == meuEmail()`, ou `p.criadoPor == meuEmail()`). `responsavelEmail` e `criadoPor` são sempre preenchidos.
  - `responsavelValido(email)`: `exists(kanban_acessos/email)` e `'MIGRACAO' in` os departamentos dele.
  - `projetoValido(d)`: as chaves são um subconjunto (`hasOnly`) da lista de campos do spec; tem (`hasAll`) os obrigatórios; os tipos e limites são os do spec (cnpj casa com `'^[0-9]{14}$'`; datas casam com `'^([0-9]{4}-[0-9]{2}-[0-9]{2})?$'`; `situacao in [0,1,2,3]`; respostas `in [1,2,3]`; `origem.tipo in ['manual','artia']`).

Regras do documento do projeto:
- **read:** `podeVerProjeto(resource.data)`.
- **create:**
  - `entraNoLevantamento()` e `projetoValido(request.resource.data)`;
  - `criadoPor == meuEmail()`;
  - `responsavelEmail == meuEmail() || veTodosProjetos()`;
  - `responsavelValido(responsavelEmail)`;
  - `kanbanCardId != ''`, e `getAfter(/kanban_cards/$(kanbanCardId))` tem `levantamentoId == projetoId`, `departamento == 'MIGRACAO'` e `responsavelEmail` igual ao do projeto.
- **update:**
  - `podeEditarProjeto(resource.data)` e `projetoValido(request.resource.data)`;
  - `criadoPor`, `dataCadastro` e `origem` não mudam;
  - o responsável só muda se `veTodosProjetos()`, e o novo tem de ser `responsavelValido`;
  - `kanbanCardId` só muda se o atual for `''`.
- **delete:** `podeEditarProjeto(resource.data)`.

- [ ] **Step 1: Escrever os testes**

Sementes de `kanban_acessos`:
- `admin` (admin);
- `sup` (supervisor, `[MIGRACAO]`);
- `supcom` (supervisor, `[COMERCIAL]`);
- `ana` e `beto` (comuns, `[MIGRACAO]`);
- `carla` (comum, `[COMERCIAL]`);
- `pend` (`[]`).

Projetos semeados sem regras:
- `p1`: responsável `ana`, criado por `sup`;
- `p2`: responsável `beto`, criado por `beto`.

Casos, cada um com `assertSucceeds` ou `assertFails`:
- **ler:** `ana` lê `p1` ✓; `ana` lê `p2` ✗; `sup` lê `p2` ✓; `admin` lê `p2` ✓; `carla` lê `p1` ✗; `supcom` lê `p1` ✗; `pend` lê `p1` ✗.
- **criar:**
  - `ana` cria para si num lote junto com o card ✓;
  - `ana` cria para `beto` ✗;
  - `sup` cria para `beto` ✓;
  - `sup` cria para `carla` (sem MIGRACAO) ✗;
  - criar sem card no mesmo lote ✗;
  - criar com o card de outro departamento ✗;
  - criar com `cnpj: "123"` ✗;
  - criar com o campo extra `xyz` ✗;
  - criar com `origem.tipo: "neon"` ✗;
  - `supcom` cria para si ✗;
  - `carla` cria para si ✗.
- **editar:**
  - `ana` muda `observacao` de `p1` ✓;
  - `ana` troca o responsável de `p1` para `beto` ✗;
  - `sup` troca o responsável de `p1` para `beto` ✓;
  - `sup` troca para `carla` ✗;
  - `ana` muda `criadoPor` ✗;
  - `sup` muda `observacao` de `p2` ✓;
  - `ana` troca `kanbanCardId` de `p1`, que já tem um card ✗.
- **apagar:** `ana` apaga `p1` ✓; `beto` apaga `p1` ✗.

Os lotes de criação usam `db.batch()` com o projeto e um card de `kanban_cards` que tem `levantamentoId` = id do projeto e `departamento: "MIGRACAO"`.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run test:regras`. Expected: os casos ✓ do Levantamento falham (as regras ainda não existem) e os 44 do Kanban passam.

- [ ] **Step 3: Implementar as funções e o bloco em `firestore.rules`**

- [ ] **Step 4: Rodar**

Run: `npm run test:regras`. Expected: tudo PASS.

- [ ] **Step 5: Commit**

`git commit -m "Regras: acesso ao Levantamento e documento do projeto"`

---

### Task 4: Regras — subcoleções, cadastros gerais, auditoria e índices

**Files:**
- Modify: `firestore.rules`, `firestore.indexes.json`
- Test: `testes/regras/levantamento-dados.test.mjs`

**Interfaces:**
- Consumes: as funções da Task 3.
- Produces:
  - **Dentro de `projetos/{projetoId}`:** os blocos `atividades/{id}`, `itens/{id}`, `subitens/{id}` e `privado/{id}`.
    - Leitura: `podeVerProjeto(get(<projeto>).data)`.
    - `create` e `update`: `podeEditarProjeto(getAfter(<projeto>).data)`, mais a validação do documento (campos e tipos do spec; `projetoId == projetoId` do caminho).
    - `delete`: `podeEditarProjeto(get(<projeto>).data)`.
  - **Collection group**, fora de `levantamento/`: `match /{caminho=**}/atividades/{id}`, `/{caminho=**}/itens/{id}` e `/{caminho=**}/subitens/{id}`, com `allow read: if veTodosProjetos()`.
  - **Cadastros gerais:** `tiposProjeto/{id}` (e `atividadesModelo/{id}`), `sistemas/{id}` (e `padraoItens/{id}`, `padraoSubitens/{id}`), `catalogoItens/{id}` (e `catalogoSubitens/{id}`). Leitura: `entraNoLevantamento()`. Escrita: `veTodosProjetos()` e a validação do documento.
  - **`auditoria/{id}`:**
    - leitura: `veTodosProjetos() || (entraNoLevantamento() && resource.data.responsavelEmail == meuEmail())`;
    - `create`: `entraNoLevantamento() && porEmail == meuEmail()`, validada por uma função `auditoriaLevValida()` própria do bloco, com os mesmos limites de tamanho da `auditoriaValida()` de `kanban_auditoria` (ela é local àquele bloco e não pode ser reaproveitada);
    - `update` e `delete`: `false`.
  - **`firestore.indexes.json`:** `fieldOverrides` com `COLLECTION_GROUP` (ASCENDING) para `atividades.situacao`, `atividades.dataTermino`, `itens.possui` e `itens.migrado`.

- [ ] **Step 1: Escrever os testes**

Mesmas sementes da Task 3, mais `p1/atividades/a1`, `p1/itens/7`, `p1/privado/senhaBanco` e `tiposProjeto/1`.

- **subcoleções do projeto:**
  - `ana` lê `a1` ✓; `beto` lê `a1` ✗;
  - `ana` atualiza `a1.situacao` para 1 ✓; `ana` atualiza `a1.situacao` para 5 ✗;
  - `ana` cria `p1/atividades/a2` ✓; `beto` cria ✗;
  - `ana` lê `privado/senhaBanco` ✓; `beto` lê ✗;
  - `ana` cria, num lote, um projeto novo com o card e `atividades/x` ✓ (prova o `getAfter`);
  - `ana` apaga `a1` ✓.
- **collection group:** `sup` faz `collectionGroup("atividades").where("situacao","==",0)` ✓; `ana` faz a mesma consulta ✗.
- **cadastros gerais:**
  - `ana` lê `tiposProjeto/1` ✓; `carla` lê ✗;
  - `ana` cria `tiposProjeto/2` ✗; `sup` cria ✓;
  - `sup` cria `catalogoItens/9` com `tipoItem: 3` ✗.
- **auditoria:**
  - `ana` cria com `porEmail` dela ✓; com `porEmail` de `beto` ✗;
  - `admin` altera ✗;
  - `sup` lê ✓.

- [ ] **Step 2: Rodar e ver falhar**

Run: `npm run test:regras`. Expected: os casos ✓ novos falham.

- [ ] **Step 3: Implementar as regras e os índices**

- [ ] **Step 4: Rodar**

Run: `npm run test:regras`. Expected: tudo PASS.

- [ ] **Step 5: Commit**

`git commit -m "Regras: subcolecoes do projeto, cadastros gerais, auditoria e indices de collection group"`

---

### Task 5: Publicar as regras

Esta tarefa mexe no Firebase de produção. **O deploy precisa da confirmação do Marcos.**

**Files:**
- Modify: `README.md`, com uma seção "Levantamento (em construção)" que aponta para o spec e explica `npm run test:unid` e `npm run test:regras` (incluindo onde fica o JDK portátil).

- [ ] **Step 1: Rodar todos os testes**

Run: `npm run test:unid && npm run test:regras`. Expected: tudo PASS.

- [ ] **Step 2: Conferir o que o Hosting publicaria**

Sem publicar o Hosting, conferir que o `hosting.ignore` do `firebase.json` contém `package.json`, `package-lock.json`, `testes/**` e `docs/**`, e que `node_modules/**` já estava lá.

- [ ] **Step 3: Publicar regras e índices (com confirmação)**

Run: `firebase deploy --project kanbanvr --only firestore:rules,firestore:indexes`. Expected: `Deploy complete!`.

- [ ] **Step 4: Conferir o Kanban em produção**

O quadro continua abrindo para um usuário comum, e a Configuração continua funcionando.

- [ ] **Step 5: Commit e push (com confirmação)**

`git commit -m "Levantamento fase 1: regras publicadas"` e `git push origin main`.
