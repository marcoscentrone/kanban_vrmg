// O dia da efetivacao, passo a passo. Quem roda e o Marcos (firebase login --reauth antes).
// Pede SIM antes de cada passo que grava na producao e para no primeiro erro.
//   1. copia de seguranca nova (so le)
//   2. publica as regras novas            (firebase deploy --only firestore:rules)
//   3. publica os indices e espera prontos (firebase deploy --only firestore:indexes, sem --force: nao apaga indice)
//   4. converte o padrao dos sistemas para a lista de marcar (converter-sistemas.mjs --gravar)
//   5. avisa: merge na main e publicar o site (docs/efetivacao.md)
// Rodar no branch do pedido (itens-por-sistema): node efetivacao/efetivar.mjs   (Ctrl+C para a qualquer momento)
// (A copia dos cadastros do teste, copiar-cadastros-levantamento.mjs, foi da efetivacao de 22/12/2026.)
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PROJETO, tokenDoCli } from "./firestore-rest.mjs";
import { indicesProntos, camposProntos } from "./indices.mjs";
import { separarProducao } from "../ambiente-teste/gerar.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BASE = `https://firestore.googleapis.com/v1/projects/${PROJETO}/databases/(default)/collectionGroups/-`;
const ESPERA_MS = 30 * 1000;
const ESPERA_MAX_MIN = 60;
const normal = (t) => t.replace(/\r\n/g, "\n").trimEnd();
const ler = (arq) => fs.readFileSync(path.join(RAIZ, arq), "utf8");
let pastaCopia = "";

function comoVoltar() {
  console.error("\nComo voltar:");
  console.error("  . Só regras, índices e o padrão dos sistemas (convertido) podem ter mudado.");
  if (pastaCopia) console.error(`  . O padrão dos sistemas de antes está em ${path.join(pastaCopia, "producao.json")}.`);
  if (pastaCopia) {
    console.error(`  . Regras: copie ${path.join(pastaCopia, "regras-no-ar.rules")} por cima de firestore.rules e rode`);
    console.error(`      firebase deploy --project ${PROJETO} --only firestore:rules`);
    console.error("    (depois volte o firestore.rules com: git checkout -- firestore.rules)");
  }
  console.error("  . Índices novos não atrapalham o site antigo: podem ficar.");
}
function parar(msg) { console.error(`\nPAROU: ${msg}`); comoVoltar(); process.exit(1); }
process.on("unhandledRejection", (e) => parar(`erro inesperado: ${e?.message || e}`));

// A pergunta abre e fecha a cada vez: fora dela o Ctrl+C funciona normalmente.
async function confirmar(passo) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const r = (await rl.question(`\n${passo}\nDigite SIM para seguir (qualquer outra coisa para parar): `)).trim();
  rl.close();
  if (r !== "SIM") { console.log("Parado a seu pedido. Nada mais foi feito."); process.exit(0); }
}
const rodar = (cmd) => spawnSync(cmd, { cwd: RAIZ, shell: true, stdio: "inherit" }).status === 0;
// Roda mostrando a saida na hora e devolve o texto para conferir.
function rodarLendo(cmd) {
  return new Promise((ok) => {
    const p = spawn(cmd, { cwd: RAIZ, shell: true, stdio: ["inherit", "pipe", "inherit"] });
    let saida = "";
    p.stdout.on("data", (b) => { process.stdout.write(b); saida += b; });
    p.on("close", (status) => ok({ ok: status === 0, saida }));
  });
}
// Lista com todas as paginas (nextPageToken) de uma consulta REST.
async function todasAsPaginas(url, chave) {
  const itens = [];
  let pageToken = "";
  do {
    const sep = url.includes("?") ? "&" : "?";
    const r = await fetch(`${url}${pageToken ? `${sep}pageToken=${encodeURIComponent(pageToken)}` : ""}`,
      { headers: { Authorization: `Bearer ${tokenDoCli()}` } });
    if (!r.ok) throw new Error(`consulta de índices recusada (${r.status})`);
    const j = await r.json();
    itens.push(...(j[chave] || []));
    pageToken = j.nextPageToken || "";
  } while (pageToken);
  return { [chave]: itens };
}

