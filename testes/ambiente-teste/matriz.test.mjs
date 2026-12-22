// A tabela de permissoes (skill regras-de-acesso) acompanha as regras: qualquer
// mudanca nas regras, fora comentario e espaco, pede a conferencia da tabela.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import crypto from "node:crypto";

const ler = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
const regras = ler("regras/desenvolvimento.rules");
const matriz = ler(".claude/skills/regras-de-acesso/matriz.md");

const assinar = (texto) => crypto.createHash("sha256")
  .update(texto.replace(/^\s*\/\/.*$/gm, "").replace(/\s+/g, "")).digest("hex").slice(0, 12);

test("comentario e espaco nao mudam a assinatura; regra muda", () => {
  assert.equal(assinar(`${regras}\n   // nota\r\n`), assinar(regras));
  assert.notEqual(assinar(regras.replace("allow delete: if false;", "allow delete: if true;")), assinar(regras));
});

test("a tabela de permissoes foi conferida com as regras atuais", () => {
  const gravada = (matriz.match(/Assinatura das regras: `(\w+)`/) || [])[1];
  assert.equal(gravada, assinar(regras),
    "As regras mudaram. Confira .claude/skills/regras-de-acesso/matriz.md com a mudanca aprovada "
    + `e so entao grave a assinatura ${assinar(regras)}.`);
});

test("toda colecao com regra aparece na tabela", () => {
  const nomes = [...regras.matchAll(/^    match \/(?:levantamento\/dados\/)?(\w+)\/\{/gm)].map((m) => m[1]);
  assert.ok(nomes.length >= 13, nomes.join());
  for (const n of new Set(nomes)) assert.ok(matriz.includes(`\`${n}\``), `falta ${n} na tabela`);
});
