// Partes comuns do "Passar para..." no Quadro e no projeto (js/passar-para.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { dataHora, htmlHistorico, opcoesColegas, ROTULO_STATUS } from "../../js/passar-para.js";

const ts = (iso) => ({ toDate: () => new Date(iso) });

test("dataHora: dia e hora, vazio sem data", () => {
  assert.match(dataHora(ts("2026-12-18T14:30:00")), /^18\/12\/2026 14:30$/);
  assert.equal(dataHora(null), "");
});

test("historico: quem passou para quem, situacao e motivo, com HTML escapado", () => {
  const html = htmlHistorico([{ pedidoEm: ts("2026-12-18T14:30:00"), status: "aceita", deEmail: "ana.lima@x", paraNome: "Beto <b>", motivo: "Ferias" }]);
  assert.match(html, /Ana Lima → Beto &lt;b&gt;/);
  assert.match(html, /transf-status s-aceita">aceita</);
  assert.match(html, /Ferias/);
  assert.match(htmlHistorico([]), /Nenhuma transferência registrada/);
});

test("rotulos das situacoes do pedido", () => {
  assert.deepEqual(Object.keys(ROTULO_STATUS), ["pendente", "aceita", "recusada", "desistida", "cancelada"]);
});

test("opcoes de colegas: sem quem ja e o responsavel, com aviso quando ninguem sobra", () => {
  const colegas = [{ email: "a@x", nome: "Ana" }, { email: "b@x", nome: "Beto \"B\"" }];
  const { html, lista } = opcoesColegas(colegas, "a@x");
  assert.deepEqual(lista.map((c) => c.email), ["b@x"]);
  assert.match(html, /<option value="">— escolha o colega —<\/option><option value="b@x">Beto &quot;B&quot;<\/option>/);
  assert.match(opcoesColegas(colegas.slice(0, 1), "a@x").html, /Ninguém mais neste departamento/);
});
