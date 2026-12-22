// Revisao final I1 e I2: tela da auditoria (js/auditoria-janela.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { saidosDaJanela, dataDeFiltroValida } from "../../js/auditoria-janela.js";

test("registro que sai da janela ao vivo vai para os anteriores", () => {
  const antes = [{ id: "c" }, { id: "b" }, { id: "a" }];
  const agora = [{ id: "d" }, { id: "c" }, { id: "b" }];
  assert.deepEqual(saidosDaJanela(antes, agora), [{ id: "a" }]);
  assert.deepEqual(saidosDaJanela(agora, agora), []);
});

test("data do filtro so vale com ano completo", () => {
  assert.equal(dataDeFiltroValida(""), true);          // vazio = sem filtro
  assert.equal(dataDeFiltroValida("2026-12-21"), true);
  assert.equal(dataDeFiltroValida("0202-12-21"), false); // ano ainda sendo digitado
  assert.equal(dataDeFiltroValida("0020-12-21"), false);
});
