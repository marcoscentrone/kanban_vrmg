# Transferência de responsável com aceite — design

Data: 2026-12-18 · Branch: `levantamento` · Ambiente: teste primeiro (kanbanvr-teste.web.app)

## Por quê

O responsável por uma tarefa às vezes precisa passá-la a um colega, por exemplo quando a supervisora está ausente e não pode trocar o responsável. Hoje só o admin e o supervisor do departamento colocam **outra pessoa** como responsável (regra `naoAtribuiAOutro` em `regras/desenvolvimento.rules`). O Marcos quer três coisas:

1. que o próprio responsável possa passar a tarefa;
2. que o colega precise **confirmar**;
3. que tudo fique **registrado**.

Vale para **qualquer card do Kanban**, de qualquer departamento. Card ligado a um projeto do Levantamento leva o projeto junto.

## Objetivos

- O responsável (ou o supervisor do departamento, ou o admin) pede a transferência de um card para um colega do mesmo departamento, com um motivo curto.
- O colega vê o pedido, com os dados básicos do card, e **aceita** ou **recusa**.
- Até o aceite, nada muda: o card continua com o responsável atual. Quem pediu pode **desistir**.
- No aceite, card e projeto ligado trocam de responsável no mesmo lote.
- Cada passo fica gravado (quem, para quem, motivo, quando) e aparece no histórico do card e na auditoria do Kanban.

## Fora do escopo

- Aviso por e-mail ou notificação: sem Cloud Functions, plano Spark, custo zero. O colega vê o pedido ao abrir o Kanban ou o Levantamento.
- Transferir para outro departamento.
- Transferir card arquivado (finalizado ou cancelado).
- Mudar a troca direta que o supervisor e o admin já fazem hoje. Ela continua existindo.

## Anti-objetivos (seria falha mesmo funcionando)

- Atrapalhar o quadro em uso: cards sem pedido se comportam exatamente como hoje.
- O colega receber uma tarefa sem ter aceitado.
- Card ligado ficar com responsável diferente do projeto.
- Ficar mais de um pedido aberto para o mesmo card.

## Restrições

- Firestore com regras; plano Spark: no máximo 20 acessos a documentos por lote e 1000 expressões por requisição. O mesmo padrão da fase 2: funções puras devolvem listas de operações, executadas num `writeBatch`; as regras conferem o lote com `getAfter`.
- Tudo vai primeiro para o ambiente de teste (coleções `teste_`). A produção só muda na efetivação, com aprovação do Marcos.
- Regras evoluem em `regras/desenvolvimento.rules`, com testes no emulador.

## Abordagens

| | Como | Prós | Contras |
|---|---|---|---|
| A | O pedido fica num campo do próprio card | Nada novo para ler | Perde o histórico a cada novo pedido; o colega precisaria ler o card antes de aceitar |
| **B (escolhida)** | Coleção `kanban_transferencias`, um documento por pedido; o card guarda só o id do pedido aberto | Histórico completo; fácil achar "pedidos para mim"; o colega decide sem ler o card | Uma coleção e mais regras |
| C | Só gravar a troca na auditoria, sem aceite | Mínimo | Não atende "o colega tem que confirmar" |

O Marcos deixou a escolha comigo ("pode seguir com o que decidiu"). Escolhi a B.

## Desenho

### Dados

`kanban_transferencias/{id}`:

| Campo | Conteúdo |
|---|---|
| `cardId`, `cardTitulo`, `departamento` | o card no momento do pedido |
| `inicioPrevisto`, `fimPrevisto` | datas do card, para o colega decidir |
| `levantamentoId` | `""` se o card não é ligado |
| `deEmail`, `deNome` | responsável atual |
| `paraEmail`, `paraNome` | colega |
| `motivo` | texto de até 200 caracteres, obrigatório |
| `pedidoPor`, `pedidoEm` | quem pediu (o responsável, ou o supervisor/admin em nome dele) |
| `status` | `pendente` → `aceita` \| `recusada` \| `desistida` \| `cancelada` |
| `respondidoPor`, `respondidoEm` | quem fechou o pedido e quando |

