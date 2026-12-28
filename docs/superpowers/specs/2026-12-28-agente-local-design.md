# Agente local: executar o SQL do checklist

Combinado com o Marcos em 28/12/2026. Branch `checklist`.

## Por que

As tarefas do checklist já trazem o SQL do Ruan (ex.: `SELECT COUNT(*) FROM produto`).
No sistema dele, um clique rodava o SQL e mostrava o resultado ou gerava a planilha. O
nosso site roda no navegador (Firebase) e não alcança o PostgreSQL. O agente é um
programa pequeno no computador de quem faz a migração, que roda o SELECT no banco local
e devolve o resultado para o site.

## Decisões do Marcos

- Formato: **Java 8**, um `.jar` só (as máquinas da migração já têm Java por causa do
  VRImplantacao). Não instala nada, não muda Java, JAVA_HOME ou PATH.
- Windows lê `C:\vr\implantacao\vrimplantacao.properties`; Linux, `/vr/implantacao/vrimplantacao.properties`.
- "Exportar planilha" grava em `<Pasta do projeto>\PLANILHAS\ENVIAR`. O projeto ganha o
  campo **Pasta do projeto**.
- Executa e exporta: quem pode editar o projeto.
- O SQL do cadastro continua editável por quem é da MIGRACAO (sem mudança).
- Escolher o banco: a janela de executar e exportar mostra os bancos do PostgreSQL
  local, já com o do `.properties` marcado; dá para trocar.

## Como (decisões)

### O agente (`agente/`)

- `agente-levantamento.jar` (Java 8, com o driver do PostgreSQL dentro), aberto por
  `iniciar-agente.bat` (Windows) ou `iniciar-agente.sh` (Linux): `java -jar agente-levantamento.jar`.
- Atende só em `http://127.0.0.1:47811` (nunca na rede).
- Só responde ao nosso site: `Origin` igual a `https://kanbanvr.web.app` ou
  `https://kanbanvr-teste.web.app` (e `http://localhost`/`127.0.0.1` para os testes). Outro
  `Origin`: recusa.
- A cada pedido lê o `.properties` de novo (`database.ip`, `porta`, `nome`, `usuario`,
  `senha`). Endereço diferente de `localhost`/`127.0.0.1`/`::1`: recusa — **nunca o banco do cliente**.
- A senha nunca sai do agente (nem na resposta, nem em log).
- SQL: só um comando, começando por `SELECT` ou `WITH` (ignorando comentários e espaços);
  `;` no meio, recusa. A conexão abre só leitura (`setReadOnly(true)` +
  `default_transaction_read_only=on`), tempo máximo 2 min (exportar: 10 min) e termina
  em ROLLBACK.
- Pedidos:
  - `GET /status` → `{ versao, banco, host, porta }` (`banco` = `database.nome` do `.properties`).
  - `GET /bancos` → `{ padrao, bancos: [nomes] }`: os bancos do servidor local
    (`SELECT datname FROM pg_database WHERE NOT datistemplate AND datallowconn`), ligando
    com o usuário e a senha do `.properties`.
  - `POST /executar { banco, sql }` → `{ banco, colunas, linhas (até 1000), limitado, tempoMs }`.
  - `POST /exportar { banco, sql, pasta, nome, seExistir }` → grava `pasta/PLANILHAS/ENVIAR/nome.csv`
    (UTF-8 com BOM, `;`, todas as linhas); `pasta` precisa existir; cria `PLANILHAS/ENVIAR`;
    nome limpo como arquivo do Windows; já existe e sem `seExistir`: responde "existe";
    `substituir` troca, `manter` grava "nome (2).csv".
- Compilado com o JDK 8 da máquina pelo caminho completo; driver `postgresql-42.x.jar` baixado
  uma vez. Testes do agente em Java puro (sem framework), rodados pelo mesmo JDK.

### O site

- Aba Checklist: tarefa com SQL ganha **Executar SQL** e **Exportar planilha** (com
  "Copiar SQL" e "Copiar mensagem"), para quem pode editar o projeto (projeto aberto).
- Executar e exportar: a janela tem a caixa **Banco** (lista do agente, já no banco do
  `.properties`) e o resultado (até 1000 linhas). O agente recusa banco fora da lista.
- O banco escolhido fica guardado no navegador, por projeto, neste computador
  (`localStorage`): os nomes mudam de uma máquina para outra. Nada vai para o Firebase.
- Exportar: usa a Pasta do projeto; sem pasta, avisa para preencher em Editar.
- Agente desligado: aviso "Abra o agente (iniciar-agente.bat)".
- Nome da planilha = nome do relatório, ou a descrição da tarefa.
- As páginas do projeto liberam `http://127.0.0.1:47811` no `connect-src` do CSP.
- Editar projeto ganha **Pasta do projeto** (texto até 500).

## Regra de acesso (precisa do OK do Marcos)

| | Como está | Como fica |
|---|---|---|
| **Pasta do projeto** (campo novo do projeto) | Não existe | Ver e editar: os mesmos do projeto (responsável e supervisão). |

O agente não muda regra do Firestore: ele não lê nem grava no Firebase.

## Fora do escopo

- Rodar UPDATE/DELETE pelo agente (continuam só "Copiar SQL").
- Agente como serviço do Windows ou instalador.
- Guardar o resultado do SQL no Firebase.
