import { test } from "node:test";
import assert from "node:assert/strict";
import { planoDoCatalogo, ehDoCatalogo } from "../../efetivacao/copiar-catalogo.mjs";

const T = "teste_levantamento/dados", P = "levantamento/dados";

test("ehDoCatalogo: so itens, subitens e o catalogo pronto", () => {
  assert.equal(ehDoCatalogo(`${P}/catalogoItens/i1`), true);
  assert.equal(ehDoCatalogo(`${P}/catalogoItens/i1/catalogoSubitens/s1`), true);
  assert.equal(ehDoCatalogo(`${P}/catalogoPronto/atual`), true);
  assert.equal(ehDoCatalogo(`${P}/sistemas/x`), false);
  assert.equal(ehDoCatalogo(`${P}/projetos/p1/itens/i1`), false);
});

test("planoDoCatalogo: producao fica igual ao teste", () => {
  const teste = [
    { caminho: `${T}/teste_catalogoItens/i1`, dados: { descricao: "Produto", ordem: 0 } },
    { caminho: `${T}/teste_catalogoItens/i1/teste_catalogoSubitens/s1`, dados: { descricao: "EAN", ordem: 1 } },
    { caminho: `${T}/teste_catalogoItens/i2`, dados: { descricao: "Cliente" } },
    { caminho: `${T}/teste_catalogoPronto/atual`, dados: { itens: [] } }
  ];
  const prod = [
    { caminho: `${P}/catalogoItens/i1`, dados: { descricao: "Produto" } },
    { caminho: `${P}/catalogoItens/i1/catalogoSubitens/s1`, dados: { ordem: 1, descricao: "EAN" } },
    { caminho: `${P}/catalogoItens/i1/catalogoSubitens/velho`, dados: { descricao: "DUPLICADO" } }
  ];
  const r = planoDoCatalogo(teste, prod);
  assert.deepEqual(r.gravar.map((g) => g.caminho).sort(), [
    `${P}/catalogoItens/i1`, `${P}/catalogoItens/i2`, `${P}/catalogoPronto/atual`
  ]);
  assert.deepEqual(r.gravar.find((g) => g.caminho === `${P}/catalogoItens/i1`).dados, { descricao: "Produto", ordem: 0 });
  assert.deepEqual(r.apagar, [`${P}/catalogoItens/i1/catalogoSubitens/velho`]);
});

test("planoDoCatalogo: rodar de novo nao faz nada", () => {
  const teste = [{ caminho: `${T}/teste_catalogoItens/i1`, dados: { a: 1, b: 2 } }];
  const prod = [{ caminho: `${P}/catalogoItens/i1`, dados: { b: 2, a: 1 } }];
  assert.deepEqual(planoDoCatalogo(teste, prod), { gravar: [], apagar: [] });
});

test("planoDoCatalogo: recusa caminho fora do catalogo", () => {
  assert.throws(() => planoDoCatalogo([{ caminho: `${T}/teste_sistemas/s1`, dados: {} }], []), /fora do cadastro/);
});
