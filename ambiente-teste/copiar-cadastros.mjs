// Copia UMA VEZ os cadastros de producao para o ambiente de teste:
//   kanban_acessos       -> teste_kanban_acessos       (pessoas e permissoes)
//   kanban_departamentos -> teste_kanban_departamentos (listas e subtarefas-padrao)
// So LE a producao e so GRAVA em colecoes teste_. Nao copia cards.
// Rodar: node ambiente-teste/copiar-cadastros.mjs [--seco] [--sobrescrever]
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { PREFIXO } from "./gerar.mjs";

const PROJETO = "kanbanvr";
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJETO}/databases/(default)/documents`;
const COLECOES = ["kanban_acessos", "kanban_departamentos"];
const seco = process.argv.includes("--seco");
const sobrescrever = process.argv.includes("--sobrescrever");

spawnSync("firebase projects:list", { shell: true, stdio: "ignore" });
const token = JSON.parse(fs.readFileSync(path.join(os.homedir(), ".config", "configstore", "firebase-tools.json"), "utf8"))?.tokens?.access_token;
if (!token) { console.error("Sem login no Firebase CLI (rode: firebase login)."); process.exit(1); }

async function api(url, opcoes = {}) {
  const r = await fetch(url, { ...opcoes, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } });
  if (!r.ok) throw new Error(`${opcoes.method || "GET"} ${url} -> ${r.status} ${await r.text()}`);
  return r.json();
}

async function listar(colecao) {
  const docs = [];
  let pagina = "";
  do {
    const r = await api(`${BASE}/${colecao}?pageSize=300${pagina ? `&pageToken=${pagina}` : ""}`);
    docs.push(...(r.documents || []));
    pagina = r.nextPageToken || "";
  } while (pagina);
  return docs;
}

for (const origem of COLECOES) {
  const destino = PREFIXO + origem;
  if (!destino.startsWith("teste_")) throw new Error("destino sem prefixo de teste");
  const docs = await listar(origem);
  const jaTem = await listar(destino);
  console.log(`${origem}: ${docs.length} documento(s)  ->  ${destino} (já tem ${jaTem.length})`);
  if (jaTem.length && !sobrescrever) { console.log("   pulado: o teste já tem dados (use --sobrescrever)."); continue; }
  if (seco) continue;
  for (const d of docs) {
    const id = d.name.split("/").pop();
    await api(`${BASE}/${destino}/${encodeURIComponent(decodeURIComponent(id))}`, { method: "PATCH", body: JSON.stringify({ fields: d.fields || {} }) });
  }
  console.log(`   copiados ${docs.length}.`);
}
if (seco) console.log("\n--seco: nada gravado.");
