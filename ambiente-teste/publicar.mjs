// Publica o AMBIENTE DE TESTE (kanbanvr-teste.web.app) sem tocar no Kanban em uso.
//   1. gera firestore.rules, firestore.indexes.json e ambiente-teste/site/;
//   2. roda todos os testes;
//   3. TRAVA: le as regras que estao NO AR e confere que a parte de producao do
//      arquivo gerado e identica a elas (regras/producao.rules). Se nao for, para;
//   4. publica so: regras, indices e o site "teste". O site "producao" nunca e publicado aqui.
// Rodar: npm run publicar:teste            (ou --seco para fazer tudo menos publicar)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { gerarTudo, separarProducao } from "./gerar.mjs";

const PROJETO = "kanbanvr";
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const seco = process.argv.includes("--seco");
const rodar = (cmd, env = {}) => spawnSync(cmd, { cwd: RAIZ, shell: true, stdio: "inherit", env: { ...process.env, ...env } }).status === 0;
const parar = (msg) => { console.error(`\nPAROU: ${msg}\nNada foi publicado.`); process.exit(1); };
const normal = (t) => t.replace(/\r\n/g, "\n").trimEnd();

console.log("1/4 Gerando o ambiente de teste...");
gerarTudo();

console.log("2/4 Rodando os testes...");
if (!rodar("npm run test:unid") || !rodar("node testes/emulador.mjs")) parar("algum teste falhou.");
// O Kanban (producao) tem que se comportar igual no arquivo que vai ao ar.
if (!rodar("node testes/emulador.mjs testes/regras/kanban-acessos.test.mjs", { REGRAS_ARQUIVO: "firestore.rules" })) {
  parar("os testes do Kanban falharam no firestore.rules gerado.");
}

console.log("3/4 Conferindo as regras que estão no ar...");
// Renova o login do Firebase CLI e usa o token dele para ler a versao publicada.
spawnSync("firebase projects:list", { cwd: RAIZ, shell: true, stdio: "ignore" });
const config = JSON.parse(fs.readFileSync(path.join(os.homedir(), ".config", "configstore", "firebase-tools.json"), "utf8"));
const token = config?.tokens?.access_token;
if (!token) parar("sem login no Firebase CLI (rode: firebase login).");
const api = async (url) => {
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!r.ok) parar(`não consegui ler as regras publicadas (${r.status}).`);
  return r.json();
};
const release = await api(`https://firebaserules.googleapis.com/v1/projects/${PROJETO}/releases/cloud.firestore`);
const ruleset = await api(`https://firebaserules.googleapis.com/v1/${release.rulesetName}`);
const noAr = ruleset.source.files.map((f) => f.content).join("\n");

const producaoRepo = fs.readFileSync(path.join(RAIZ, "regras", "producao.rules"), "utf8");
const gerado = fs.readFileSync(path.join(RAIZ, "firestore.rules"), "utf8");
if (normal(separarProducao(noAr).producao) !== normal(producaoRepo)) {
  parar("as regras de PRODUÇÃO no ar são diferentes de regras/producao.rules. Alguém publicou regras por fora? Confira antes de seguir.");
}
if (normal(separarProducao(gerado).producao) !== normal(producaoRepo)) {
  parar("o firestore.rules gerado alterou a parte de produção (erro do gerador).");
}
console.log("   ok: a parte de produção é idêntica à que está no ar.");

if (seco) { console.log("\n--seco: tudo conferido, nada publicado."); process.exit(0); }

console.log("4/4 Publicando regras, índices e o site de TESTE...");
if (!rodar(`firebase deploy --project ${PROJETO} --only firestore:rules,firestore:indexes,hosting:teste --non-interactive`)) {
  parar("o deploy falhou.");
}
console.log("\nPronto: https://kanbanvr-teste.web.app");
