// Funcoes puras das listas de projetos e da tela do projeto (levantamento/js/negocio.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { opcoesSituacao, ondeProcurarCard, conferirHoje } from "../../levantamento/js/negocio.js";

const dep = { colunas: [{ id: "demanda", nome: "Demanda" }, { id: "fim", nome: "Concluído" }] };

test("filtro de situacao: colunas do departamento e os encerrados, fixos", () => {
  assert.deepEqual(opcoesSituacao(dep), ["Demanda", "Concluído", "Finalizado", "Cancelado"]);
});
test("filtro de situacao: sem colunas proprias usa o fluxo padrao", () => {
  const op = opcoesSituacao({ nome: "MIGRACAO" });
  assert.ok(op.length > 2);
  assert.deepEqual(op.slice(-2), ["Finalizado", "Cancelado"]);
});

test("card ligado: procura primeiro onde a situacao do projeto diz", () => {
  assert.deepEqual(ondeProcurarCard(1), ["quadro", "finalizado", "cancelado"]);
  assert.deepEqual(ondeProcurarCard(2), ["finalizado", "quadro", "cancelado"]);
  assert.deepEqual(ondeProcurarCard(3), ["cancelado", "quadro", "finalizado"]);
  assert.deepEqual(ondeProcurarCard(undefined), ["quadro", "finalizado", "cancelado"]);
});

test("conferencia dos resumos: uma vez por dia", () => {
  assert.equal(conferirHoje(null, "2026-12-21"), true);
  assert.equal(conferirHoje("2026-12-20", "2026-12-21"), true);
  assert.equal(conferirHoje("2026-12-21", "2026-12-21"), false);
});
