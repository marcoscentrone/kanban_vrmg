# Regras de acesso, leituras do Firebase e código: plano

> **Para quem executa:** usar superpowers:executing-plans, tarefa por tarefa. Os passos usam caixas (`- [ ]`).

**Objetivo:** registrar quem pode fazer o quê, reduzir leituras e escritas no Firestore e enxugar o código, sem mudar o que o site faz hoje.

**Como:** primeiro as falhas confirmadas e a skill de regras; depois as leituras, da tela mais cara para a mais barata; por último o código repetido. Cada tarefa é um commit que pode ser desfeito sozinho.

**Tecnologia:** JS puro em módulos, Firebase 12.19.0 por CDN, sem bundler; testes com `node --test` e o emulador.

## Limites (valem para todas as tarefas)

- Branch `levantamento`. Nada no `main` nem em produção sem o OK do Marcos.
- `regras/producao.rules` não muda. Regra nova vai em `regras/desenvolvimento.rules`.
- **Nenhuma permissão muda sem mostrar antes "como está / como fica" e receber o OK.**
- Plano gratuito (Spark): sem Cloud Functions. Máximo de 20 acessos a documentos por lote e 1000 expressões por regra.
- Não instalar Java nem mexer em `JAVA_HOME`/`PATH`.
- Ao fim de cada tarefa: `npm run publicar:teste -- --seco` verde (hoje: 103 unidade, 346 regras, 44 do ambiente).
- Publicar no teste: só o Marcos.

## O que foi encontrado

### Falhas

| # | Falha | Como foi confirmada | Efeito |
|---|---|---|---|
| F1 | **Usuário comum salva o próprio card e o e-mail do responsável é apagado.** O quadro busca o e-mail na lista de pessoas, que a regra não deixa o usuário comum ler; a lista fica vazia e grava `responsavelEmail: ""` (`js/kanban.js`, `salvarTarefa` e `emailDoResponsavel`). | Leitura do código; no emulador, a lista é negada e a gravação vazia é aceita, com as regras de teste e com as de produção. O código também está no `main`. | A tarefa passa a contar como "sem responsável" e qualquer colega do departamento pode pegá-la. **Já existe em produção.** |
| F2 | **Supervisor na Configuração: a leitura das tarefas é negada.** `js/admin.js` pede as tarefas da empresa inteira, e o supervisor só pode ler as dos departamentos dele. | Emulador, com as duas versões das regras. | A contagem de tarefas fica em 0, e a trava que impede excluir uma lista com tarefas não funciona para ele. **Já existe em produção.** |
| F3 | Quem pode mexer num card pode trocar o **dono** dele (`criadoPor`) por fora da tela. | Emulador. | Só por fora da tela, com conhecimento técnico. A correção muda uma regra (R2). |
| F4 | A auditoria é gravada pelo navegador, depois da alteração. Alguém com conhecimento técnico pode alterar sem registrar, ou registrar um texto falso (sempre com o próprio e-mail). | Emulador. | Limitação do plano gratuito. Fica registrada na skill; **não será corrigida aqui**. |

### Leituras por abertura de tela

Contas feitas a partir do código. Os números são um **exemplo suposto**, não o volume real: 4 departamentos, catálogo com 90 itens e subitens, 10 sistemas, 100 projetos (80 encerrados), 300 tarefas no quadro da empresa. A Tarefa 3 mede de verdade.

| Tela | Hoje lê | Exemplo hoje | Depois | Tarefa |
|---|---|---|---|---|
| Sistemas | catálogo + o padrão completo de **todos** os sistemas | ~1.000 | ~25 | 4 e 5 |
| Projeto | catálogo + respostas, mesmo sem abrir a aba Itens | ~200 | ~20 (+90 ao abrir Itens) | 4 e 6 |
| Auditoria | os 500 registros mais recentes | 500 | 100, com "Carregar mais" | 8 |
| Configuração | todas as tarefas da empresa, só para contar | ~310 | ~15 | 7 |
| Configurações › Projetos | todos os projetos, mais todos os resumos de CNPJ | ~220 | ~45 | 6 |
| Relatório | quadro + **todo** o arquivo de finalizados e cancelados | cresce sempre | só os últimos 90 dias | 8 |