Card (`kanban_cards`): campo novo `transferenciaId`, que é `""` ou o id do pedido **pendente**. Ele garante um pedido por vez e ata o card ao pedido nas regras. Um card antigo sem o campo conta como `""`.

### Fluxos

Cada fluxo é um lote só, montado por função pura com teste de unidade e de regras.

- **Pedir.** Quem pode: o responsável do card, o supervisor do departamento ou o admin, e só com o card sem pedido aberto. Operações: criar o pedido `pendente` e gravar `card.transferenciaId = id`.
  - `paraEmail` precisa estar cadastrado em `kanban_acessos` com o departamento do card e ser diferente do responsável atual.
- **Aceitar.** Só o `paraEmail`. Operações:
  - pedido → `aceita`;
  - card: `responsavel`, `responsavelEmail` = colega, `transferenciaId = ""`;
  - se o card for ligado, projeto: `responsavelEmail`/`responsavelNome` = colega.
- **Recusar.** Só o `paraEmail`. Pedido → `recusada`; `card.transferenciaId = ""`.
- **Desistir.** Quem pediu, o responsável atual, o supervisor do departamento ou o admin. Pedido → `desistida`; `card.transferenciaId = ""`.
- **Com pedido aberto, alguém troca o responsável direto** (supervisor/admin, pelo modal do card ou pelo projeto): o mesmo lote fecha o pedido como `cancelada` e limpa `transferenciaId`.
- **Com pedido aberto, alguém finaliza, cancela ou exclui o card**: a tela fecha o pedido como `cancelada` no mesmo lote. As regras exigem que o card saia do quadro só com o pedido fechado.

### Regras (resumo do que muda)

- **`kanban_transferencias`:**
  - Leitura por `deEmail`, `paraEmail`, `pedidoPor`, supervisor do departamento, admin, e quem pode ler o card (`get` do card, para o histórico).
  - Criação só `pendente`, com o card do mesmo lote (`getAfter`) apontando para ele.
  - Mudança de `status` só de `pendente` para os finais, cada um por quem pode. O card do mesmo lote fica com `transferenciaId == ""` e, no `aceita`, com o colega como responsável.
  - Ninguém apaga.
- **`kanban_cards`:**
  - Nova exceção à `podeMexer`/`naoAtribuiAOutro`: o colega do pedido pendente pode mudar **só** `responsavel`, `responsavelEmail`, `transferenciaId` e `atualizadoEm`, e só com o pedido `aceita` no mesmo lote.
  - Gravar `transferenciaId` com um id só se o pedido for criado no lote. Limpar só fechando o pedido no lote.
- **Projeto do Levantamento:** troca de responsável também permitida ao colega quando o card do lote passa para ele por um pedido `aceita`.
- **`kanban_acessos`:** usuário comum passa a poder **ler** o cadastro das pessoas que têm um departamento em comum com ele, para escolher o colega. *Chamada minha*: o cadastro tem e-mail, departamentos e as marcas admin/supervisor, e não tem nada sigiloso. Sem isso, o comum teria de digitar o e-mail do colega.
- Os limites de acessos por lote precisam caber nos 20. Contagem prevista no aceite de card ligado: cadastro de quem aceita, pedido (depois), card (antes e depois), projeto (depois), cadastro do colega = 6.

### Telas

- **Kanban, modal do card:**
  - botão **"Passar para…"** (responsável, supervisor, admin; card sem pedido aberto). Ele abre a escolha do colega (pessoas do departamento, menos o responsável) e o motivo;
  - com pedido aberto, faixa *"Aguardando Fulano aceitar"* e botão **Desistir**;
  - seção **Histórico de transferências** (pedidos do card, do mais novo para o mais antigo).
- **Kanban, card no quadro:** selo pequeno *"aguardando aceite"* quando há pedido aberto.
- **Kanban, topo:** botão **"Para aceitar (n)"**, que só aparece com n > 0. Abre a lista dos pedidos pendentes para mim: título, departamento, de quem, motivo, datas e botões **Aceitar** / **Recusar**.
- **Levantamento:**
  - na lista de projetos, bloco **"Projetos para você aceitar"** (pedidos pendentes para mim com `levantamentoId`), com Aceitar / Recusar;
  - na tela do projeto, o mesmo **"Passar para…"**, a faixa de aguardando e o histórico, usando as mesmas funções do Kanban.
