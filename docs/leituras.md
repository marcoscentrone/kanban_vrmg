# Leituras por abertura de tela

Medidas com `node testes/leituras/medir.mjs`: Firebase falso e dados fictícios. São estimativas, não o volume do site no ar.

Dados usados: departamentos 4, pessoas 25, cardsQuadro 300, finalizados 1000, cancelados 300, auditoria 800, catalogoItens 60, catalogoSubitens 30, sistemas 10, projetosAbertos 20, projetosEncerrados 80.

## antes

| Tela | Leituras | Maiores | Avisos |
|---|---:|---|---|
| Quadro (supervisor) | 121 | kanban_cards 90, kanban_acessos 26, kanban_departamentos 4 |  |
| Quadro (comum) | 28 | kanban_cards 22, kanban_departamentos 4, kanban_acessos 1 |  |
| Configuração (admin) | 345 | kanban_cards 315, kanban_acessos 26, kanban_departamentos 4 |  |
| Configuração (supervisor) | 30 | kanban_acessos 26, kanban_departamentos 4 |  |
| Relatório (supervisor) | 500 | cards_finalizados 290, cards_cancelados 115, kanban_cards 90 |  |
| Auditoria (admin) | 505 | kanban_auditoria 500, kanban_departamentos 4, kanban_acessos 1 |  |
| Projetos, início (comum) | 75 | projetos 47, kanban_cards 22, kanban_departamentos 4 |  |
| Configurações › Projetos (supervisor) | 302 | projetos 100, resumosCnpj 100, kanban_cards 90 |  |
| Projeto, aberto (supervisor) | 235 | catalogoItens 60, catalogoSubitens 60, itens 60 |  |
| Projeto, aba Itens (supervisor) | 235 | catalogoItens 60, catalogoSubitens 60, itens 60 |  |
| Sistemas (supervisor) | 1031 | padraoItens 600, padraoSubitens 300, catalogoItens 60 |  |
| Itens e Subitens (supervisor) | 121 | catalogoItens 60, catalogoSubitens 60, kanban_acessos 1 |  |

## depois

| Tela | Leituras | Maiores | Avisos |
|---|---:|---|---|
| Quadro (supervisor) | 121 | kanban_cards 90, kanban_acessos 26, kanban_departamentos 4 |  |
| Quadro (comum) | 28 | kanban_cards 22, kanban_departamentos 4, kanban_acessos 1 |  |
| Configuração (admin) | 35 | kanban_acessos 26, kanban_cards 5, kanban_departamentos 4 |  |
| Configuração (supervisor) | 30 | kanban_acessos 26, kanban_departamentos 4 |  |
| Relatório (supervisor) | 164 | kanban_cards 90, cards_finalizados 46, cards_cancelados 23 |  |
| Auditoria (admin) | 105 | kanban_auditoria 100, kanban_departamentos 4, kanban_acessos 1 |  |
| Auditoria, Carregar mais (admin) | 205 | kanban_auditoria 200, kanban_departamentos 4, kanban_acessos 1 |  |
| Relatório, mais antigas (supervisor) | 230 | cards_finalizados 90, kanban_cards 90, cards_cancelados 45 |  |
| Projetos, início (comum) | 32 | kanban_cards 22, projetos 7, kanban_acessos 1 |  |
| Configurações › Projetos (supervisor, 1ª vez no dia) | 319 | projetos 120, resumosCnpj 100, kanban_cards 90 |  |
| Configurações › Projetos (supervisor, outras vezes) | 119 | kanban_cards 90, projetos 20, kanban_acessos 8 |  |
| Projeto, aberto (supervisor) | 23 | sistemas 10, kanban_acessos 8, kanban_departamentos 1 |  |
| Projeto, aba Itens (supervisor) | 113 | itens 60, subitens 30, sistemas 10 |  |
| Sistemas (supervisor) | 22 | sistemas 10, padraoItens 10, kanban_acessos 1 |  |
| Itens e Subitens (supervisor) | 2 | kanban_acessos 1, catalogoPronto 1 |  |

## Código e abertura das páginas

- Linhas de código das páginas (js, css e html, sem testes): 10.319 antes, 10.547 depois (+228). Saíram as cópias repetidas e o código sem uso; entraram o catálogo num documento, as contagens no servidor, o "Carregar mais" e as listas de pré-carga.
- Abertura: cada página pede todos os seus módulos de uma vez (`<link rel="modulepreload">`), em vez de descobrir um nível de import por vez.
- Desenho do Quadro com 316 tarefas num departamento: 21 a 59 ms (mediana 28 ms), abaixo do limite de 50 ms; não foi otimizado.
