// Acesso de LEITURA ao Firestore de producao pela API REST, com o token do Firebase CLI.
// Este arquivo nao tem nenhuma chamada de gravacao (um teste confere).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const PROJETO = "kanbanvr";
const RAIZ_DOCS = `projects/${PROJETO}/databases/(default)/documents`;
const BASE = `https://firestore.googleapis.com/v1/${RAIZ_DOCS}`;

// Valor REST -> JS. Tipos que o JSON nao distingue vao marcados ({__ts}, {__double}...),
// para a copia voltar ao Firestore exatamente igual.
export function valorDoRest(v) {
  if ("stringValue" in v) return v.stringValue;
  if ("integerValue" in v) return Number(v.integerValue);
  if ("doubleValue" in v) return Number.isInteger(v.doubleValue) ? { __double: v.doubleValue } : v.doubleValue;
  if ("booleanValue" in v) return v.booleanValue;
  if ("nullValue" in v) return null;
  if ("timestampValue" in v) return { __ts: v.timestampValue };
  if ("referenceValue" in v) return { __ref: v.referenceValue };
  if ("geoPointValue" in v) return { __geo: v.geoPointValue };
  if ("bytesValue" in v) return { __bytes: v.bytesValue };
  if ("arrayValue" in v) return (v.arrayValue.values || []).map(valorDoRest);
  if ("mapValue" in v) return camposDoRest(v.mapValue.fields);
  throw new Error(`tipo REST desconhecido: ${Object.keys(v).join(",")}`);
}

export function camposDoRest(fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([k, x]) => [k, valorDoRest(x)]));
}

const MARCAS = {
  __ts: (x) => ({ timestampValue: x }),
  __double: (x) => ({ doubleValue: x }),
  __ref: (x) => ({ referenceValue: x }),
  __geo: (x) => ({ geoPointValue: x }),
  __bytes: (x) => ({ bytesValue: x }),
};

// JS -> valor REST (o inverso de valorDoRest).
export function valorParaRest(x) {
  if (x === null) return { nullValue: null };
  if (typeof x === "string") return { stringValue: x };
  if (typeof x === "boolean") return { booleanValue: x };
  if (typeof x === "number") return Number.isInteger(x) ? { integerValue: String(x) } : { doubleValue: x };
  if (Array.isArray(x)) return x.length ? { arrayValue: { values: x.map(valorParaRest) } } : { arrayValue: {} };
  const chaves = Object.keys(x);
  if (chaves.length === 1 && MARCAS[chaves[0]]) return MARCAS[chaves[0]](x[chaves[0]]);
  return chaves.length ? { mapValue: { fields: camposParaRest(x) } } : { mapValue: {} };
}

export function camposParaRest(dados) {
  return Object.fromEntries(Object.entries(dados).map(([k, x]) => [k, valorParaRest(x)]));
}

// Documento REST -> { caminho: "colecao/id/...", dados }.
export function docDoRest(doc) {
  const i = doc.name.indexOf("/documents/");
  return { caminho: doc.name.slice(i + "/documents/".length), dados: camposDoRest(doc.fields) };
}

// true quando o arquivo (import.meta.url) e o script rodado direto (process.argv[1]).
// Compara caminhos resolvidos; no Windows sem diferenca de maiusculas (G: e g:).
export function ehPrincipal(metaUrl, argv1) {
  if (!argv1) return false;
  const a = path.resolve(fileURLToPath(metaUrl)), b = path.resolve(argv1);
  return process.platform === "win32" ? a.toLowerCase() === b.toLowerCase() : a === b;
}

// Renova e le o token do Firebase CLI (o mesmo de ambiente-teste/publicar.mjs).
export function tokenDoCli() {
  spawnSync("firebase projects:list", { shell: true, stdio: "ignore" });
  const arq = path.join(os.homedir(), ".config", "configstore", "firebase-tools.json");
  const token = JSON.parse(fs.readFileSync(arq, "utf8"))?.tokens?.access_token;
  if (!token) throw new Error("Sem login no Firebase CLI (rode: firebase login --reauth).");
  return token;
}

// Cliente so de leitura: listar colecoes, listar documentos, ler as regras no ar.
export function clienteDeLeitura(token = tokenDoCli()) {
  async function pedir(url, corpo) {
    const opcoes = { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } };
    if (corpo) Object.assign(opcoes, { method: "POST", body: JSON.stringify(corpo) }); // so :listCollectionIds
    const r = await fetch(url, opcoes);
    if (!r.ok) throw new Error(`${url} -> ${r.status} ${await r.text()}`);
    return r.json();
  }

  // Colecoes da raiz (caminho "") ou de um documento ("colecao/id").
  async function listarColecoes(caminho = "") {
    const ids = [];
    let pageToken = "";
    do {
      const r = await pedir(`${BASE}${caminho ? "/" + caminho : ""}:listCollectionIds`, { pageSize: 300, ...(pageToken && { pageToken }) });
      ids.push(...(r.collectionIds || []));
      pageToken = r.nextPageToken || "";
    } while (pageToken);
    return ids;
  }

  // Documentos de uma colecao. showMissing traz tambem os "documentos fantasma"
  // (sem campos, mas com subcolecoes); eles vem sem createTime.
  async function listarDocumentos(colecao) {
    const docs = [];
    let pageToken = "";
    do {
      const r = await pedir(`${BASE}/${colecao}?pageSize=300&showMissing=true${pageToken ? `&pageToken=${pageToken}` : ""}`);
      docs.push(...(r.documents || []));
      pageToken = r.nextPageToken || "";
    } while (pageToken);
    return docs;
  }

  async function lerRegrasNoAr() {
    const release = await pedir(`https://firebaserules.googleapis.com/v1/projects/${PROJETO}/releases/cloud.firestore`);
    const ruleset = await pedir(`https://firebaserules.googleapis.com/v1/${release.rulesetName}`);
    return ruleset.source.files.map((f) => f.content).join("\n");
  }

  return { listarColecoes, listarDocumentos, lerRegrasNoAr };
}
