import { test } from "node:test";
import assert from "node:assert/strict";
import { negouPeloLimite } from "./veredito.mjs";

const LIMITE = "Unable to evaluate the expression as the maximum of 1000 expressions to evaluate has been reached.";

test("veredito final pelo limite", () => {
  assert.equal(negouPeloLimite(`7 PERMISSION_DENIED: \n${LIMITE} for 'update' @ L528, ${LIMITE} for 'update' @ L528`), true);
});
test("limite so na passada de diagnostico, veredito false", () => {
  assert.equal(negouPeloLimite(`7 PERMISSION_DENIED: \n${LIMITE} for 'update' @ L570, false for 'update' @ L570`), false);
});
test("negativa comum", () => {
  assert.equal(negouPeloLimite("7 PERMISSION_DENIED: \nfalse for 'create' @ L205"), false);
  assert.equal(negouPeloLimite("Null value error. for 'create' @ L600"), false);
});
