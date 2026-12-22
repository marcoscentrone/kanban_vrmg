// Catalogo de itens num documento so (levantamento/js/catalogo.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { catalogoComoMapa, ordenarCatalogo, opsCatalogoPronto, comItem, semItem, CAMINHO_CATALOGO_PRONTO } from "../../levantamento/js/catalogo.js";
import { AGORA } from "../../levantamento/js/operacoes.js";

const lista = [
  { id: "b", descricao: "Produtos", tipoItem: 1, temAtualizado: true, observacao: "", subitens: [
    { id: "s2", descricao: "Peso" }, { id: "s1", descricao: "Codigo" }] },
  { id: "a", descricao: "Clientes", tipoItem: 2, temAtualizado: false, observacao: "x", subitens: [] }
];

test("ordena itens e subitens pela descricao, sem mudar a lista recebida", () => {
  const ord = ordenarCatalogo(lista);
  assert.deepEqual(ord.map((i) => i.id), ["a", "b"]);
  assert.deepEqual(ord[1].subitens.map((s) => s.id), ["s1", "s2"]);
  assert.equal(lista[0].id, "b");
});

test("mapa da tela do projeto: mesmo formato e ordem da leitura antiga", () => {
  const mapa = catalogoComoMapa(ordenarCatalogo(lista));
  assert.deepEqual(Object.keys(mapa), ["a", "b"]);
  assert.deepEqual(mapa.b, { descricao: "Produtos", temAtualizado: true, subitens: { s1: { descricao: "Codigo" }, s2: { descricao: "Peso" } } });
  assert.deepEqual(mapa.a, { descricao: "Clientes", temAtualizado: false, subitens: {} });
});

test("documento pronto: lista ordenada e data do servidor", () => {
  const [op] = opsCatalogoPronto(lista);
  assert.equal(op.tipo, "set");
  assert.equal(op.caminho, CAMINHO_CATALOGO_PRONTO);
  assert.equal(op.caminho, "levantamento/dados/catalogoPronto/atual");
  assert.deepEqual(Object.keys(op.dados).sort(), ["atualizadoEm", "itens"]);
  assert.equal(op.dados.atualizadoEm, AGORA);
  assert.deepEqual(op.dados.itens.map((i) => i.id), ["a", "b"]);
  assert.deepEqual(op.dados.itens[1].subitens[0], { id: "s1", descricao: "Codigo" });
});

test("item salvo entra no catalogo: substitui pelo id ou acrescenta", () => {
  const novo = { id: "a", descricao: "Clientes 2", tipoItem: 1, temAtualizado: true, observacao: "", subitens: [] };
  assert.deepEqual(comItem(lista, novo).map((i) => i.descricao), ["Produtos", "Clientes 2"]);
  assert.deepEqual(comItem(lista, { ...novo, id: "c" }).map((i) => i.id), ["b", "a", "c"]);
  assert.equal(lista[1].descricao, "Clientes");
});

test("item excluido sai do catalogo pronto, sem mudar a lista recebida", () => {
  assert.deepEqual(semItem(lista, "b").map((i) => i.id), ["a"]);
  assert.deepEqual(semItem(lista, "zz").map((i) => i.id), ["b", "a"]);
  assert.equal(lista.length, 2);
});

// Revisao final I3: sem o documento pronto, ou sem permissao para le-lo (regra
// R1 ainda nao publicada), a tela le item por item.
import { lerComReserva } from "../../levantamento/js/catalogo.js";

test("lerComReserva usa o pronto quando existe", async () => {
  assert.deepEqual(await lerComReserva(async () => ["a"], async () => ["b"]), ["a"]);
});
test("lerComReserva le item por item sem o pronto ou sem permissao", async () => {
  assert.deepEqual(await lerComReserva(async () => null, async () => ["b"]), ["b"]);
  const negado = async () => { throw Object.assign(new Error("x"), { code: "permission-denied" }); };
  assert.deepEqual(await lerComReserva(negado, async () => ["b"]), ["b"]);
});
test("lerComReserva repassa outros erros", async () => {
  const caiu = async () => { throw Object.assign(new Error("x"), { code: "unavailable" }); };
  await assert.rejects(lerComReserva(caiu, async () => ["b"]), /x/);
});