O Quadro já está bem resolvido: escuta só o departamento escolhido e usa cache local. Não mexo na leitura dele.

### Código

- `escapeHtml` está copiada em **12 arquivos** e `setStatus` em 7. O fluxo "Passar para…" está escrito duas vezes (Quadro e projeto).
- Cada página baixa de 13 a 19 arquivos JS, em até 7 etapas, uma esperando a outra.
- Há funções e estilos sem uso (lista na Tarefa 11).

## Regras que mudariam (preciso do seu OK em cada uma)

| # | Como está | Como fica | Quem ganha ou perde |
|---|---|---|---|
| **R1** | Não existe a coleção `catalogoPronto`; tudo o que não tem regra é negado. | `levantamento/dados/catalogoPronto/atual` guarda o catálogo inteiro num documento só. **Lê:** quem entra no Levantamento. **Grava:** supervisão de MIGRACAO e admin. | Ninguém. São as mesmas pessoas que já leem e alteram o catálogo. |
| **R2** | Responsável, dono, supervisor do departamento ou admin podem alterar qualquer campo do card, inclusive o dono (`criadoPor`). | Podem alterar tudo, **menos** `criadoPor`. Só a conta de dono do sistema continua podendo. | Ninguém perde nada na tela, que nunca altera esse campo. |

As outras tarefas não mexem em permissão.

## Riscos a conferir

1. Catálogo pronto desatualizado ou inexistente: a tela usa a leitura antiga e o próximo salvamento de um item o recria. (Tarefa 4)
2. Finalizar um projeto sem ter aberto a aba Itens: as pendências precisam ser carregadas antes de decidir. (Tarefa 6)
3. Sem internet, a contagem do servidor falha: mostrar "—" e **não** permitir excluir. (Tarefa 7)
4. Filtro que procura algo mais antigo que o carregado: a tela precisa dizer até que data carregou. (Tarefa 8)
5. Nome de responsável que não existe mais no cadastro: salvar sem trocar o nome mantém o e-mail. (Tarefa 1)

---

## Etapa 0 — Falhas

### Tarefa 1: O e-mail do responsável não se perde (F1)

**Arquivos:** criar `js/responsavel.js` e `testes/kanban/responsavel.test.mjs`; alterar `js/kanban.js`.
**Produz:** `emailParaGravar({ nome, card, pessoas, usuario }) -> string | null` (`null` = não dá para saber).

- [ ] **Teste que falha primeiro**, com `pessoas: []` (usuário comum):
  - nome igual ao do card → mantém o e-mail do card;
  - nome vazio → `""`;
  - nome da própria pessoa → o e-mail dela;
  - outro nome, desconhecido → `null`;
  - com a lista carregada e nome cadastrado → o e-mail da lista;
  - tarefa nova sem responsável → `""`.
- [ ] Implementar e usar em `salvarTarefa` (card comum e card ligado). `null` com lista vazia mostra: "Só a supervisão pode passar a tarefa para outra pessoa. Use Passar para…".
- [ ] Usuário comum deixa de pedir a lista que a regra nega; as sugestões dele passam a ser ele mesmo.
- [ ] Teste no emulador: ana salva o próprio card e `responsavelEmail` continua o dela.
- [ ] Commit: `Quadro: salvar o card nao apaga o e-mail do responsavel`.
- [ ] **Tarefas já afetadas:** na Configuração, para o admin, um aviso com as tarefas que têm nome de responsável e estão sem e-mail. Só lista; corrigir fica para o Marcos, card a card.

### Tarefa 2: A trava de excluir lista vale para o supervisor (F2)

