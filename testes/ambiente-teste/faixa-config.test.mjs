// Faixa "AMBIENTE DE CONFIGURAÇÃO" no topo de todas as telas das Configurações,
// e so nelas.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { RAIZ, PAGINAS } from "./preload.mjs";
import path from "node:path";

const CONFIG = ["admin.html", "relatorio.html", "auditoria.html",
  "levantamento/gestao.html", "levantamento/sistemas.html", "levantamento/itens.html", "levantamento/checklist.html"];
const FAIXA = /<body[^>]*>\s*<div class="faixa-config">AMBIENTE DE CONFIGURAÇÃO<\/div>/;

for (const pagina of PAGINAS) {
  const config = CONFIG.includes(pagina);
  test(`${pagina}: ${config ? "tem" : "não tem"} a faixa de configuração`, () => {
    const html = fs.readFileSync(path.join(RAIZ, pagina), "utf8");
    assert.equal(FAIXA.test(html), config);
    if (!config) assert.ok(!html.includes("faixa-config"));
  });
}
