import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { converterPadrao, loteDeConversao } from "../../efetivacao/converter-sistemas.mjs";

const S = "levantamento/dados/sistemas/s1";

test("padrao de item: SIM vira marcado; NAO e VERIFICAR saem", () => {
  const r = converterPadrao([
    { caminho: `${S}/padraoItens/i1`, dados: { possui: 1, observacao: "x" } },
    { caminho: `${S}/padraoItens/i2`, dados: { possui: 2, observacao: "" } },
    { caminho: `${S}/padraoItens/i3`, dados: { possui: 3 } }
  ]);
  assert.deepEqual(r.gravar, [{ caminho: `${S}/padraoItens/i1`, dados: {} }]);
  assert.deepEqual(r.apagar, [`${S}/padraoItens/i2`, `${S}/padraoItens/i3`]);
});

test("padrao de subitem: SIM fica so com o itemId; o resto sai", () => {
  const r = converterPadrao([
    { caminho: `${S}/padraoItens/i1`, dados: {} },
    { caminho: `${S}/padraoSubitens/a`, dados: { itemId: "i1", possui: 1, observacao: "" } },
    { caminho: `${S}/padraoSubitens/b`, dados: { itemId: "i1", possui: 3, observacao: "" } }
  ]);
  assert.deepEqual(r.gravar, [{ caminho: `${S}/padraoSubitens/a`, dados: { itemId: "i1" } }]);
  assert.deepEqual(r.apagar, [`${S}/padraoSubitens/b`]);
});

test("o que ja esta no formato novo nao muda (rodar de novo nao faz nada)", () => {
  const r = converterPadrao([
    { caminho: `${S}/padraoItens/i1`, dados: {} },
    { caminho: `${S}/padraoSubitens/a`, dados: { itemId: "i1" } }
  ]);
  assert.deepEqual(r, { gravar: [], apagar: [] });
});

test("documento fora do padrao dos sistemas nao entra", () => {
  assert.throws(() => converterPadrao([{ caminho: "levantamento/dados/projetos/p1/itens/i1", dados: { possui: 2 } }]));
});

test("lote so mexe no que existe (currentDocument.exists = true)", () => {
  const w = loteDeConversao({ gravar: [{ caminho: `${S}/padraoItens/i1`, dados: {} }], apagar: [`${S}/padraoItens/i2`] });
  assert.equal(w.length, 2);
  assert.match(w[0].update.name, /^projects\/kanbanvr\/databases\/\(default\)\/documents\/levantamento\/dados\/sistemas\/s1\/padraoItens\/i1$/);
  assert.deepEqual(w[0].update.fields, {});
  assert.deepEqual(w[0].currentDocument, { exists: true });
  assert.match(w[1].delete, /\/padraoItens\/i2$/);
  assert.deepEqual(w[1].currentDocument, { exists: true });
});

test("o script so grava com --gravar e so dentro de levantamento/dados/sistemas", () => {
  const fonte = fs.readFileSync(new URL("../../efetivacao/converter-sistemas.mjs", import.meta.url), "utf8");
  assert.match(fonte, /process\.argv\.includes\("--gravar"\)/);
  assert.doesNotMatch(fonte, /teste_/);
  assert.doesNotMatch(fonte, /exists:\s*false/);
});

test("subitem SIM de item que nao fica marcado tambem sai (o item nao volta como SIM)", () => {
  const r = converterPadrao([
    { caminho: `${S}/padraoItens/i1`, dados: { possui: 2, observacao: "" } },
    { caminho: `${S}/padraoSubitens/a`, dados: { itemId: "i1", possui: 1, observacao: "" } },
    { caminho: `${S}/padraoSubitens/b`, dados: { itemId: "i9", possui: 1, observacao: "" } },
    { caminho: `${S}/padraoItens/i2`, dados: {} },
    { caminho: `${S}/padraoSubitens/c`, dados: { itemId: "i2", possui: 1, observacao: "" } },
    { caminho: "levantamento/dados/sistemas/s2/padraoSubitens/d", dados: { itemId: "i2", possui: 1 } }
  ]);
  assert.deepEqual(r.gravar, [{ caminho: `${S}/padraoSubitens/c`, dados: { itemId: "i2" } }]);
  assert.deepEqual(r.apagar.sort(), [`${S}/padraoItens/i1`, `${S}/padraoSubitens/a`, `${S}/padraoSubitens/b`,
    "levantamento/dados/sistemas/s2/padraoSubitens/d"].sort());
});
