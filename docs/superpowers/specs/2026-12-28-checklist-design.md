# Checklist da migração

Combinado com o Marcos em 28/12/2026. Branch `checklist`, a partir da `main` em produção.

## Por que

A equipe acompanha numa planilha o que já foi feito em cada migração (após importar,
após validar, antes, durante e depois da virada). O checklist passa para dentro do
levantamento do cliente, ao lado de "Itens do sistema".

## O que muda

### 1. Configurações › Checklist (cadastro)

- Tela nova nas Configurações do Levantamento, ao lado de "Itens e Subitens".
- Cadastro de **etapas** (ex.: "Após Importar | Antes de Validar") e, em cada etapa,
  das **tarefas**. Criar, renomear, excluir e mudar a ordem (arrastar) de etapas e tarefas.
- Já vem cadastrado com as 5 etapas e as 53 atividades do sistema do Ruan (trocado em
  28/12/2026; antes eram as 28 tarefas da planilha do Marcos, imagem de
  28/12/2026), na mesma ordem.

### 2. Projeto › aba Checklist

- Aba nova depois de "Itens do sistema".
- Uma tabela por etapa, com a faixa de título da etapa (laranja, como na planilha) e as
  colunas **Tarefa**, **Foi feito?** (NÃO / SIM), **Data** e **Observações**.
- Mudar para SIM preenche a Data com o dia de hoje (dá para trocar); voltar para NÃO
  mantém a data digitada.
- Quem marca: quem pode editar o projeto (o mesmo das Atividades e dos Itens). Quem só vê
  o projeto vê o checklist sem editar.
- Tarefa nova no cadastro aparece em todos os projetos como NÃO. Tarefa tirada do
  cadastro continua visível (inativa, "excluída do cadastro") nos projetos que já a
  marcaram.
- O checklist não impede finalizar o projeto.

## Como (decisões)

- **Cadastro num documento só**: `levantamento/dados/checklist/atual` =
  `{ etapas: [{ id, nome, tarefas: [{ id, descricao }] }], atualizadoEm }` (a ordem é a
  da lista). A aba e a tela leem 1 documento.
- **Resposta por tarefa, dentro do projeto**: `projetos/{id}/checklist/{tarefaId}` =
  `{ projetoId, etapa, descricao, feito, data, observacao, atualizadoEm }`. Só existe
  depois de mexer na tarefa; sem documento = NÃO. `etapa` e `descricao` são copiados para
  mostrar a tarefa mesmo depois de sair do cadastro.
- Leituras: abrir a aba = 1 (cadastro) + as tarefas já mexidas do projeto. Só lê quando a
  aba é aberta.
- Limites: descrição até 255, observação até 5000, data `AAAA-MM-DD` (como nas Atividades).

## Regra de acesso (precisa do OK do Marcos à parte)

| | Como está | Como fica |
|---|---|---|
| **Cadastro do checklist** | Não existe | Ver: quem entra no Levantamento. Criar, editar e excluir etapas e tarefas: quem é da MIGRACAO (comum e supervisor) e admin. |
| **Checklist do projeto** | Não existe | Ver: quem vê o projeto. Marcar, editar e apagar: quem edita o projeto. |

## Fora do escopo

- Checklist diferente por tipo de projeto.
- Travar o Finalizar pelo checklist.
- Lembretes ou avisos de tarefas pendentes.
