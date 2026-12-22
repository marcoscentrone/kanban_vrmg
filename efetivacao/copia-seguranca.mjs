// Copia de seguranca da PRODUCAO (so leitura). Grava fora do repositorio:
//   C:\Users\<usuario>\kanban-copias\AAAA-MM-DD-HHmm\
//     producao.json       { "<caminho>": dados }  todas as colecoes sem prefixo teste_, com subcolecoes
//     regras-no-ar.rules  as regras publicadas agora
//     resumo.txt          quantos documentos por colecao
// Rodar: node efetivacao/copia-seguranca.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { PROJETO, clienteDeLeitura, docDoRest } from "./firestore-rest.mjs";

const PARALELO = 16;

function carimbo(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

// "kanban_departamentos/MIGRACAO/padroes/p1" -> "kanban_departamentos/*/padroes"
const grupoDe = (caminho) => caminho.split("/").slice(0, -1).map((s, i) => (i % 2 ? "*" : s)).join("/");

// Roda fn em cada item, no maximo PARALELO de uma vez.
async function emLotes(itens, fn) {
  const saida = [];
  for (let i = 0; i < itens.length; i += PARALELO) saida.push(...await Promise.all(itens.slice(i, i + PARALELO).map(fn)));
  return saida;
}

const cli = clienteDeLeitura();
const copia = {};
const contagem = {};

const raiz = (await cli.listarColecoes("")).filter((c) => !c.startsWith("teste_"));
console.log(`Coleções da produção: ${raiz.join(", ")}`);

// Percorre coleção -> documentos -> subcoleções, nível por nível.
let colecoes = raiz;
while (colecoes.length) {
  const docs = (await emLotes(colecoes, (c) => cli.listarDocumentos(c))).flat();
  for (const doc of docs) {
    if (!doc.createTime) continue; // documento fantasma: só tem subcoleções
    const { caminho, dados } = docDoRest(doc);
    copia[caminho] = dados;
    contagem[grupoDe(caminho)] = (contagem[grupoDe(caminho)] || 0) + 1;
  }
  const caminhos = docs.map((d) => docDoRest(d).caminho);
  colecoes = (await emLotes(caminhos, async (c) => (await cli.listarColecoes(c)).map((s) => `${c}/${s}`))).flat();
}

const regras = await cli.lerRegrasNoAr();
const pasta = path.join(os.homedir(), "kanban-copias", carimbo());
fs.mkdirSync(pasta, { recursive: true });
fs.writeFileSync(path.join(pasta, "producao.json"), JSON.stringify(copia, null, 1));
fs.writeFileSync(path.join(pasta, "regras-no-ar.rules"), regras);

const linhas = Object.entries(contagem).sort(([a], [b]) => a.localeCompare(b)).map(([g, n]) => `${String(n).padStart(7)}  ${g}`);
const resumo = [`Cópia de segurança da produção (${PROJETO}) em ${new Date().toLocaleString("pt-BR")}`, "",
  ...linhas, "", `${String(Object.keys(copia).length).padStart(7)}  documentos no total`].join("\n");
fs.writeFileSync(path.join(pasta, "resumo.txt"), resumo + "\n");

console.log("\n" + resumo);
console.log(`\nSalvo em: ${pasta}`);
