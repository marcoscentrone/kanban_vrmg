import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { valorDoRest, valorParaRest, docDoRest } from "../../efetivacao/firestore-rest.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

const CASOS = {
  texto: { stringValue: "MIGRACAO" },
  inteiro: { integerValue: "42" },
  decimal: { doubleValue: 1.5 },
  decimalRedondo: { doubleValue: 2 },
  verdadeiro: { booleanValue: true },
  nulo: { nullValue: null },
  data: { timestampValue: "2026-12-22T13:30:00.123Z" },
  referencia: { referenceValue: "projects/kanbanvr/databases/(default)/documents/kanban_cards/abc" },
  ponto: { geoPointValue: { latitude: -19.9, longitude: -43.9 } },
  bytes: { bytesValue: "AAEC" },
  listaVazia: { arrayValue: {} },
  mapaVazio: { mapValue: {} },
  mapaNaLista: { arrayValue: { values: [
    { mapValue: { fields: { nome: { stringValue: "etapa 1" }, feita: { booleanValue: false }, em: { timestampValue: "2026-01-02T03:04:05Z" } } } },
    { integerValue: "7" },
  ] } },
};

for (const [nome, v] of Object.entries(CASOS)) {
  test(`ida e volta sem perda: ${nome}`, () => {
    assert.deepEqual(valorParaRest(valorDoRest(v)), v);
  });
}

test("valorDoRest converte para valores simples de JS", () => {
  assert.equal(valorDoRest({ integerValue: "42" }), 42);
  assert.equal(valorDoRest({ doubleValue: 1.5 }), 1.5);
  assert.equal(valorDoRest({ stringValue: "a" }), "a");
  assert.equal(valorDoRest({ nullValue: null }), null);
  assert.deepEqual(valorDoRest({ timestampValue: "2026-12-22T13:30:00Z" }), { __ts: "2026-12-22T13:30:00Z" });
  assert.deepEqual(valorDoRest({ mapValue: { fields: { a: { booleanValue: true } } } }), { a: true });
  assert.deepEqual(valorDoRest({ arrayValue: { values: [{ stringValue: "x" }] } }), ["x"]);
});

test("docDoRest corta o prefixo do caminho e converte os campos", () => {
  const d = docDoRest({
    name: "projects/kanbanvr/databases/(default)/documents/kanban_departamentos/MIGRACAO/padroes/p1",
    fields: { titulo: { stringValue: "Padrão" }, ordem: { integerValue: "3" } },
  });
  assert.deepEqual(d, { caminho: "kanban_departamentos/MIGRACAO/padroes/p1", dados: { titulo: "Padrão", ordem: 3 } });
  assert.deepEqual(docDoRest({ name: "projects/x/databases/(default)/documents/c/vazio" }), { caminho: "c/vazio", dados: {} });
});

test("os scripts da cópia de segurança não têm nenhuma chamada de escrita", () => {
  for (const arq of ["efetivacao/firestore-rest.mjs", "efetivacao/copia-seguranca.mjs"]) {
    const txt = fs.readFileSync(path.join(RAIZ, arq), "utf8");
    for (const proibido of ["PATCH", "DELETE", ":commit", ":batchWrite", "deploy"]) {
      assert.ok(!txt.includes(proibido), `${arq} contém ${proibido}`);
    }
  }
});