Resolvida junto com a Tarefa 7, que troca a leitura negada por uma contagem permitida. O teste do supervisor fica lá.

## Etapa 1 — Skill de regras de acesso

### Tarefa 3: Skill `regras-de-acesso` e medidor de leituras

**Arquivos:** criar `.claude/skills/regras-de-acesso/SKILL.md`, `.claude/skills/regras-de-acesso/matriz.md`, `testes/regras/matriz.test.mjs` e `testes/leituras/medir.mjs`; alterar `.gitignore`, que hoje ignora `.claude/` inteira (passa a liberar só `.claude/skills/`).

- [ ] Usar superpowers:writing-skills para escrever a skill. Ela entra em ação quando alguém for mexer em `regras/*.rules`, em funções de permissão da tela ou em pedidos do tipo "quem pode…". O que ela manda fazer:
  1. ler `matriz.md` e a regra atual;
  2. mostrar **"Como está" / "Como fica" / quem ganha e quem perde acesso**;
  3. **parar e esperar o OK do Marcos**;
  4. alterar juntos: regra, tela, testes PERMITE/NEGA e `matriz.md`;
  5. nunca editar `regras/producao.rules`.
- [ ] `matriz.md`: a tabela abaixo, completada com os campos e exceções de cada coleção.
- [ ] `matriz.test.mjs`: falha se alguma linha `allow` de `desenvolvimento.rules` mudar sem a matriz ser revisada (a matriz guarda a assinatura das regras).
- [ ] `medir.mjs`: abre cada tela num navegador local com Firebase falso e dados fictícios e conta os documentos lidos por perfil. Gravar o "antes" em `docs/leituras.md`.
- [ ] Commit: `Skill: regras de acesso`.

**Resumo das regras de hoje, para você conferir:**

| Informação | Ver | Criar | Editar | Excluir |
|---|---|---|---|---|
| **Tarefas** | Admin: todas. Supervisor: as dos departamentos dele. Comum: as dele e as sem responsável do departamento. | Quem tem departamento. Só supervisor e admin põem outra pessoa como responsável. | Dono, responsável, supervisor do departamento ou admin. Comum pode pegar para si uma sem responsável. | Os mesmos que editam. Se houver pedido aberto, ele é fechado junto. |
| **Finalizadas e canceladas** | Admin, supervisor do departamento e o responsável. | Quem podia editar a tarefa. | Ninguém. | Os mesmos (é o "restaurar"). |
| **Pedidos de passar tarefa** | Quem participa, o supervisor, admin e quem vê a tarefa. | O responsável, o supervisor ou admin, para colega do mesmo departamento. | Aceitar e recusar: o colega. Desistir: quem pediu, o responsável anterior, supervisor ou admin. | Ninguém. |
| **Departamentos** | Todos da empresa. | Admin. | Admin. Supervisor: só listas e subtarefas do departamento dele. MIGRACAO não muda de nome. | Admin, exceto a MIGRACAO. |
| **Acessos (pessoas)** | Admin e supervisor: todos. Comum: o próprio e os colegas de departamento. | Admin. Supervisor: membro comum dos departamentos dele. A própria pessoa: só o pedido de acesso. | Admin. Supervisor: membro comum dos departamentos dele. | Admin. Supervisor: membro comum dos departamentos dele. |
| **Auditoria do quadro** | Admin: toda. Supervisor: a dos departamentos dele. Comum: a das tarefas dele. | Quem alterou, com o próprio e-mail. | Ninguém. | Ninguém. |
| **Projetos** (com itens e senha do banco) | O responsável, supervisão de MIGRACAO e admin. | MIGRACAO para si. Para outro ou sem responsável: supervisão e admin. | O responsável, supervisão e admin. Trocar o responsável direto: supervisão e admin. | Só os que aguardam liberação: supervisão e admin. |
| **Resumo por CNPJ** | Toda a MIGRACAO e admin. | Automático, sempre igual ao projeto. | Automático. | Automático. |
| **Sistemas, Itens e Subitens** | Toda a MIGRACAO e admin. | Supervisão de MIGRACAO e admin. | Os mesmos. | Os mesmos. |
| **Auditoria do Levantamento** | Supervisão, admin e o responsável do projeto. | Quem fez a ação. | Ninguém. | Ninguém. |

