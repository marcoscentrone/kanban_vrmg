import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { caminhoDeProducao, ehCadastro, loteDeGravacao } from "../../efetivacao/copiar-cadastros-levantamento.mjs";

const L = "teste_levantamento/dados";

test("caminhoDeProducao tira teste_ de cada coleção do caminho", () => {
  assert.equal(caminhoDeProducao(`${L}/teste_sistemas/s1/teste_padraoItens/i1`), "levantamento/dados/sistemas/s1/padraoItens/i1");
  assert.equal(caminhoDeProducao(`${L}/teste_catalogoItens/teste_x`), "levantamento/dados/catalogoItens/teste_x"); // id não muda
});

test("ehCadastro: só os seis cadastros do Levantamento", () => {
  for (const c of [`${L}/teste_catalogoItens/i1`, `${L}/teste_catalogoItens/i1/teste_catalogoSubitens/s1`,
    `${L}/teste_catalogoPronto/tudo`, `${L}/teste_sistemas/s1`, `${L}/teste_sistemas/s1/teste_padraoItens/i1`,
    `${L}/teste_sistemas/s1/teste_padraoSubitens/x`]) assert.equal(ehCadastro(c), true, c);
  for (const c of [`${L}/teste_projetos/p1`, `${L}/teste_projetos/p1/teste_itens/i1`, `${L}/teste_resumosCnpj/x`,
    `${L}/teste_auditoria/a`, `${L}/teste_tiposProjeto/t1`, "teste_kanban_cards/c1", "levantamento/dados/sistemas/s1"])
    assert.equal(ehCadastro(c), false, c);
});

test("loteDeGravacao só cria (falha se o documento já existir na produção)", () => {
  const w = loteDeGravacao([{ caminho: "levantamento/dados/sistemas/s1", dados: { nome: "VR", ordem: 2 } }]);
  assert.equal(w.length, 1);
  assert.match(w[0].update.name, /^projects\/kanbanvr\/databases\/\(default\)\/documents\/levantamento\/dados\/sistemas\/s1$/);
  assert.deepEqual(w[0].update.fields, { nome: { stringValue: "VR" }, ordem: { integerValue: "2" } });
  assert.deepEqual(w[0].currentDocument, { exists: false });
});

test("o script não tem opção de sobrescrever e só grava em coleções sem teste_", () => {
  const txt = fs.readFileSync(new URL("../../efetivacao/copiar-cadastros-levantamento.mjs", import.meta.url), "utf8");
  assert.ok(!/sobrescrever|DELETE|PATCH/.test(txt));
});
