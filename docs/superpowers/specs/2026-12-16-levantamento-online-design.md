# Levantamento online integrado ao Kanban — desenho aprovado

Data: 2026-12-16 · Aprovado pelo Ruan e pelo Marcos.
Proposta completa (com diagramas): https://claude.ai/artifact/JV8sCViACvVobGxWDjmsXX
(cópia em PDF: `g:\Meu Drive\Migracao\Programacao\Proposta - Levantamento online integrado ao Kanban.pdf`).

## Decisões

- O Levantamento (hoje Flask + Neon, repo `RuanVRSoft/Levantamento`, roda como `.exe`) vai para o
  projeto Firebase `kanbanvr`, no plano gratuito (Spark), **sem Cloud Functions**.
- O código novo fica **dentro deste repositório** (pasta `levantamento/`), com um `firestore.rules`
  e um deploy só. O site fica em `kanbanvr.web.app/levantamento/`. O `.exe` e o Neon continuam
  até a fase 4.
- Uma demanda de migração cria o projeto **e** o card do Kanban numa única gravação (lote): ou os
  dois, ou nenhum. Card: título `Migração - <razão social>` (máx. 200 caracteres), departamento
  `MIGRACAO`, o Responsável do projeto, as etapas-padrão de MIGRACAO, a primeira lista.
- Preparado para o Artia: o projeto guarda `origem` (`manual` ou `artia`); projeto vindo do
  Artia usa o id fixo `artia_<id da tarefa>`. A leitura do Artia (fase 6) será um Apps Script.
- Há relatórios que cruzam projetos: **atividades, itens e subitens ficam em subcoleções** do
  projeto, consultáveis por *collection group* (só admin e supervisor de MIGRACAO).
- Pessoas e permissões vêm de `kanban_acessos` (a tabela `usuario` deixa de existir).
- SELECT das atividades: só no PostgreSQL local do VR Implantação, por um agente local, lendo
  `C:\vr\implantacao\vrimplantacao.properties` a cada execução (fase 4). Nunca no banco do cliente.
- Pastas dos projetos: Google Drive pela API (fase 3).
- **Nada é copiado do Neon** (lá só há projetos de teste). Os cadastros gerais começam vazios e são
  preenchidos pelas telas (fase 2).

## Regras de acesso do Levantamento

| Pessoa | Pode |
| --- | --- |
| Admin (inclui o dono) | Tudo |
| Supervisor de MIGRACAO | Vê e edita todos os projetos; cria para outra pessoa; mexe nos cadastros gerais; relatórios entre projetos |
| Usuário comum de MIGRACAO | Vê e edita só os projetos em que é o Responsável ou que criou; cria só para si |
| Outro departamento (comum ou supervisor), sem cadastro, ou sem departamento | Não entra |

- O Responsável precisa estar em `kanban_acessos` com `MIGRACAO` nos departamentos.
- Editar, concluir, cancelar ou apagar: quem criou, o Responsável, supervisor de MIGRACAO ou admin.
- Cadastros gerais (tipos de projeto, atividades-modelo, sistemas e padrões, catálogo de itens):
  leitura para quem entra; escrita só admin e supervisor de MIGRACAO.
- Auditoria: só três momentos são gravados: a **criação** do projeto (`acao: "criar"`), a
  **finalização** (`acao: "finalizar"`) e o **cancelamento** (`acao: "cancelar"`). Grava só em nome próprio; ninguém altera nem apaga.

## Estrutura no Firestore (`levantamento/dados/...`)

Os nomes das subcoleções são únicos no banco inteiro, para as consultas por *collection group*
não misturarem coisas diferentes.

```
levantamento/dados/
  projetos/{projetoId}
    atividades/{atividadeId}
    itens/{itemId}             (id = id do item do catálogo)
    subitens/{subitemId}       (id = id do subitem do catálogo)
    privado/senhaBanco         (anotação da senha do banco do cliente)
  tiposProjeto/{tipoId}
    atividadesModelo/{modeloId}
  sistemas/{sistemaId}
    padraoItens/{itemId}
    padraoSubitens/{subitemId}
  catalogoItens/{itemId}
    catalogoSubitens/{subitemId}
  auditoria/{registroId}
```

