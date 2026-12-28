// Lista de pre-carga (<link rel="modulepreload">) de cada pagina: os modulos que
// a pagina importa (direto ou por tabela, so import estatico) e os do Firebase.
// Assim o navegador baixa todos juntos, em vez de descobrir um nivel por vez.
// Conferido por preload.test.mjs. Para regravar as paginas:
//   node testes/ambiente-teste/preload.mjs --gravar
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const PAGINAS = [
  "index.html", "admin.html", "relatorio.html", "auditoria.html",
  "levantamento/index.html", "levantamento/gestao.html", "levantamento/projeto.html",
  "levantamento/sistemas.html", "levantamento/itens.html", "levantamento/checklist.html"
];
const INICIO = "<!-- modulepreload: gerado por testes/ambiente-teste/preload.mjs -->";
const FIM = "<!-- /modulepreload -->";

const semComentarios = (js) => js.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
// Imports estaticos: `import ... from "x"`, `export ... from "x"` e `import "x"`.
const importsDe = (js) => [...semComentarios(js).matchAll(/(?:^|[;\s])(?:import|export)\s*(?:[\w*{}\s,$]+?\s*from\s*)?["']([^"']+)["']/g)]
  .map((m) => m[1]);

const entradasDe = (html) => [...html.matchAll(/<script type="module" src="([^"]+)"/g)].map((m) => m[1]);
export const linksDe = (html) => [...html.matchAll(/<link rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]);

// Hrefs (relativos a pagina) que ela precisa pre-carregar, em ordem fixa.
export function modulosDaPagina(pagina) {
  const dirPagina = path.dirname(path.join(RAIZ, pagina));
  const html = fs.readFileSync(path.join(RAIZ, pagina), "utf8");
  const entradas = entradasDe(html).map((s) => path.resolve(dirPagina, s));
  const vistos = new Set(entradas);
  const externos = new Set();
  const fila = [...entradas];
  while (fila.length) {
    const arq = fila.shift();
    for (const spec of importsDe(fs.readFileSync(arq, "utf8"))) {
      if (/^https?:/.test(spec)) { externos.add(spec); continue; }
      const alvo = path.resolve(path.dirname(arq), spec);
      if (!vistos.has(alvo)) { vistos.add(alvo); fila.push(alvo); }
    }
  }
  const locais = [...vistos].filter((a) => !entradas.includes(a))
    .map((a) => path.relative(dirPagina, a).split(path.sep).join("/"))
    .sort();
  return [...[...externos].sort(), ...locais];
}

function gravar() {
  for (const pagina of PAGINAS) {
    const arq = path.join(RAIZ, pagina);
    let html = fs.readFileSync(arq, "utf8");
    const nl = html.includes("\r\n") ? "\r\n" : "\n";
    const bloco = [INICIO, ...modulosDaPagina(pagina).map((h) => `<link rel="modulepreload" href="${h}">`), FIM].join(nl);
    html = html.includes(INICIO)
      ? html.replace(new RegExp(`${INICIO}[\\s\\S]*?${FIM}`), bloco)
      : html.replace("</head>", `${bloco}${nl}</head>`);
    fs.writeFileSync(arq, html);
    console.log(pagina, modulosDaPagina(pagina).length);
  }
}

if (process.argv.includes("--gravar")) gravar();
