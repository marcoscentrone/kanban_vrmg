# Observação por sistema e sistemas do Ruan

Combinado com o Marcos em 23/12/2026. Branch `itens-por-sistema`.

## Por que

O programa do Ruan guarda, para cada sistema, uma observação de cada item e
subitem. Ela serve para orientar quem faz o levantamento: ao escolher o sistema
do cliente, a observação já vem na linha do projeto. Os sistemas que o Ruan
cadastrou também passam para o nosso programa.

## O que muda

### 1. Observação por sistema

- Todo item e subitem do cadastro pode ter uma observação **em cada sistema**,
  esteja marcado ou não naquele sistema.
- A marca continua como é hoje: só "tem / não tem" (sem Possui no sistema).
- O sistema **Padrão** não tem observação por sistema (é o cadastro inteiro e
  não se edita).
- Tela **Sistemas**: no Editar, cada item e cada subitem ganha um campo de
  observação ao lado da caixa de marcar. "Ver itens" mostra a observação sem
  deixar editar.
- **Projeto**: quando a linha entra no projeto vinda de um sistema, a
  observação do sistema vai para o campo Observação da linha. Vale para:
  - salvar o projeto escolhendo o sistema ("Padrão do sistema" e "Tudo");
  - "Trazer os itens do sistema";
  - "Incluir item" e "+ subitem".
  Linha que já está no projeto não muda. Depois de entrar, a pessoa edita a
  observação no projeto normalmente.
- "Virar sistema novo" continua copiando só as marcas (a observação do projeto
  é do cliente, não do sistema).

### 2. Sistemas do Ruan

O banco do Ruan (restaurado no banco local `neon`, 23/12/2026) tem 283 sistemas,
mas nenhum configurado: todas as respostas estão VERIFICAR e nenhuma observação
foi preenchida. Por isso só os nomes interessam, e o Marcos escolheu 23:

Alterdata WShop, Avance, Avanço, Contec, Diamante, Fácil, Ganso, Getway,
VRMaster, Intersolid, JMaster, Linear, MAC Sistemas, Mobne, Profit,
RCA PDV Itaocara, SIG, Sambanet, Senior, Sia Criare, Softcom, Telluria, Uniplus.

- Nomes exatamente como acima.
- Cada um entra com **todos os itens e subitens do nosso cadastro marcados**
  (o cadastro do Ruan não é trazido).
- **Linear** já existe: fica o mesmo sistema, passando a ter tudo marcado.
- **Siad** fica como está.
- Nome já existente: aproveita o sistema e só acrescenta as marcas que faltam
  (rodar de novo não duplica nada).

## Como (decisões)

- **Caminho A** (escolhido): um registro por marca, como hoje. Com 23 sistemas,
  a importação são cerca de 23 × 143 ≈ 3.300 gravações por ambiente (cabe no
  limite gratuito de 20 mil/dia).
- Observação guardada em dois grupos novos dentro do sistema:
  `obsItens/{itemId}` = `{ observacao }` e
  `obsSubitens/{subitemId}` = `{ itemId, observacao }`.
  Só existe registro quando há texto; apagar o texto apaga o registro.
  Até 5000 caracteres (o mesmo limite da Observação do projeto).
- Leituras:
  - abrir um sistema: +2 leituras mínimas (as observações dele);
  - escolher o sistema no projeto: +2 leituras mínimas;
  - "Incluir item": +2 leituras (a do item e as dos subitens dele), guardadas
    para a próxima vez, como as marcas.
- Importação por script, com o token do Firebase CLI (como `efetivar.mjs`):
  primeiro com `--seco` (só mostra o que faria), depois no site de teste e, na
  efetivação, na produção, sempre com o OK do Marcos.

## Regra de acesso (precisa do OK do Marcos à parte)

| | Como está | Como fica |
|---|---|---|
| **Observação do item/subitem no sistema** | Não existe | Ver: quem entra no Levantamento. Criar, editar e apagar: quem é da MIGRACAO e admin, menos no sistema Padrão (ninguém). |

## Fora do escopo

- Possui no sistema (SIM/NÃO/VERIFICAR do Ruan).
- Cadastro de itens e subitens do Ruan.
- Os outros 260 sistemas do Ruan.
