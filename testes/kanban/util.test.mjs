// Funcoes comuns das telas (js/util.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { escapeHtml, nomeDoEmail, criarStatus } from "../../js/util.js";

test("escapeHtml escapa texto e aspas de atributo", () => {
  assert.equal(escapeHtml(`<a href="x" title='y'>&</a>`), "&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;&lt;/a&gt;");
  assert.equal(escapeHtml(""), "");
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
  assert.equal(escapeHtml(0), "0");
  assert.equal(escapeHtml(12), "12");
});

test("nomeDoEmail: partes do e-mail com inicial maiuscula", () => {
  assert.equal(nomeDoEmail("marcos.centrone@x.com"), "Marcos Centrone");
  assert.equal(nomeDoEmail("ana_lima-souza@x"), "Ana Lima Souza");
  assert.equal(nomeDoEmail(""), "");
  assert.equal(nomeDoEmail(undefined), "");
});

function elementoFalso() {
  const classes = new Set();
  return { textContent: "", style: { display: "" }, classList: { toggle: (c, v) => (v ? classes.add(c) : classes.delete(c)), has: (c) => classes.has(c) } };
}

test("status: texto e marca de erro", () => {
  const el = elementoFalso();
  const setStatus = criarStatus(el);
  setStatus("Falhou", true);
  assert.equal(el.textContent, "Falhou");
  assert.equal(el.classList.has("error"), true);
  setStatus("");
  assert.equal(el.classList.has("error"), false);
  assert.equal(el.style.display, "");
});

test("status que some quando vazio (telas do Levantamento)", () => {
  const el = elementoFalso();
  const setStatus = criarStatus(el, { esconderVazio: true });
  setStatus("");
  assert.equal(el.style.display, "none");
  setStatus("Carregando");
  assert.equal(el.style.display, "");
});
