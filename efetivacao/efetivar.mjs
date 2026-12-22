// O dia da efetivacao, passo a passo. Quem roda e o Marcos (firebase login --reauth antes).
// Pede SIM antes de cada passo que grava na producao e para no primeiro erro.
//   1. copia de seguranca nova (so le)
//   2. publica as regras novas            (firebase deploy --only firestore:rules)
//   3. publica os indices e espera prontos (firebase deploy --only firestore:indexes, sem --force: nao apaga indice)
//   4. copia os cadastros do Levantamento (copiar-cadastros-levantamento.mjs --gravar)
//   5. avisa: merge na main e publicar o site (docs/efetivacao.md)
// Rodar no branch levantamento: node efetivacao/efetivar.mjs
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PROJETO, tokenDoCli } from "./firestore-rest.mjs";
import { indicesProntos } from "./indices.mjs";
import { separarProducao } from "../ambiente-teste/gerar.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ESPERA_MS = 30 * 1000;
const ESPERA_MAX_MIN = 60;
const normal = (t) => t.replace(/\r\n/g, "\n").trimEnd();
const ler = (arq) => fs.readFileSync(path.join(RAIZ, arq), "utf8");
const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
let pastaCopia = "";

function comoVoltar() {
  console.error("\nComo voltar:");
  console.error("  . Nenhum dado foi apagado; só regras, índices e cadastros novos podem ter entrado.");
  if (pastaCopia) {
    console.error(`  . Regras: copie ${path.join(pastaCopia, "regras-no-ar.rules")} por cima de firestore.rules e rode`);
    console.error(`      firebase deploy --project ${PROJETO} --only firestore:rules`);
    console.error("    (depois volte o firestore.rules com: git checkout -- firestore.rules)");
  }
  console.error("  . Índices novos não atrapalham o site antigo: podem ficar.");
}
function parar(msg) { console.error(`\nPAROU: ${msg}`); comoVoltar(); rl.close(); process.exit(1); }
async function confirmar(passo) {
  const r = (await rl.question(`\n${passo}\nDigite SIM para seguir (qualquer outra coisa para parar): `)).trim();
  if (r !== "SIM") { console.log("Parado a seu pedido. Nada mais foi feito."); rl.close(); process.exit(0); }
}
function rodar(cmd, { capturar = false } = {}) {
  const r = spawnSync(cmd, { cwd: RAIZ, shell: true, stdio: capturar ? ["inherit", "pipe", "inherit"] : "inherit", encoding: "utf8" });
  if (capturar && r.stdout) process.stdout.write(r.stdout);
  return { ok: r.status === 0, saida: r.stdout || "" };
}

// 0. Conferencias antes de tudo (so leem arquivos do repositorio).
if (normal(ler("regras/producao.rules")) !== normal(ler("regras/desenvolvimento.rules"))) {
  parar("regras/producao.rules ainda não é igual a regras/desenvolvimento.rules (Task 4 não aplicada neste branch).");
}
if (normal(separarProducao(ler("firestore.rules")).producao) !== normal(ler("regras/producao.rules"))) {
  parar("firestore.rules está desatualizado. Rode: node ambiente-teste/gerar.mjs");
}
console.log("Efetivação — produção kanbanvr. Cada passo que grava pede SIM.");

// 1. Copia de seguranca.
console.log("\n1/5 Cópia de segurança da produção (só lê)...");
const copia = rodar("node efetivacao/copia-seguranca.mjs", { capturar: true });
pastaCopia = (copia.saida.match(/Salvo em: (.+)/) || [])[1]?.trim() || "";
if (!copia.ok || !pastaCopia) parar("a cópia de segurança falhou. Nada foi publicado.");

// 2. Regras.
await confirmar("2/5 Publicar as REGRAS novas na produção (firestore:rules).");
if (!rodar(`firebase deploy --project ${PROJETO} --only firestore:rules --non-interactive`).ok) parar("a publicação das regras falhou.");

// 3. Indices (sem --force: o Firebase nao apaga indice que nao esta no arquivo).
await confirmar("3/5 Publicar os ÍNDICES novos (firestore:indexes, sem apagar nenhum) e esperar ficarem prontos.");
if (!rodar(`firebase deploy --project ${PROJETO} --only firestore:indexes --non-interactive`).ok) parar("a publicação dos índices falhou.");
const inicio = Date.now();
for (;;) {
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJETO}/databases/(default)/collectionGroups/-/indexes`,
    { headers: { Authorization: `Bearer ${tokenDoCli()}` } });
  if (!r.ok) parar(`não consegui consultar os índices (${r.status}).`);
  const { prontos, total, faltam } = indicesProntos(await r.json());
  console.log(`   índices prontos: ${prontos}/${total}${faltam.length ? ` — faltam: ${faltam.join("; ")}` : ""}`);
  if (!faltam.length) break;
  if (Date.now() - inicio > ESPERA_MAX_MIN * 60 * 1000) parar(`índices não ficaram prontos em ${ESPERA_MAX_MIN} min. Não publique o site ainda; rode este script de novo mais tarde.`);
  await new Promise((ok) => setTimeout(ok, ESPERA_MS));
}

// 4. Cadastros do Levantamento.
console.log("\n4/5 Conferindo os cadastros do Levantamento (só lê)...");
if (!rodar("node efetivacao/copiar-cadastros-levantamento.mjs").ok) parar("a conferência dos cadastros falhou (a produção já tem dados?).");
await confirmar("4/5 Gravar na produção os cadastros do Levantamento listados acima.");
if (!rodar("node efetivacao/copiar-cadastros-levantamento.mjs --gravar").ok) parar("a cópia dos cadastros falhou.");

// 5. Site.
console.log(`
5/5 Regras, índices e cadastros estão na produção. Falta o site (docs/efetivacao.md):
   . faça o merge do pedido levantamento -> main no GitHub;
   . na main atualizada: firebase deploy --project ${PROJETO} --only hosting:producao
   . conferir com uma pessoa da MIGRACAO e avisar todos para dar F5.
Cópia de segurança desta efetivação: ${pastaCopia}
Obs.: a partir de agora o "npm run publicar:teste" volta a conferir as regras normalmente.`);
rl.close();
