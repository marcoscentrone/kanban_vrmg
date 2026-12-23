# Itens por sistema: catálogo, sistemas e a lista própria do projeto

Desenho aprovado na conversa com o Marcos em 22/12/2026. Levantamento já em produção (kanbanvr).

## Por que

Antes da reunião com o cliente, o projeto é criado sem saber o sistema dele. Na reunião se descobre o
sistema: se já migramos esse sistema, os itens e subitens que ele tem já são conhecidos; se é um sistema
novo, parte-se de um padrão e o que ele tem é descoberto ao longo de muito tempo. O projeto deve mostrar
só o que faz sentido para o sistema do cliente, e o que foi aprendido num sistema novo deve poder virar
um sistema cadastrado, para o próximo cliente com o mesmo sistema já vir pronto.

O subitem serve para saber se aquele sistema tem o dado para migrar, e se foi migrado e validado.

## Objetivos

1. **Itens e Subitens** (catálogo) só cadastra. O subitem perde o "Perguntar ao cliente" e ganha um botão
   **Excluir**.
2. **Sistemas** vira uma lista de marcar: em cada sistema, marca-se quais itens e subitens ele tem.
   Desmarcar tira o item ou subitem daquele sistema. Um dos sistemas é o **PADRÃO (sistema novo)**,
   cadastrado como os outros.
3. **Projeto**: nasce sem sistema e sem itens. Ao escolher o sistema, o projeto grava **a própria lista**
   com os itens e subitens marcados no sistema. Para cada um continua: possui, migrado, validado,
   atualizado (item) e observação. Dá para **incluir** no projeto qualquer item ou subitem do catálogo
   que não veio do sistema.
4. Botão **Virar sistema novo** no projeto: pede o nome e cria um sistema marcado com os itens e
   subitens que estão **migrados** no projeto; o que não está migrado fica desmarcado.
5. **Excluir no catálogo**: some do cadastro, dos sistemas e de projetos novos. Nos projetos que já tinham
   o item, ele continua aparecendo, apagado e sem poder mexer, e deixa de contar nas pendências para
   finalizar o projeto ("perde a regra").

## Fora do escopo / o que não pode acontecer

- Nada já preenchido num projeto some por causa de mudança no catálogo ou no sistema (anti-objetivo).
- Mudar um sistema não altera projetos já começados (consequência aceita da abordagem escolhida).
- Importar a planilha de itens e subitens do Marcos: passo seguinte, separado (depois deste desenho).
- Kanban: não muda.

## Abordagens consideradas

- **A) O projeto guarda a própria lista (escolhida pelo Marcos).** Ao escolher o sistema, o projeto grava
  seus itens e subitens, cada um com o nome. Mudanças no sistema não mexem em projetos em andamento;
  excluir do catálogo não apaga nada no projeto; "Virar sistema novo" lê só a lista do projeto. Custo:
  melhoria num sistema não chega sozinha a projetos já começados.
- **B) O projeto olha o sistema ao vivo.** A aba Itens mostra o que está marcado no sistema agora, mais
  o incluído à mão. Recusada: desmarcar no sistema sumiria item que um projeto já preenchia; excluir do
  catálogo perderia o nome; mais leituras por abertura.

## Como fica (decidido)

### Itens e Subitens
- Modal do item: cada subitem é uma linha com a descrição e um botão Excluir (lixeira). Sem o
  "Perguntar ao cliente".
- Subitem ainda não salvo: Excluir só tira da lista. Subitem salvo: pede confirmação e é apagado ao
  salvar o item.
- Excluir o item inteiro: botão no modal do item, com confirmação (apaga o item e os subitens dele).
- O campo `perguntar` deixa de ser gravado; os documentos que já têm o campo ficam válidos.

### Sistemas
- Modal do sistema: nome + lista do catálogo com uma caixa por item e por subitem (subitens sob o item).
  Sem "possui" nem observação.
- Marcar subitem marca o item junto; desmarcar o item desmarca os subitens dele.
- Conversão dos dados de hoje: padrão com "possui" SIM vira marcado; NÃO e VERIFICAR viram desmarcados.
  Na produção hoje há 1 sistema com 4 itens de padrão.

### Projeto, aba Itens
- Sem sistema e sem itens: aviso "Escolha o sistema do cliente para trazer os itens" e o botão de incluir.
- Escolher o sistema (ou trocar): grava na lista do projeto os itens e subitens marcados nele que ainda
  não estão na lista. Nunca remove nem altera o que já está lá.
- Cada linha da lista guarda o nome do item/subitem no momento em que entrou (e, no item, se tem
  "Atualizado"), para continuar aparecendo se for excluído do catálogo.
