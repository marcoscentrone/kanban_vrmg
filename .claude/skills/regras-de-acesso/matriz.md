# Quem pode o quê

Resumo de `regras/desenvolvimento.rules`. Mudou a regra, confira a tabela e atualize a assinatura.

Desde a efetivação de 22/12/2026, `regras/producao.rules` é igual a `desenvolvimento.rules`: esta tabela vale também para a produção (kanbanvr.web.app), depois de publicada.

Assinatura das regras: `bb2c8d4de208`

## Papéis

- **Dono do sistema:** a conta do Marcos. Lê e altera quase tudo, mesmo sem cadastro.
- **Admin:** cadastro com `admin: true`.
- **Supervisor:** cadastro com `supervisor: true`. Vale só nos departamentos dele.
- **Comum:** cadastro com pelo menos um departamento.
- **Aguardando:** entrou, mas não tem departamento. Só vê os nomes dos departamentos e pede acesso.
- **Supervisão da MIGRACAO:** supervisor que tem MIGRACAO entre os departamentos.
- Todos precisam entrar com e-mail `@vrbelohorizonte.com.br` verificado.

## Quadro

| Informação | Ver | Criar | Editar | Excluir |
|---|---|---|---|---|
| **Tarefas** `kanban_cards` | Admin: todas. Supervisor: as dos departamentos dele. Comum: as dele e as sem responsável, nos departamentos dele. | Quem tem departamento. Comum só para si ou sem responsável; supervisor (no departamento) e admin, para qualquer pessoa. | Quem criou, o responsável, o supervisor do departamento e admin. Comum pode pegar para si uma sem responsável. Tarefa antiga sem criador: quem tem acesso. O dono (`criadoPor`) não muda: só o dono do sistema troca. | Os mesmos que editam. |
| **Finalizadas e canceladas** `cards_finalizados`, `cards_cancelados` | Admin, supervisor do departamento e o responsável. | Quem podia editar a tarefa. | Ninguém. | Quem podia editar a tarefa. |
| **Pedidos de passar tarefa** `kanban_transferencias` | Quem participa, supervisor do departamento, admin e quem vê a tarefa. | O responsável, o supervisor do departamento ou admin, para colega do mesmo departamento. | Aceitar e recusar: só o colega. Desistir: quem pediu, o responsável anterior, supervisor ou admin. Cancelar: supervisor, admin ou quem arquiva/exclui a tarefa. | Ninguém. |
| **Departamentos** `kanban_departamentos` | Todos da empresa. | Admin. | Admin. Supervisor: só listas e subtarefas padrão dos departamentos dele. | Admin. |
| **Acessos** `kanban_acessos` | Admin e supervisor: todos. Comum: o próprio e, um a um, os colegas de departamento (a lista inteira é negada). | Admin: qualquer um. Supervisor: comum, dentro dos departamentos dele. A própria pessoa: só o pedido de acesso. | Admin: qualquer um. Supervisor: comum dos departamentos dele e pedidos para eles. A própria pessoa: só o pedido, enquanto aguarda. | Admin. Supervisor: comum dos departamentos dele e pedidos para eles. |
| **Auditoria** `kanban_auditoria` | Admin: toda. Supervisor: a dos departamentos dele. Comum: a das tarefas em que é responsável. | Quem é da empresa, com o próprio e-mail. | Ninguém. | Ninguém. |

Travas que valem para todos, menos o dono do sistema:

- **MIGRACAO** não é renomeada nem excluída.
- **Tarefa ligada a um projeto** não muda de departamento nem de projeto, o responsável é sempre da MIGRACAO e muda junto com o projeto. Só sai do quadro junto com o projeto.
- **Tarefa com pedido aberto:** trocar responsável ou departamento, arquivar ou excluir fecha o pedido no mesmo lote.

## Levantamento

"Quem entra" = MIGRACAO e admin. "Supervisão" = supervisão da MIGRACAO e admin.

| Informação | Ver | Criar | Editar | Excluir |
|---|---|---|---|---|
| **Projetos** `projetos` | O responsável e a supervisão. | Quem entra, para si. Supervisão: para qualquer pessoa da MIGRACAO ou sem responsável. | O responsável e a supervisão. Liberar e trocar o responsável: só a supervisão, ou o colega que aceitou o pedido. A Pasta do projeto (onde o agente grava as planilhas) segue o resto do projeto. Ninguém muda criador, data de cadastro e origem. | Supervisão, e só os que aguardam liberação. |
| **Itens, subitens, atividades, checklist e senha do banco** (dentro do projeto; o checklist guarda só as tarefas já mexidas; a lista de itens é do projeto, trazida do sistema, e o "possui" pode ficar vazio) | Quem vê o projeto. | Quem edita o projeto. | Quem edita o projeto. | Quem edita o projeto. |
| **Resumo por CNPJ** `resumosCnpj` | Quem entra. | Quem entra, sempre igual ao projeto. | Quem entra, sempre igual ao projeto. | Quem entra, se o projeto não existe mais. |
| **Sistemas e padrões** `sistemas` (o padrão é uma lista de marcar; o sistema "Padrão", id `padrao`, é todo o cadastro de itens) | Quem entra. | Quem entra (inclusive "Virar sistema novo", no projeto); o Padrão só a supervisão, com o nome "Padrão". | Quem entra, com as marcas (desmarcar apaga a marca); o Padrão só com o nome "Padrão" e sem marcas. | O sistema: supervisão, menos o Padrão (ninguém). |
| **Observação por sistema** `obsItens`, `obsSubitens` (texto de cada item e subitem naquele sistema; só existe com texto) | Quem entra. | Quem entra; no Padrão, ninguém. | Quem entra; no Padrão, ninguém. | Quem entra; no Padrão, ninguém. |
| **Itens e subitens do catálogo** `catalogoItens` | Quem entra. | Quem entra. | Quem entra, inclusive a posição do item e dos subitens na lista. | Supervisão (item e subitem já gravado). |
| **Catálogo pronto** `catalogoPronto` (o catálogo inteiro num documento, regravado ao salvar um item) | Quem entra. | Quem entra. | Quem entra. | Supervisão. |
| **Cadastro do checklist** `checklist` (etapas e tarefas num documento só, `atual`) | Quem entra. | Quem entra. | Quem entra. | Supervisão (o documento inteiro). |
| **Tipos de projeto** `tiposProjeto` | Quem entra. | Supervisão. | Supervisão. | Supervisão. |
| **Auditoria** `auditoria` | Supervisão e o responsável do projeto. | Quem entra, com o próprio e-mail. | Ninguém. | Ninguém. |

## Limitações conhecidas

- **Auditoria gravada pelo navegador.** No plano gratuito não há servidor que grave por nós. Quem tem conhecimento técnico pode alterar sem registrar ou registrar um texto falso, sempre com o próprio e-mail.
