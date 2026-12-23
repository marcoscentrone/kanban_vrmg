// Catalogo de itens num documento so (levantamento/js/catalogo.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { catalogoComoMapa, ordenarCatalogo, opsCatalogoPronto, comItem, semItem, CAMINHO_CATALOGO_PRONTO,
  moverItem, opsOrdemCatalogo, ordemDoItem } from "../../levantamento/js/catalogo.js";
import { AGORA } from "../../levantamento/js/operacoes.js";

const lista = [
  { id: "b", descricao: "Produtos", tipoItem: 1, temAtualizado: true, observacao: "", subitens: [
    { id: "s2", descricao: "Peso" }, { id: "s1", descricao: "Codigo" }] },
  { id: "a", descricao: "Clientes", tipoItem: 2, temAtualizado: false, observacao: "x", subitens: [] }
];

test("ordena Padrao antes de Personalizada e subitens pela descricao, sem mudar a lista recebida", () => {
  const ord = ordenarCatalogo(lista);
  assert.deepEqual(ord.map((i) => i.id), ["b", "a"]);
  assert.deepEqual(ord[0].subitens.map((s) => s.id), ["s1", "s2"]);
  assert.equal(lista[0].id, "b");
});

test("mapa da tela do projeto: mesmo formato e ordem da leitura antiga", () => {
  const mapa = catalogoComoMapa(ordenarCatalogo(lista));
  assert.deepEqual(Object.keys(mapa), ["b", "a"]);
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
  assert.deepEqual(op.dados.itens.map((i) => i.id), ["b", "a"]);
  assert.deepEqual(op.dados.itens[0].subitens[0], { id: "s1", descricao: "Codigo" });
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

// ---- Ordem por arrastar (23/12/2026) ----
const it = (id, tipoItem, ordem, descricao = id) => ({ id, descricao, tipoItem, temAtualizado: true, observacao: "", subitens: [], ...(ordem == null ? {} : { ordem }) });

test("dentro do tipo, a posicao manda; sem posicao vai para o fim, por nome", () => {
  const ord = ordenarCatalogo([it("Z", 2, null), it("Produtos", 1, 2), it("Familia", 1, 1), it("Receita", 2, 0),
    it("Avulso", 1, null), it("Mercadologico", 1, 0)]);
  assert.deepEqual(ord.map((i) => i.id), ["Mercadologico", "Familia", "Produtos", "Avulso", "Receita", "Z"]);
});

test("a posicao vai junto para o documento pronto", () => {
  const [op] = opsCatalogoPronto([it("a", 1, 3)]);
  assert.equal(op.dados.itens[0].ordem, 3);
});

test("arrastar: o item vai para antes ou depois do outro", () => {
  assert.deepEqual(moverItem(["a", "b", "c", "d"], "d", "b", false), ["a", "d", "b", "c"]);
  assert.deepEqual(moverItem(["a", "b", "c", "d"], "a", "c", true), ["b", "c", "a", "d"]);
  assert.deepEqual(moverItem(["a", "b", "c"], "b", "b", true), ["a", "b", "c"]);
});

test("gravar a ordem: so a posicao de cada item do grupo, e o pronto por ultimo", () => {
  const atual = [it("x", 1, 0), it("y", 1, 1), it("z", 1, 2), it("p", 2, 0)];
  const ops = opsOrdemCatalogo(atual, ["z", "x", "y"]);
  const itens = ops.slice(0, -1);
  assert.deepEqual(itens.map((o) => [o.tipo, o.caminho.split("/").pop(), o.dados]),
    [["update", "z", { ordem: 0 }], ["update", "x", { ordem: 1 }], ["update", "y", { ordem: 2 }]]);
  const pronto = ops[ops.length - 1];
  assert.equal(pronto.caminho, CAMINHO_CATALOGO_PRONTO);
  assert.deepEqual(pronto.dados.itens.map((i) => i.id), ["z", "x", "y", "p"]);
});

test("gravar a ordem: item que saiu do catalogo enquanto a tela estava aberta fica de fora", () => {
  const ops = opsOrdemCatalogo([it("x", 1, 0)], ["y", "x"]);
  assert.deepEqual(ops.slice(0, -1).map((o) => [o.caminho.split("/").pop(), o.dados.ordem]), [["x", 0]]);
});

test("posicao ao salvar: item novo vai para o fim do grupo; editar mantem; trocar de tipo vai para o fim do outro", () => {
  const lista = [it("x", 1, 0), it("y", 1, 4), it("p", 2, 0)];
  assert.equal(ordemDoItem(lista, null, 1), 5);
  assert.equal(ordemDoItem(lista, lista[0], 1), 0);
  assert.equal(ordemDoItem(lista, lista[0], 2), 1);
  assert.equal(ordemDoItem([it("q", 2, null)], null, 2), undefined); // grupo ainda sem posicoes
  assert.equal(ordemDoItem([], null, 1), undefined);
});

// ---- Ordem dos subitens (23/12/2026) ----
test("subitens: a posicao manda; sem posicao vai para o fim, por nome", () => {
  const [i] = ordenarCatalogo([{ ...it("a", 1, 0), subitens: [
    { id: "z", descricao: "ZETA" }, { id: "c", descricao: "CODIGO", ordem: 0 }, { id: "e", descricao: "EAN", ordem: 2 },
    { id: "d", descricao: "DESCRICAO", ordem: 1 }, { id: "b", descricao: "BETA" }] }]);
  assert.deepEqual(i.subitens.map((s) => s.id), ["c", "d", "e", "b", "z"]);
});
