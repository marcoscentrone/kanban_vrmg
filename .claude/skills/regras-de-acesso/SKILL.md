---
name: regras-de-acesso
description: Use when anything touches who can see, create, edit or delete data in the Kanban or the Levantamento - editing regras/*.rules, adding a collection or field, changing permission checks in the screens (podeAlterar, podePegar, veTodosProjetos), answering "quem pode...", or when a request would give or take away access from admin, supervisor or common users.
---

# Regras de acesso

Quem decide permissão é o Marcos. **Nenhuma regra muda sem ele ver antes como está e como fica, e responder que sim.** Um "ok" para a funcionalidade não vale como "ok" para a mudança de regra que ela exige.

A tabela de quem pode o quê está em [matriz.md](matriz.md). A fonte da verdade é `regras/desenvolvimento.rules`; se a tabela e a regra discordarem, avise o Marcos em vez de escolher uma.

## Passo a passo

1. Leia `matriz.md` e o bloco `match` da coleção em `regras/desenvolvimento.rules`.
2. O pedido muda quem vê, cria, edita ou exclui? Coleção nova também conta: sem regra, tudo é negado.
   - Não: responda ou siga normalmente.
   - Sim: continue.
3. Mostre ao Marcos, em português simples, sem código:

   | | Como está | Como fica |
   |---|---|---|
   | **(informação e ação)** | … | … |

   - **Quem ganha acesso:** …
   - **Quem perde acesso:** …
   - **Por que é preciso:** …

4. **Pare e espere a resposta.** Pode deixar pronto o que não depende da regra.
5. Com o OK, altere no mesmo commit:
   - `regras/desenvolvimento.rules`;
   - a tela, que esconde o que a regra nega (a trava de verdade é a regra);
   - testes em `testes/regras/`: um PERMITE para quem pode e um NEGA para quem não pode;
   - `matriz.md`: a linha da tabela e a assinatura.
   Coleção nova entra também em `COLECOES`, no `ambiente-teste/gerar.mjs`.
6. Rode `npm run publicar:teste -- --seco`.

## Limites

- `regras/producao.rules` é a cópia do que está no ar. Só muda na efetivação, com aprovação do Marcos, na ordem de `docs/efetivacao.md` (regras, índices prontos, site).
- Efetivação de 22/12/2026 (aprovada pelo Marcos): `producao.rules` passou a ser igual a `desenvolvimento.rules` no repositório. Até `efetivacao/efetivar.mjs` publicar, ela está à frente do que está no ar, e o `publicar:teste` para de propósito. Depois de publicada, as próximas mudanças voltam a ir só para `desenvolvimento.rules`.
- Publicar é com o Marcos.
- Um lote do Firestore permite 20 acessos a documentos (`get`, `exists`, `getAfter`) e cada regra, 1000 expressões. Cada `get` na regra é uma leitura cobrada.
- A assinatura em `matriz.md` só muda depois de conferir a tabela. Trocar o código para o teste passar, sem conferir, anula a proteção.

## Exemplo

Pedido: "deixa o supervisor excluir departamento".

| | Como está | Como fica |
|---|---|---|
| **Excluir departamento** | Só admin (a MIGRACAO, ninguém) | Admin e o supervisor daquele departamento (a MIGRACAO, ninguém) |

- **Quem ganha acesso:** supervisores, nos departamentos deles.
- **Quem perde acesso:** ninguém.
- **Por que é preciso:** hoje o Firestore nega a exclusão, mesmo que o botão apareça.

Posso alterar essa regra?