Registros novos usam id automático do Firestore (projeto do Artia: `artia_<id>`). Datas de calendário são texto `AAAA-MM-DD` ou `""` (igual ao Kanban).

### Campos

`projetos/{id}` — obrigatórios: `razaoSocial` (1–255), `cnpj` (14 dígitos), `situacao` (0 NAO
INICIADO, 1 EM ANDAMENTO, 2 CONCLUIDO, 3 CANCELADO), `tipoProjetoId`, `responsavelEmail`
(minúsculo, sempre preenchido), `criadoPor` (e-mail), `dataCadastro` (timestamp), `origem` (`{tipo, id}`). Opcionais: `responsavelNome`,
`sistemaId`, `dataInicio`, `dataPrevista`, `quantidadeLoja` (inteiro ≥ 0 ou null),
`modeloBancoDados` (1 LOCAL, 2 NUVEM ou null), `bancoUnificado`, `temBackup`, `temPlanilha`,
`cienciaSofthouse`, `temProfissionalTi` (respostas 1 SIM, 2 NAO, 3 VERIFICAR), `usuarioBanco`,
`responsavelValidacao` (≤ 255), `periodoDisponibilidade` (1 MANHA, 2 TARDE, 3 NOITE, 4 SOBRE
AGENDAMENTO ou null), `regimeTributario` (1 SIMPLES NACIONAL, 2 LUCRO REAL, 3 LUCRO PRESUMIDO ou
null), `pastaDriveId`, `observacao`, `kanbanCardId`, `atualizadoEm`.

`atividades/{id}`: `projetoId`, `descricao` (1–255), `dataInicio`, `dataTermino`, `situacao`
(0–2), `observacao`, `modeloId` (`""` se manual), `ordem`.
`itens/{itemId}`: `projetoId`, `possui` (1–3), `migrado`, `validado`, `atualizado`, `observacao`.
`subitens/{subitemId}`: `projetoId`, `itemId`, `possui`, `migrado`, `validado`, `observacao`.
`privado/senhaBanco`: `valor` (≤ 255).
`tiposProjeto/{id}`: `descricao`. `atividadesModelo/{id}`: `descricao`, `sql`, `mensagem`,
`nomeRelatorio` (≤ 100), `observacao`, `ordem`.
`sistemas/{id}`: `nome` (≤ 60). `padraoItens/{itemId}`: `possui`, `observacao`.
`padraoSubitens/{subitemId}`: `itemId`, `possui`, `observacao`.
`catalogoItens/{id}`: `descricao` (≤ 255), `tipoItem` (1 PADRAO, 2 PERSONALIZADA), `observacao`.
`catalogoSubitens/{id}`: `descricao` (≤ 255), `perguntar` (bool).
Card do Kanban ligado: `kanban_cards/{id}.levantamentoId` = id do projeto.

## Fases

0. Pedido de acesso no Kanban — **publicado** (commit b9a24cc).
1. Dados e regras no Firestore + testes no emulador (sem cópia do Neon).
2. Telas no Hosting, com a criação do projeto junto com o card.
   - Mesmo layout e cores do Kanban: reaproveitar as variáveis de `css/kanban.css` (paleta VR,
     laranja `#FF7200`), cabeçalho, botões e modais do quadro.
   - Num lote o Firestore limita a 20 os acessos a documentos feitos pelas regras (o emulador
     não aplica): gravar projeto + card num lote e as atividades/itens em lotes de até ~6.
   - O card ligado (`levantamentoId`) não pode mudar de departamento nem perder o vínculo.
     Finalizar/cancelar e restaurar no Kanban hoje não copiam `levantamentoId`
     (`dadosParaArquivo` e a restauração em `relatorio.js`): ajustar para levar o campo.
   - Ao trocar o Responsável do projeto, trocar também o do card.
3. Pastas no Google Drive.
4. Agente local (SELECT no PostgreSQL local). Aposenta o `.exe` e o Neon.
5. Mover o Kanban para `kanban/quadro/`, com backup.
6. Artia, por Apps Script.
