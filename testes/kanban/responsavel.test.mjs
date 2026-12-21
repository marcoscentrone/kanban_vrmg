// E-mail do responsavel ao salvar um card (js/responsavel.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { emailParaGravar } from "../../js/responsavel.js";

const ana = { nome: "Ana Lima", email: "ana.lima@x.com" };
const beto = { nome: "Beto", email: "beto@x.com" };
const card = { responsavel: "Ana Lima", responsavelEmail: ana.email };
const gravar = (extra) => emailParaGravar({ nome: "", card: null, pessoas: [], usuario: ana, ...extra });

test("mesmo nome mantem o e-mail gravado, mesmo sem a lista de pessoas", () => {
  assert.equal(gravar({ nome: "Ana Lima", card, usuario: beto }), ana.email);
  assert.equal(gravar({ nome: "  ana lima ", card, usuario: beto }), ana.email);
});
test("mesmo nome de quem saiu do cadastro mantem o e-mail", () => {
  assert.equal(gravar({ nome: "Ana Lima", card, pessoas: [beto], usuario: beto }), ana.email);
});
test("nome vazio: sem responsavel", () => {
  assert.equal(gravar({ nome: " ", card }), "");
  assert.equal(gravar({ nome: "" }), "");
});
test("o proprio nome usa o proprio e-mail", () => {
  assert.equal(gravar({ nome: "ANA LIMA" }), ana.email);
});
test("card que ficou sem e-mail volta a ter o e-mail quando o proprio responsavel salva", () => {
  assert.equal(gravar({ nome: "Ana Lima", card: { responsavel: "Ana Lima", responsavelEmail: "" } }), ana.email);
});
test("card antigo sem e-mail, salvo por outra pessoa, continua como estava", () => {
  assert.equal(gravar({ nome: "Ana Lima", card: { responsavel: "Ana Lima" }, usuario: beto }), "");
});
test("nome da lista usa o e-mail da lista, em minusculas", () => {
  assert.equal(gravar({ nome: "beto", card, pessoas: [{ nome: "Beto", email: "BETO@x.com" }] }), beto.email);
});
test("outro nome desconhecido: nao da para saber (null), nunca e-mail vazio", () => {
  assert.equal(gravar({ nome: "Carla", card }), null);
  assert.equal(gravar({ nome: "Carla", pessoas: [beto] }), null);
});
