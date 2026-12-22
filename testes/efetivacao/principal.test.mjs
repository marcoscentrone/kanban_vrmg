import { test } from "node:test";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { ehPrincipal } from "../../efetivacao/firestore-rest.mjs";

test("ehPrincipal reconhece o script rodado direto, mesmo com letra do drive diferente", () => {
  const url = pathToFileURL("G:\\Meu Drive\\x\\efetivacao\\copiar.mjs").href;
  assert.equal(ehPrincipal(url, "G:\\Meu Drive\\x\\efetivacao\\copiar.mjs"), true);
  if (process.platform === "win32") assert.equal(ehPrincipal(url, "g:\\Meu Drive\\x\\efetivacao\\copiar.mjs"), true);
  assert.equal(ehPrincipal(url, "G:\\Meu Drive\\x\\testes\\algum.test.mjs"), false);
  assert.equal(ehPrincipal(url, undefined), false);
});
