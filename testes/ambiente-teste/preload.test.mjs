// Cada pagina pre-carrega exatamente os modulos que importa (ver preload.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { RAIZ, PAGINAS, modulosDaPagina, linksDe } from "./preload.mjs";

test("o Quadro importa o util, o Firebase e o executar do Levantamento", () => {
  const m = modulosDaPagina("index.html");
  assert.ok(m.includes("js/util.js"), m.join());
  assert.ok(m.includes("levantamento/js/executar.js"), m.join());
  assert.ok(m.some((h) => h.endsWith("/firebase-firestore.js")), m.join());
  assert.ok(!m.includes("js/kanban.js"), "a entrada nao entra na lista");
});

for (const pagina of PAGINAS) {
  test(`${pagina}: lista de pre-carga em dia`, () => {
    const html = fs.readFileSync(path.join(RAIZ, pagina), "utf8");
    assert.deepEqual(linksDe(html), modulosDaPagina(pagina),
      "Lista desatualizada: rode node testes/ambiente-teste/preload.mjs --gravar");
  });
}
