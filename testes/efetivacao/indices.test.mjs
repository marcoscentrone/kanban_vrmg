import { test } from "node:test";
import assert from "node:assert/strict";
import { indicesProntos } from "../../efetivacao/indices.mjs";

const indice = (cg, id, state, campos = ["departamento", "em"]) => ({
  name: `projects/kanbanvr/databases/(default)/collectionGroups/${cg}/indexes/${id}`,
  state, fields: campos.map((fieldPath) => ({ fieldPath, order: "ASCENDING" })),
});

test("todos READY: nada falta", () => {
  const r = indicesProntos({ indexes: [indice("kanban_auditoria", "a1", "READY"), indice("projetos", "p1", "READY")] });
  assert.deepEqual(r, { prontos: 2, total: 2, faltam: [] });
});

test("um CREATING aparece em faltam, com a coleção e os campos", () => {
  const r = indicesProntos({ indexes: [indice("kanban_auditoria", "a1", "READY"), indice("cards_finalizados", "f1", "CREATING", ["departamento", "arquivadoEm"])] });
  assert.deepEqual(r, { prontos: 1, total: 2, faltam: ["cards_finalizados (departamento, arquivadoEm) — CREATING"] });
});

test("resposta sem índices", () => {
  assert.deepEqual(indicesProntos({}), { prontos: 0, total: 0, faltam: [] });
});

import { camposProntos } from "../../efetivacao/indices.mjs";
const campo = (cg, f, states) => ({
  name: `projects/kanbanvr/databases/(default)/collectionGroups/${cg}/fields/${f}`,
  indexConfig: { usesAncestorConfig: false, indexes: states.map((state) => ({ queryScope: "COLLECTION_GROUP", state })) },
});

test("índices de campo (fieldOverrides): todos READY", () => {
  assert.deepEqual(camposProntos({ fields: [campo("atividades", "situacao", ["READY", "READY"])] }), { prontos: 2, total: 2, faltam: [] });
});

test("índice de campo ainda CREATING aparece em faltam", () => {
  assert.deepEqual(camposProntos({ fields: [campo("itens", "possui", ["READY", "CREATING"])] }),
    { prontos: 1, total: 2, faltam: ["itens.possui (COLLECTION_GROUP) — CREATING"] });
  assert.deepEqual(camposProntos({}), { prontos: 0, total: 0, faltam: [] });
});
