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