- Linha cujo item/subitem não existe mais no catálogo: aparece apagada, sem poder mexer, com a marca
  "excluído do cadastro", e não conta nas pendências de finalização.
- Botão **Incluir item**: escolhe um item do catálogo que não está na lista (com os subitens que quiser).
  Na linha de um item da lista, dá para incluir um subitem do catálogo que ainda não está.
- O botão "Aplicar padrão do sistema" de hoje sai (o sistema agora traz a lista, não respostas).
- "Possui" de cada linha nova (decisão do Marcos): **SIM** quando vem de um sistema já migrado; **vazio
  (—)** quando vem do PADRÃO (sistema novo) ou entra por "Incluir item".

### Finalizar o projeto (decisão do Marcos)
- **Só os itens contam; os subitens deixam de contar** (hoje um subitem VERIFICAR, ou SIM sem migrado e
  validado, bloqueia; isso sai).
- Regra do item ativo, igual à de hoje: SIM precisa de migrado e validado, e atualizado quando o item
  tem "Atualizado" no cadastro; VERIFICAR bloqueia; NÃO não conta.
- Novo: item com "Possui" vazio bloqueia ("possui não respondido"); projeto sem nenhum item não finaliza
  ("escolha o sistema do cliente"). Item excluído do cadastro não conta.

### Virar sistema novo
- Botão no projeto. Pede o nome; recusa nome vazio ou já existente.
- Cria o sistema com os itens e subitens da lista do projeto que estão **migrados** e ainda existem no
  catálogo. O que não está migrado fica desmarcado.

## Restrições

- Produção em uso: teste primeiro (kanbanvr-teste), depois efetivação menor pelo roteiro de
  docs/efetivacao.md (cópia de segurança, ensaio, regras, site). Nada na produção é apagado sem OK.
- Mudanças de permissão seguem a skill `regras-de-acesso` (mostrar "como está / como fica" e esperar o
  OK do Marcos) e o limite de 20 acessos por lote.
- Telas com o mesmo visual do Kanban (css/kanban.css), como as demais do Levantamento.
- Leituras: a aba Itens não pode passar a ler o catálogo item por item (usar o catálogo pronto).

## Calls do construtor (não decididos pelo Marcos)

- Formato dos documentos: o item do projeto passa a aceitar `descricao` e `temAtualizado` (cópia do
  catálogo) e `possui` pode faltar enquanto não respondido; o subitem do projeto, `descricao`. O padrão do
  sistema passa a ser só a existência do documento (`padraoItens/{itemId}` vazio,
  `padraoSubitens/{subitemId}` com `itemId`).
- Quem pode "Virar sistema novo": quem cria sistemas hoje (supervisão da MIGRACAO e admin); para os
  demais o botão não aparece.
- Tirar uma linha do projeto: só se ainda não tiver nenhuma marcação (possui vazio e sem migrado,
  validado, observação).
- Projetos de teste com o formato antigo: podem ficar estranhos no kanbanvr-teste; na produção há 0.
- Ligação com o catálogo: a linha do projeto usa o mesmo id do item/subitem do catálogo (como hoje), o
  que torna "gravar a lista" repetível sem duplicar. "Excluído do cadastro" = o id não está no catálogo
  pronto (1 leitura, já carregada). Um item excluído não pode ser incluído de novo (não está no catálogo).
- Subitem excluído do catálogo: só aquela linha fica inativa; o item continua ativo. Item excluído: ele e
  todas as linhas de subitem dele ficam inativos.
- Tirar uma linha de item tira os subitens dela junto; é bloqueado se o item ou qualquer subitem tiver
  marcação. Vale igual para linha vinda do sistema ou incluída à mão. Trocar de sistema pode trazer de
  volta uma linha tirada (aceito).
- Virar sistema novo: o item entra se ele ou qualquer subitem dele estiver migrado; subitem entra se
  estiver migrado.
- Gravar a lista em lotes pequenos (limite de 20 acessos por lote), com ids do catálogo: se parar no
  meio, escolher o sistema de novo completa sem duplicar.
- Conversão do padrão dos sistemas (SIM → marcado; NÃO/VERIFICAR → apagado; campos possui/observação
  removidos): script com --seco/--gravar como os da efetivação, rodado no dia da efetivação junto com
  as regras e antes do site novo.
- Permissões: incluir e tirar linha = quem edita o projeto hoje; excluir item/subitem do catálogo e
  virar sistema novo = supervisão da MIGRACAO e admin (como gravar catálogo e sistemas hoje). Mostradas
  em "como está / como fica" antes de mudar.