// 0. Conferencias antes de tudo (so leem arquivos do repositorio).
if (normal(ler("regras/producao.rules")) !== normal(ler("regras/desenvolvimento.rules"))) {
  parar("regras/producao.rules ainda não é igual a regras/desenvolvimento.rules (copie as regras de desenvolvimento, com o OK do Marcos).");
}
if (normal(separarProducao(ler("firestore.rules")).producao) !== normal(ler("regras/producao.rules"))) {
  parar("firestore.rules está desatualizado. Rode: node ambiente-teste/gerar.mjs");
}
console.log("Efetivação — produção kanbanvr. Cada passo que grava pede SIM.");

// 1. Copia de seguranca.
console.log("\n1/5 Cópia de segurança da produção (só lê)...");
const copia = await rodarLendo("node efetivacao/copia-seguranca.mjs");
pastaCopia = (copia.saida.match(/Salvo em: (.+)/) || [])[1]?.trim() || "";
if (!copia.ok || !pastaCopia) parar("a cópia de segurança falhou. Nada foi publicado.");

// 2. Regras.
await confirmar("2/5 Publicar as REGRAS novas na produção (firestore:rules).");
if (!rodar(`firebase deploy --project ${PROJETO} --only firestore:rules --non-interactive`)) parar("a publicação das regras falhou.");

// 3. Indices (sem --force: o Firebase nao apaga indice que nao esta no arquivo).
await confirmar("3/5 Publicar os ÍNDICES novos (firestore:indexes, sem apagar nenhum) e esperar ficarem prontos.");
if (!rodar(`firebase deploy --project ${PROJETO} --only firestore:indexes --non-interactive`)) parar("a publicação dos índices falhou.");
const inicio = Date.now();
for (;;) {
  let compostos, campos;
  try {
    compostos = indicesProntos(await todasAsPaginas(`${BASE}/indexes`, "indexes"));
    campos = camposProntos(await todasAsPaginas(`${BASE}/fields?filter=indexConfig.usesAncestorConfig:false`, "fields"));
  } catch (e) { parar(`não consegui consultar os índices: ${e.message}. Não publique o site ainda; rode este script de novo.`); }
  const faltam = [...compostos.faltam, ...campos.faltam];
  console.log(`   índices prontos: ${compostos.prontos}/${compostos.total}; de campo: ${campos.prontos}/${campos.total}`
    + (faltam.length ? ` — faltam: ${faltam.join("; ")}` : ""));
  if (!faltam.length) break;
  if (Date.now() - inicio > ESPERA_MAX_MIN * 60 * 1000) parar(`índices não ficaram prontos em ${ESPERA_MAX_MIN} min. Não publique o site ainda; rode este script de novo mais tarde.`);
  await new Promise((ok) => setTimeout(ok, ESPERA_MS));
}

// 4. Padrao dos sistemas. Confere na saida que o script rodou de verdade.
console.log("\n4/5 Conferindo a conversão do padrão dos sistemas (só lê)...");
const conf = await rodarLendo("node efetivacao/converter-sistemas.mjs");
if (!conf.ok || !/Conversão conferida/.test(conf.saida)) parar("a conferência da conversão dos sistemas falhou.");
await confirmar("4/5 Converter na produção o padrão dos sistemas como listado acima.");
const gravou = await rodarLendo("node efetivacao/converter-sistemas.mjs --gravar");
if (!gravou.ok || !/Convertidos \d+ documentos/.test(gravou.saida)) parar("a conversão dos sistemas falhou.");

// 5. Site.
console.log(`
5/5 Regras, índices e o padrão dos sistemas estão na produção. Falta o site (docs/efetivacao.md):
   . faça o merge do pedido itens-por-sistema -> main no GitHub;
   . na main atualizada: firebase deploy --project ${PROJETO} --only hosting:producao
   . conferir com uma pessoa da MIGRACAO e avisar todos para dar F5.
Cópia de segurança desta efetivação: ${pastaCopia}
Obs.: a partir de agora o "npm run publicar:teste" volta a conferir as regras normalmente.`);
