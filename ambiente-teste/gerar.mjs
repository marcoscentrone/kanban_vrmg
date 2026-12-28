// Gera o AMBIENTE DE TESTE a partir do repositorio:
//   - firestore.rules        = regras/producao.rules (intactas, as que estao no ar)
//                              + bloco de teste gerado de regras/desenvolvimento.rules,
//                                com todas as colecoes prefixadas por "teste_";
//   - firestore.indexes.json = regras/indices.json + copias prefixadas;
//   - ambiente-teste/site/   = copia das paginas, apontando para as colecoes "teste_",
//                              com a faixa "AMBIENTE DE TESTE".
// Rodar: node ambiente-teste/gerar.mjs   (o publicar.mjs ja chama)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PREFIXO = "teste_";

// Todas as colecoes e subcolecoes usadas pelo Kanban e pelo Levantamento.
export const COLECOES = [
  "kanban_cards", "kanban_departamentos", "kanban_acessos", "kanban_auditoria",
  "kanban_transferencias", "cards_finalizados", "cards_cancelados",
  "levantamento", "projetos", "atividades", "itens", "subitens", "privado",
  "tiposProjeto", "atividadesModelo", "sistemas", "padraoItens", "padraoSubitens", "obsItens", "obsSubitens",
  "catalogoItens", "catalogoSubitens", "catalogoPronto", "auditoria", "resumosCnpj", "checklist"
];

const MARCA_INI = "\n  // >>>>> AMBIENTE DE TESTE (gerado por ambiente-teste/gerar.mjs - nao editar) >>>>>\n";
const MARCA_FIM = "  // <<<<< FIM DO AMBIENTE DE TESTE <<<<<\n";
const CABECALHO = "match /databases/{database}/documents {";

// Troca cada segmento de caminho /colecao/ por /teste_colecao/.
export function prefixarCaminhosRegras(texto) {
  let r = texto;
  for (const nome of COLECOES) r = r.replace(new RegExp(`(?<=/)${nome}(?=/)`, "g"), PREFIXO + nome);
  return r;
}

// Conteudo de dentro de "match /databases/{database}/documents { ... }".
function corpoDosDocumentos(regras) {
  const ini = regras.indexOf(CABECALHO);
  const fimServico = regras.lastIndexOf("}");
  const fimDocs = regras.lastIndexOf("}", fimServico - 1);
  if (ini < 0 || fimDocs <= ini) throw new Error("Regras fora do formato esperado (service > match documents).");
  return regras.slice(ini + CABECALHO.length, fimDocs);
}

export function gerarRegras(producao, desenvolvimento) {
  if (producao.includes(MARCA_INI.trim())) throw new Error("producao.rules ja contem um bloco de teste.");
  const corpo = prefixarCaminhosRegras(corpoDosDocumentos(desenvolvimento)).replace(/\r\n/g, "\n");
  const fimServico = producao.lastIndexOf("}");
  return producao.slice(0, fimServico)
    + MARCA_INI + `  ${CABECALHO}` + corpo + "}\n" + MARCA_FIM
    + producao.slice(fimServico);
}

// Separa o texto de producao (exatamente como esta em producao.rules) do bloco de teste.
export function separarProducao(gerado) {
  const ini = gerado.indexOf(MARCA_INI);
  if (ini < 0) return { producao: gerado, teste: "" };
  const fim = gerado.indexOf(MARCA_FIM, ini) + MARCA_FIM.length;
  return { producao: gerado.slice(0, ini) + gerado.slice(fim), teste: gerado.slice(ini, fim) };
}

export function prefixarIndices(indices) {
  const copia = JSON.parse(JSON.stringify(indices));
  const prefixar = (lista) => lista.concat(lista
    .filter((i) => COLECOES.includes(i.collectionGroup))
    .map((i) => ({ ...JSON.parse(JSON.stringify(i)), collectionGroup: PREFIXO + i.collectionGroup })));
  copia.indexes = prefixar(copia.indexes || []);
  copia.fieldOverrides = prefixar(copia.fieldOverrides || []);
  return copia;
}

export function prefixarConfigJs(texto) {
  let n = 0;
  const r = texto.replace(/(export const COLECAO_\w+ = ")(\w+)(")/g, (_, a, nome, c) => { n++; return a + PREFIXO + nome + c; });
  if (n !== 7) throw new Error(`firebase-config.js: esperava 7 colecoes, achei ${n}.`);
  return r;
}

export function prefixarModeloJs(texto) {
  const alvo = 'export const PREFIXO = "";';
  if (texto.split(alvo).length !== 2) throw new Error('modelo.js: esperava uma linha `export const PREFIXO = "";`.');
  return texto.replace(alvo, `export const PREFIXO = "${PREFIXO}";`);
}

const FAIXA = '<div style="position:sticky;top:0;z-index:99999;background:#FF9E01;color:#0F0B06;'
  + 'font:600 13px system-ui,sans-serif;text-align:center;padding:4px 8px;">'
  + "AMBIENTE DE TESTE — dados separados (coleções teste_). O Kanban de verdade não é afetado.</div>";

export function colocarFaixa(html) {
  return html
    .replace(/<title>/, "<title>[TESTE] ")
    .replace(/<body([^>]*)>/, (m) => `${m}\n${FAIXA}`);
}

// ---------------- Execucao ----------------
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SITE = path.join(RAIZ, "ambiente-teste", "site");

function copiarPasta(origem, destino, transformar) {
  fs.mkdirSync(destino, { recursive: true });
  for (const item of fs.readdirSync(origem, { withFileTypes: true })) {
    const o = path.join(origem, item.name);
    const d = path.join(destino, item.name);
    if (item.isDirectory()) copiarPasta(o, d, transformar);
    else fs.writeFileSync(d, transformar(path.relative(RAIZ, o).replace(/\\/g, "/"), fs.readFileSync(o)));
  }
}

function transformarArquivo(relativo, conteudo) {
  if (relativo === "js/firebase-config.js") return prefixarConfigJs(conteudo.toString("utf8"));
  if (relativo === "levantamento/js/modelo.js") return prefixarModeloJs(conteudo.toString("utf8"));
  if (relativo.endsWith(".html")) return colocarFaixa(conteudo.toString("utf8"));
  return conteudo;
}

export function gerarTudo() {
  const ler = (r) => fs.readFileSync(path.join(RAIZ, r), "utf8");
  fs.writeFileSync(path.join(RAIZ, "firestore.rules"), gerarRegras(ler("regras/producao.rules"), ler("regras/desenvolvimento.rules")));
  fs.writeFileSync(path.join(RAIZ, "firestore.indexes.json"), JSON.stringify(prefixarIndices(JSON.parse(ler("regras/indices.json"))), null, 2) + "\n");

  fs.rmSync(SITE, { recursive: true, force: true });
  fs.mkdirSync(SITE, { recursive: true });
  for (const nome of fs.readdirSync(RAIZ)) {
    if (nome.endsWith(".html")) fs.writeFileSync(path.join(SITE, nome), transformarArquivo(nome, fs.readFileSync(path.join(RAIZ, nome))));
  }
  for (const pasta of ["css", "js", "levantamento"]) {
    if (fs.existsSync(path.join(RAIZ, pasta))) copiarPasta(path.join(RAIZ, pasta), path.join(SITE, pasta), transformarArquivo);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  gerarTudo();
  console.log("Gerados: firestore.rules, firestore.indexes.json e ambiente-teste/site/");
}
