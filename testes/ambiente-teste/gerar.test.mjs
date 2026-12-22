import { test } from "node:test";
import assert from "node:assert/strict";
import {
  PREFIXO, prefixarCaminhosRegras, gerarRegras, separarProducao,
  prefixarIndices, prefixarConfigJs, prefixarModeloJs, colocarFaixa
} from "../../ambiente-teste/gerar.mjs";

const REGRAS = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function souAdmin() {
      return get(/databases/$(database)/documents/kanban_acessos/$(request.auth.token.email)).data.admin == true;
    }
    match /kanban_cards/{cardId} {
      allow read: if souAdmin();
    }
    match /levantamento/dados/projetos/{projetoId} {
      allow read: if souAdmin();
      match /atividades/{atividadeId} { allow read: if souAdmin(); }
    }
    match /{caminho=**}/atividades/{atividadeId} { allow read: if souAdmin(); }
  }
}
`;

test("prefixo", () => assert.equal(PREFIXO, "teste_"));

test("caminhos das regras ganham o prefixo", () => {
  const r = prefixarCaminhosRegras(REGRAS);
  assert.match(r, /documents\/teste_kanban_acessos\/\$\(/);
  assert.match(r, /match \/teste_kanban_cards\/\{cardId\}/);
  assert.match(r, /match \/teste_levantamento\/dados\/teste_projetos\/\{projetoId\}/);
  assert.match(r, /match \/teste_atividades\/\{atividadeId\}/);
  assert.match(r, /match \/\{caminho=\*\*\}\/teste_atividades\/\{atividadeId\}/);
  assert.doesNotMatch(r, /\/(kanban_cards|kanban_acessos|levantamento|atividades)\//);
  assert.doesNotMatch(r, /teste_teste_/);
});

test("regras geradas: producao intacta + bloco de teste", () => {
  const desenv = REGRAS.replace("allow read: if souAdmin();\n    }", "allow read: if souAdmin();\n      allow create: if false;\n    }");
  const g = gerarRegras(REGRAS, desenv);
  const { producao, teste } = separarProducao(g);
  assert.equal(producao, REGRAS);
  assert.match(teste, /match \/teste_kanban_cards\/\{cardId\}/);
  assert.match(teste, /allow create: if false;/);
  assert.equal((g.match(/match \/databases\/\{database\}\/documents \{/g) || []).length, 2);
  assert.ok(g.trimEnd().endsWith("}"));
});

test("separarProducao de regras sem bloco de teste devolve o texto inteiro", () => {
  assert.equal(separarProducao(REGRAS).producao, REGRAS);
  assert.equal(separarProducao(REGRAS).teste, "");
});

test("regras com CRLF tambem funcionam", () => {
  const crlf = REGRAS.replace(/\n/g, "\r\n");
  const { producao } = separarProducao(gerarRegras(crlf, crlf));
  assert.equal(producao.replace(/\r\n/g, "\n"), REGRAS);
});

test("indices: os de producao continuam e os de teste sao acrescentados", () => {
  const ind = {
    indexes: [{ collectionGroup: "kanban_cards", queryScope: "COLLECTION", fields: [{ fieldPath: "departamento", order: "ASCENDING" }] }],
    fieldOverrides: [{ collectionGroup: "atividades", fieldPath: "situacao", indexes: [] }]
  };
  const r = prefixarIndices(ind);
  assert.deepEqual(r.indexes.map((i) => i.collectionGroup), ["kanban_cards", "teste_kanban_cards"]);
  assert.deepEqual(r.fieldOverrides.map((i) => i.collectionGroup), ["atividades", "teste_atividades"]);
  assert.equal(ind.indexes.length, 1, "nao altera o objeto original");
});

test("firebase-config.js: as 7 colecoes ganham o prefixo", () => {
  const js = `export const COLECAO_CARDS = "kanban_cards";\nexport const COLECAO_DEPARTAMENTOS = "kanban_departamentos";
export const COLECAO_ACESSOS = "kanban_acessos";\nexport const COLECAO_AUDITORIA = "kanban_auditoria";
export const COLECAO_FINALIZADOS = "cards_finalizados";\nexport const COLECAO_CANCELADOS = "cards_cancelados";\nexport const COLECAO_TRANSFERENCIAS = "kanban_transferencias";\nconst x = "kanban_cards";`;
  const r = prefixarConfigJs(js);
  assert.equal((r.match(/= "teste_/g) || []).length, 7);
  assert.match(r, /const x = "kanban_cards";/);
});

test("firebase-config.js com colecao faltando e recusado", () => {
  assert.throws(() => prefixarConfigJs(`export const COLECAO_CARDS = "kanban_cards";`), /7 colecoes/);
});

test("modelo.js: PREFIXO trocado uma vez", () => {
  const r = prefixarModeloJs(`export const PREFIXO = "";\nexport const RAIZ = \`\${PREFIXO}levantamento/dados\`;`);
  assert.match(r, /export const PREFIXO = "teste_";/);
  assert.throws(() => prefixarModeloJs("sem prefixo"), /PREFIXO/);
});

test("faixa de teste nas paginas", () => {
  const r = colocarFaixa(`<html><head><title>Quadro</title></head><body class="x">\n<p>oi</p></body></html>`);
  assert.match(r, /<title>\[TESTE\] Quadro<\/title>/);
  assert.match(r, /<body class="x">\s*<div[^>]*>AMBIENTE DE TESTE/);
});

test("modelo.js gerado para o teste usa os caminhos teste_", async () => {
  const fs = await import("node:fs");
  const os = await import("node:os");
  const path = await import("node:path");
  const { pathToFileURL } = await import("node:url");
  const original = fs.readFileSync(new URL("../../levantamento/js/modelo.js", import.meta.url), "utf8");
  const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "modelo-teste-"));
  const arq = path.join(pasta, "modelo.mjs");
  fs.writeFileSync(arq, prefixarModeloJs(original));
  const m = await import(pathToFileURL(arq).href);
  assert.equal(m.caminhoAtividade("15", "3"), "teste_levantamento/dados/teste_projetos/15/teste_atividades/3");
  assert.equal(m.caminhoSenha("15"), "teste_levantamento/dados/teste_projetos/15/teste_privado/senhaBanco");
  assert.equal(m.caminhoCatalogoSubitem("7", "40"), "teste_levantamento/dados/teste_catalogoItens/7/teste_catalogoSubitens/40");
  assert.equal(m.caminhoAuditoria("1"), "teste_levantamento/dados/teste_auditoria/1");
  fs.rmSync(pasta, { recursive: true, force: true });
});