A conta de dono do sistema passa por cima de quase tudo.

## Etapa 2 — Menos leituras e escritas

### Tarefa 4: Catálogo em um documento só (precisa da R1)

**Arquivos:** `regras/desenvolvimento.rules`, `ambiente-teste/gerar.mjs`, `levantamento/js/dados.js`, `levantamento/js/itens.js`, `levantamento/js/operacoes.js`, testes.
**Produz:** `lerCatalogoCompleto(db)` e `lerCatalogo(db)` com a mesma saída de hoje.

- [ ] Testes PERMITE/NEGA da R1 e teste de que a saída é igual à da leitura antiga.
- [ ] Ler o documento pronto; se não existir, usar a leitura antiga. Salvar ou excluir um item regrava o pronto no mesmo lote.
- [ ] `lerDepartamentoMigracao` busca só a MIGRACAO, e não todos os departamentos.
- [ ] Commit: `Levantamento: catalogo em um documento`.

### Tarefa 5: Tela Sistemas sem ler todos os padrões

**Arquivos:** `levantamento/js/sistemas.js`, `levantamento/js/dados.js`.

- [ ] A lista usa contagem do servidor (`getCountFromServer`, 1 leitura por sistema, com o mesmo critério da coluna atual). O padrão completo só é lido ao clicar em Editar, como já acontece.
- [ ] Commit: `Sistemas: contagem no lugar do padrao completo`.

### Tarefa 6: Projetos e tela do projeto

**Arquivos:** `levantamento/js/projeto.js`, `lista.js`, `dados.js`, `resumo-dados.js`, `regras/indices.json`.

- [ ] Itens e subitens só são lidos ao abrir a aba Itens, ao finalizar ou ao aplicar o padrão. Teste: finalizar sem abrir a aba continua apontando as pendências.
- [ ] A senha só é lida ao abrir Editar.
- [ ] As listas pedem só projetos abertos; finalizados e cancelados são lidos ao escolher essa situação no filtro, que passa a ter as opções fixas.
- [ ] A conferência dos resumos de CNPJ roda uma vez por dia por navegador, em vez de a cada abertura.
- [ ] Projeto encerrado busca o card direto no arquivo certo, sem tentar os três lugares.
- [ ] Commit: `Projetos: ler so o que a tela mostra`.

### Tarefa 7: Configuração sem ler todas as tarefas (corrige F2)

**Arquivos:** `js/admin.js`, `testes/regras/kanban-acessos.test.mjs`.

- [ ] Contagem do servidor por departamento permitido. Ao excluir uma lista ou renomear um departamento, ler só as tarefas daquele departamento na hora.
- [ ] Testes: supervisor conta e lê as do departamento dele (PERMITE) e as de outro (NEGA). Se a contagem falhar, mostrar "—" e bloquear a exclusão.
- [ ] Commit: `Configuracao: contagem das tarefas no servidor`.

### Tarefa 8: Auditoria e Relatório por período

**Arquivos:** `js/auditoria-tela.js`, `js/relatorio.js`, `auditoria.html`, `relatorio.html`, `regras/indices.json`.

- [ ] Auditoria: 100 registros e "Carregar mais"; o filtro de data vai ao servidor.
- [ ] Relatório: o quadro continua ao vivo; o arquivo é lido uma vez, dos últimos 90 dias, com "Carregar mais antigas". A tela diz até que data carregou. O CSV exporta o que está carregado e avisa isso.
- [ ] Commit: `Relatorio e auditoria: ler por periodo`.

### Tarefa 9: Menos escritas

**Arquivos:** `js/kanban.js`, `levantamento/js/resumo-dados.js`, testes.

