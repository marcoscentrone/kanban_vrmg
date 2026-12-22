import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("o site de produção não publica os scripts da efetivação", () => {
  const cfg = JSON.parse(fs.readFileSync(new URL("../../firebase.json", import.meta.url), "utf8"));
  const prod = cfg.hosting.find((h) => h.target === "producao");
  assert.ok(prod.ignore.includes("efetivacao/**"), "falta efetivacao/** no ignore do site producao");
});
