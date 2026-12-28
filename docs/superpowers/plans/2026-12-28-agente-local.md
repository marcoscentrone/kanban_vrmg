# Agente local — plano

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** executar o SELECT das tarefas do checklist no PostgreSQL local, pelo agente Java 8, e exportar a planilha na Pasta do projeto.

**Architecture:** agente Java 8 (`agente/`, `com.sun.net.httpserver` + pgjdbc) em `127.0.0.1:47811`; o site chama por `fetch` (`levantamento/js/agente.js`) a partir da aba Checklist. Campo novo `pastaProjeto` no projeto.

**Spec:** docs/superpowers/specs/2026-12-28-agente-local-design.md (desenho e regra aprovados pelo Marcos em 28/12/2026).

## Global Constraints

- Java 8 da máquina pelo caminho completo (`C:\Program Files\Java\jdk1.8.0_111\bin`); nunca instalar Java nem mexer em JAVA_HOME/PATH.
- Servidor do banco só local (`localhost`, `127.0.0.1`, `::1`); `.properties` lido a cada pedido; senha nunca sai do agente.
- SQL: um comando só, SELECT ou WITH; sessão só leitura; 2 min (exportar 10 min); ROLLBACK.
- Banco escolhido tem de estar na lista de `pg_database` do servidor local.
- Origem aceita: `https://kanbanvr.web.app`, `https://kanbanvr-teste.web.app`, `http://localhost:*`, `http://127.0.0.1:*`.
- `pastaProjeto`: texto até 500; quem edita o projeto.

## Review Focus

1. SQL com `;` dentro de texto/comentário, `WITH ... DELETE`, `SELECT ... INTO`: não pode alterar nada (a sessão só leitura é a trava final).
2. Nome de banco com aspas/espaços vindo do navegador: só aceita o que está na lista.
3. `nome` da planilha com `..\` ou `/`: nunca sai de `PLANILHAS/ENVIAR`.
4. Agente desligado, ou Chrome negando acesso à rede local: aviso claro, nada trava.
5. `.properties` apontando para outro IP: recusa sem conectar.

### Task 1: campo Pasta do projeto (regra + tela)
- Regra: `pastaProjeto` em `camposPermitidosProjeto` e `textoAte(d, 'pastaProjeto', 500)`; testes PERMITE/NEGA; matriz e assinatura.
- Tela: Editar projeto (`ePasta`), Dados do levantamento.

### Task 2: agente Java
- `agente/src/agente/*.java`: `Config` (lê o .properties, recusa IP não local), `GuardaSql` (um comando, SELECT/WITH), `Json` (mínimo), `Planilha` (nome limpo, nome livre, CSV com BOM), `Servidor` (rotas, CORS, origem).
- `agente/testes/agente/Testes.java`: testes sem framework.
- `agente/construir.ps1`: baixa o driver se faltar, compila, testa, monta o `.jar`; `iniciar-agente.bat`/`.sh`.
- Fumaça: subir o agente, `/status`, `/bancos`, `/executar SELECT 1` no banco local.

### Task 3: site
- `levantamento/js/agente.js` (puro + fetch): `URL_AGENTE`, `nomeDaPlanilha(linha)`, `chaveDoBanco(projetoId)`, `status()`, `bancos()`, `executar()`, `exportar()`.
- Aba Checklist: Executar SQL e Exportar planilha (quem edita, projeto aberto), janela com Banco e resultado.
- CSP `connect-src` + `http://127.0.0.1:47811` nas páginas do Levantamento.

## Verificação final
- `npm run -s test:unid`, `npm run -s test:regras`, `npm run -s publicar:teste -- --seco`, testes do agente, fumaça.