- [ ] Salvar sem mudar nada não grava. Quando muda, vão só os campos alterados.
- [ ] Projeto novo monta o resumo de CNPJ com o que acabou de gravar, sem ler de novo.
- [ ] Aplicar a R2 (`criadoPor` não muda), com testes PERMITE/NEGA e a matriz atualizada.
- [ ] Commit: `Quadro: gravar so o que mudou`.

## Etapa 3 — Código menor e mais rápido

### Tarefa 10: Funções repetidas num lugar só

**Arquivos:** criar `js/util.js`; alterar os 12 arquivos que têm cópia.
**Produz:** `$`, `escapeHtml`, `criarStatus(elemento)`, `nomeDoEmail`, `iniciais`.

- [ ] Teste de `escapeHtml` com `< > & " '`, vazio e número. Trocar as cópias, um arquivo por vez.
- [ ] Commit: `Util: funcoes comuns num arquivo`.

### Tarefa 11: Tirar o que não é usado

- [ ] Conferir um a um e remover: `ACOES`, `STATUS_FINAIS`, `fatiar30` (com o teste dela), `caminhoModelo`, `caminhoTipo`; estilos `liberada` e `limpar-btn`; o `.submenu` repetido em `levantamento.css`. As classes `p-*` e `s-*` parecem sem uso, mas são montadas pelo JS: **ficam**. `SITUACOES_ATIVIDADE` também fica: a simulação usa.
- [ ] Commit: `Limpeza: codigo sem uso`.

### Tarefa 12: Um só "Passar para…"

**Arquivos:** criar `js/passar-para.js`; reduzir `js/kanban.js` e `levantamento/js/projeto-transf.js`.

- [ ] Janela, faixa de aviso e histórico num módulo usado pelas duas telas. As operações e regras continuam em `js/transferencias.js`, com os testes atuais sem alteração.
- [ ] Commit: `Transferencia: uma tela so para os dois lados`.

### Tarefa 13: Páginas abrindo mais rápido

**Arquivos:** as 9 páginas HTML; criar `testes/ambiente-teste/preload.test.mjs`.

- [ ] `<link rel="modulepreload">` para os módulos da página e do Firebase: o navegador baixa todos juntos, em vez de em até 7 etapas. O teste falha se um módulo novo ficar fora da lista.
- [ ] Medir o desenho do Quadro com 300 tarefas fictícias. **Só mexer se passar de 50 ms.**
- [ ] Commit: `Paginas: carregar os modulos juntos`.

### Tarefa 14: Fechamento

- [ ] Rodar `medir.mjs` de novo e comparar o antes e o depois em `docs/leituras.md`, com linhas de código e tempo de abertura.
- [ ] Revisão do conjunto por um revisor separado, com foco nos 5 riscos acima.
- [ ] Marcos publica no teste e confere: salvar card como usuário comum, finalizar projeto com pendência, excluir lista como supervisor, relatório e auditoria antigos.

## O que não recomendo fazer

- **Juntar várias mudanças num só registro de auditoria:** economiza poucas escritas e obriga a mudar o formato, a tela e as regras de uma trilha que precisa ser confiável.
- **Usar bundler (Vite, esbuild):** a Tarefa 13 resolve a maior parte da espera sem criar uma etapa de compilação.
- **Dividir `kanban.js` em vários arquivos só por tamanho:** não reduz código e arrisca a tela mais usada.

## Decisões do Marcos

1. **R1 e R2:** aprova as duas mudanças de regra?
2. **Tabela de permissões:** está como você quer? Se algo estiver diferente do que imagina, vira uma mudança à parte.
3. **Relatório:** abrir com os últimos 90 dias de finalizadas e canceladas, com botão para buscar as mais antigas? Hoje abre com tudo.
4. **F1 em produção:** levar a correção antes, sozinha, ou esperar a efetivação do conjunto? Recomendo levar antes, depois de testada, porque está acontecendo no uso diário.