- **Auditoria do Kanban** (`js/auditoria.js`, `ACOES`): novas ações `pediu_transf`, `aceitou_transf`, `recusou_transf`, `desistiu_transf`, `cancelou_transf`, com `de`/`para` = e-mails e o motivo. O pedido em si já é o registro completo; a auditoria aparece no relatório que já existe.

### Para quem constrói decidir

- Textos exatos das mensagens e o visual do selo e do botão, sempre no padrão do quadro (cores e estilo de `css/kanban.css`, caixas quadradas).
- Índices necessários para as consultas (`paraEmail` + `status`; `cardId` + `pedidoEm`).
- Divisão em módulos: `js/transferencias.js` (puro, operações) e a parte de leitura/tela.

## Testes

- **Unidade:** cada função de operações (pedir, aceitar com card comum e com card ligado, recusar, desistir, cancelar junto com troca direta, finalizar e cancelar).
- **Regras** (emulador):
  - permite cada fluxo a quem pode e nega aos demais;
  - nega colega de outro departamento, segundo pedido aberto, aceite por terceiro, aceite que mexe em outros campos do card e apagar pedido;
  - nega o card sair do quadro com pedido aberto;
  - confirma que nenhum lote é negado pelo limite de expressões (`negouPeloLimite`).
- **Regressão:** as suítes atuais do Kanban e do Levantamento continuam verdes; `npm run publicar:teste -- --seco` passa.

## Decisões tomadas na revisão do desenho (chamadas minhas)

1. **O colega aceita sem ler o card nem o projeto.** O lote do aceite só faz `update` de campos fixos (`responsavel`, `responsavelEmail`, `transferenciaId`, `atualizadoEm`; no projeto, `responsavelEmail`, `responsavelNome`, `atualizadoEm`). Tudo o que ele precisa vem do pedido (`cardId`, `levantamentoId`), e as regras conferem o resto com `get`/`getAfter`. A regra de leitura do card e do projeto não muda. O colega passa a ver os dois depois do aceite, como responsável.
2. **Card sem responsável não tem "Passar para…".** Ele já pode ser pego por quem é do departamento ("pegar para mim") ou atribuído pelo supervisor. `deEmail` é sempre preenchido.
3. **O aceite confere de novo o colega.** As regras do aceite verificam, em `kanban_acessos`, que ele ainda tem o departamento do card. No card ligado, a regra do projeto já exige MIGRACAO.
4. **Leitura de `kanban_acessos` pelo usuário comum.** A regra libera `resource.data.departamentos.hasAny(meusDeps())`. A tela consulta com `array-contains-any` nos departamentos da pessoa (no máximo 30). O que fica exposto: e-mail, departamentos e as marcas admin/supervisor dos colegas. **É o único afrouxamento de uma regra existente**, por isso vai destacado para o Marcos conferir.
5. **Pedido feito pelo supervisor/admin em nome do responsável:** `pedidoPor` registra quem pediu e `deEmail` o responsável. O responsável pode desistir de um pedido que não fez.
6. **Sem prazo de validade.** O pedido fica pendente até alguém responder. Supervisor/admin podem desistir dele ou trocar o responsável direto, o que o cancela.
7. **Auditoria:** cada linha `*_transf` leva `responsavelEmail` = responsável de antes (`deEmail`). No aceite, uma segunda linha com o novo responsável, para os dois verem no relatório. O colega grava as linhas do aceite/recusa em nome próprio (`porEmail` = ele).
8. **Histórico do card:** consulta por `cardId`. A regra libera os participantes (`deEmail`, `paraEmail`, `pedidoPor`), o supervisor do departamento e o admin. Liberar também "quem lê o card" fica como tentativa: se o emulador não aceitar o `get` do card numa consulta, quem não participou do pedido não vê o histórico, mas vê as linhas na auditoria.
9. **Ambiente de teste:** `kanban_transferencias` entra na lista de coleções do gerador (`ambiente-teste/gerar.mjs`, prefixo `teste_`) e no `regras/indices.json`, com os índices `paraEmail+status` e `cardId+pedidoEm`.
