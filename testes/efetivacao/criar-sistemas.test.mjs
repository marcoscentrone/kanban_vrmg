import { test } from "node:test";
import assert from "node:assert/strict";
import { NOMES_SISTEMAS, chaveDoNome, planoDeSistemas, raizDe, loteDeCriacao } from "../../efetivacao/criar-sistemas.mjs";

const R = "levantamento/dados/sistemas";

test("chaveDoNome: ignora acento e caixa", () => {
  assert.equal(chaveDoNome(" Fácil "), chaveDoNome("FACIL"));
  assert.notEqual(chaveDoNome("Avance"), chaveDoNome("Avanço"));
});

test("planoDeSistemas: cria os que faltam e marca todo o catalogo", () => {
  let n = 0;
  const r = planoDeSistemas({
    nomes: ["Linear", "Ganso"],
    existentes: [{ id: "L1", nome: "LINEAR" }],
    catalogo: [{ id: "i1", subitens: [{ id: "s1" }, { id: "s2" }] }, { id: "i2", subitens: [] }],
    marcas: { L1: { itens: new Set(["i1"]), subitens: new Set() } },
    novoId: () => `n${++n}`
  });
  assert.deepEqual(r.criar, [{ id: "n1", nome: "Ganso" }]);
  const caminhos = r.marcar.map((m) => m.caminho).sort();
  assert.deepEqual(caminhos, [
    `${R}/L1/padraoItens/i2`, `${R}/L1/padraoSubitens/s1`, `${R}/L1/padraoSubitens/s2`,
    `${R}/n1/padraoItens/i1`, `${R}/n1/padraoItens/i2`, `${R}/n1/padraoSubitens/s1`, `${R}/n1/padraoSubitens/s2`
  ]);
  assert.deepEqual(r.marcar.find((m) => m.caminho === `${R}/L1/padraoSubitens/s1`).dados, { itemId: "i1" });
  assert.deepEqual(r.marcar.find((m) => m.caminho === `${R}/L1/padraoItens/i2`).dados, {});
});

test("planoDeSistemas: rodar de novo nao faz nada", () => {
  const r = planoDeSistemas({
    nomes: ["Linear"],
    existentes: [{ id: "L1", nome: "Linear" }],
    catalogo: [{ id: "i1", subitens: [{ id: "s1" }] }],
    marcas: { L1: { itens: new Set(["i1"]), subitens: new Set(["s1"]) } },
    novoId: () => "x"
  });
  assert.deepEqual(r, { criar: [], marcar: [] });
});

test("planoDeSistemas: nunca usa o sistema Padrao nem cria nome repetido na lista", () => {
  const r = planoDeSistemas({
    nomes: ["Padrão", "Ganso", "GANSO"],
    existentes: [{ id: "padrao", nome: "Padrão" }],
    catalogo: [{ id: "i1", subitens: [] }],
    marcas: {},
    novoId: () => "g1"
  });
  assert.deepEqual(r.criar, [{ id: "g1", nome: "Ganso" }]);
  assert.ok(r.marcar.every((m) => !m.caminho.includes("/padrao/")));
});

test("NOMES_SISTEMAS tem os 23 da spec", () => {
  assert.equal(NOMES_SISTEMAS.length, 23);
  assert.ok(NOMES_SISTEMAS.includes("RCA PDV Itaocara"));
  assert.ok(NOMES_SISTEMAS.includes("Avanço"));
  assert.equal(new Set(NOMES_SISTEMAS.map(chaveDoNome)).size, 23);
});

test("raizDe: site de teste usa o prefixo teste_", () => {
  assert.equal(raizDe(false), "levantamento/dados");
  assert.equal(raizDe(true), "teste_levantamento/dados");
});

test("loteDeCriacao: sistema novo so se nao existir; marca grava", () => {
  const w = loteDeCriacao({ criar: [{ id: "n1", nome: "Ganso" }], marcar: [{ caminho: `${R}/n1/padraoItens/i1`, dados: {} }] }, "projects/p/databases/(default)/documents");
  assert.deepEqual(w[0].currentDocument, { exists: false });
  assert.equal(w[0].update.name, `projects/p/databases/(default)/documents/${R}/n1`);
  assert.deepEqual(w[0].update.fields, { nome: { stringValue: "Ganso" }, padrao: { booleanValue: false } });
  assert.equal(w[1].update.name, `projects/p/databases/(default)/documents/${R}/n1/padraoItens/i1`);
  assert.equal(w[1].currentDocument, undefined);
});

import { destinoDe } from "../../efetivacao/criar-sistemas.mjs";
test("destinoDe: gravar exige dizer onde (--teste ou --producao), nunca os dois", () => {
  assert.deepEqual(destinoDe([]), { gravar: false, teste: true });
  assert.deepEqual(destinoDe(["--producao"]), { gravar: false, teste: false });
  assert.deepEqual(destinoDe(["--teste", "--gravar"]), { gravar: true, teste: true });
  assert.deepEqual(destinoDe(["--producao", "--gravar"]), { gravar: true, teste: false });
  assert.match(destinoDe(["--gravar"]).erro, /--teste ou --producao/);
  assert.match(destinoDe(["--teste", "--producao"]).erro, /um só/);
});
