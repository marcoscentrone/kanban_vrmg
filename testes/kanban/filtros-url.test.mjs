// Filtros do quadro vindos da URL (link "Ver card no Kanban" do Levantamento).
import { test } from "node:test";
import assert from "node:assert/strict";
import { filtrosDaUrl, linkDoQuadro } from "../../js/filtros-url.js";

test("le departamento, responsavel (minusculo) e card", () => {
  assert.deepEqual(filtrosDaUrl("?dep=MIGRACAO&resp=Ana%40x.com&card=k1", { soVeProprias: false }),
    { departamento: "MIGRACAO", responsavel: "ana@x.com", cardId: "k1" });
});

test("usuario comum: o responsavel da URL e ignorado (ja fica travado nele)", () => {
  assert.equal(filtrosDaUrl("?dep=MIGRACAO&resp=ana@x.com", { soVeProprias: true }).responsavel, "");
});

test("sem parametros: tudo vazio", () => {
  assert.deepEqual(filtrosDaUrl("", { soVeProprias: false }), { departamento: "", responsavel: "", cardId: "" });
});

test("link do quadro codifica o e-mail", () => {
  assert.equal(linkDoQuadro({ departamento: "MIGRACAO", responsavelEmail: "a+b@x.com", cardId: "k1" }),
    "../index.html?dep=MIGRACAO&resp=a%2Bb%40x.com&card=k1");
});

test("link do quadro sem responsavel nem card", () => {
  assert.equal(linkDoQuadro({ departamento: "MIGRACAO" }), "../index.html?dep=MIGRACAO");
});
