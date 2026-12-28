# Agente do Levantamento

Programa pequeno (Java 8) que executa o SELECT das tarefas do checklist no PostgreSQL
deste computador e grava as planilhas na Pasta do projeto. Desenho:
`docs/superpowers/specs/2026-12-28-agente-local-design.md`.

## Usar

1. Copie `agente-levantamento.jar` e `iniciar-agente.bat` (Windows) ou `iniciar-agente.sh`
   (Linux) para uma pasta do computador.
2. Abra o `iniciar-agente.bat` e deixe a janela aberta enquanto usa o Levantamento.
3. Na aba Checklist do projeto: **Executar SQL** e **Exportar planilha**. Na primeira vez o
   Chrome pode pedir para o site acessar a rede local: permita.

Usa o Java que já está instalado (o mesmo do VRImplantacao). Não instala nada e não muda
o Java, o JAVA_HOME nem o PATH.

## O que ele faz e o que não faz

- Lê o banco do `vrimplantacao.properties` a cada pedido (Windows: `C:\vr\implantacao`;
  Linux: `/vr/implantacao`). Servidor fora deste computador: recusa. Nunca o banco do cliente.
- Lista os bancos do PostgreSQL local para escolher; só aceita banco dessa lista.
- Só um comando, SELECT ou WITH, numa sessão só de leitura, que termina em ROLLBACK.
- Atende só em `http://127.0.0.1:47811` e só ao site do Levantamento.
- A senha do `.properties` não sai do agente.
- Planilha: `<Pasta do projeto>\PLANILHAS\ENVIAR\<nome do relatório>.csv` (UTF-8, `;`).

## Construir

    powershell -ExecutionPolicy Bypass -File agente\construir.ps1

Usa o JDK 8 em `C:\Program Files\Java\jdk1.8.0_111\bin` (outro: `-Jdk "...\bin"`). Na
primeira vez baixa o driver do PostgreSQL (conferido pelo SHA-1 do Maven Central). Roda os
testes (`agente/testes`) e gera `agente/dist/`.
