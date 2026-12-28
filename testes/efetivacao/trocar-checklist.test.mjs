import { test } from "node:test";
import assert from "node:assert/strict";
import { resumoDaTroca, escritaDoChecklist } from "../../efetivacao/trocar-checklist.mjs";
import { destinoDe } from "../../efetivacao/criar-sistemas.mjs";
import { CHECKLIST_INICIAL } from "../../levantamento/js/checklist-modelo.js";

const RAIZ = "projects/kanbanvr/databases/(default)/documents";

test("resumoDaTroca: conta etapas e tarefas de antes e de depois", () => {
  const antes = { etapas: [{ id: "e1", nome: "A", tarefas: [{ id: "t1", descricao: "x" }] }] };
  assert.deepEqual(resumoDaTroca(antes, CHECKLIST_INICIAL),
    { antes: { etapas: 1, tarefas: 1 }, depois: { etapas: 5, tarefas: 53 }, igual: false });
  assert.deepEqual(resumoDaTroca(null, CHECKLIST_INICIAL).antes, null);
  assert.equal(resumoDaTroca(structuredClone(CHECKLIST_INICIAL), CHECKLIST_INICIAL).igual, true);
});

test("escritaDoChecklist: grava levantamento/dados/checklist/atual com a hora do servidor", () => {
  const w = escritaDoChecklist(CHECKLIST_INICIAL, RAIZ, false);
  assert.equal(w.update.name, `${RAIZ}/levantamento/dados/checklist/atual`);
  assert.deepEqual(Object.keys(w.update.fields), ["etapas"]);
  assert.equal(w.update.fields.etapas.arrayValue.values.length, 5);
  assert.deepEqual(w.updateTransforms, [{ fieldPath: "atualizadoEm", setToServerValue: "REQUEST_TIME" }]);
});

test("escritaDoChecklist no site de teste usa as colecoes teste_", () => {
  const w = escritaDoChecklist(CHECKLIST_INICIAL, RAIZ, true);
  assert.equal(w.update.name, `${RAIZ}/teste_levantamento/dados/teste_checklist/atual`);
});

test("gravar exige dizer o destino", () => {
  assert.ok(destinoDe(["--gravar"]).erro);
  assert.deepEqual(destinoDe(["--teste", "--gravar"]), { gravar: true, teste: true });
});
