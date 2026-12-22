// Conta os documentos lidos ao abrir cada tela (Firebase falso, dados
// ficticios). Uso: node testes/leituras/medir.mjs [--gravar antes|depois]
// O resultado com --gravar vai para docs/leituras.md.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { gerarDados, VOLUME } from "./dados.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const EDGE = ["C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe"].find(fs.existsSync);
const PORTA = 8124;

// [nome, pagina, usuario, cliques depois de abrir (seletores, separados por |),
//  texto que tem de aparecer na tela (senao vira aviso)]
const TELAS = [
  ["Quadro (supervisor)", "index.html", "sup"],
  ["Quadro (comum)", "index.html", "ana"],
  ["Configuração (admin)", "admin.html", "admin"],
  ["Configuração (supervisor)", "admin.html", "sup"],
  ["Relatório (supervisor)", "relatorio.html", "sup"],
  ["Auditoria (admin)", "auditoria.html", "admin"],
  ["Auditoria, Carregar mais (admin)", "auditoria.html", "admin", "#carregarMais"],
  ["Relatório, mais antigas (supervisor)", "relatorio.html", "sup", "#arquivoMais"],
  ["Projetos, início (comum)", "levantamento/index.html", "ana"],
  ["Configurações › Projetos (supervisor, 1ª vez no dia)", "levantamento/gestao.html", "sup"],
  ["Configurações › Projetos (supervisor, outras vezes)", "levantamento/gestao.html?ls=" + encodeURIComponent('{"lev-resumos-conferidos":"hoje"}'), "sup"],
  ["Projeto, aberto (supervisor)", "levantamento/projeto.html?id=pr6", "sup"],
  ["Projeto, aba Itens (supervisor)", "levantamento/projeto.html?id=pr6", "sup", "[data-aba=itens]", "Virar sistema novo"],
  // Finalizar sem abrir a aba Itens: as pendencias dos itens tem de aparecer.
  ["Projeto, Finalizar sem abrir Itens (supervisor)", "levantamento/projeto.html?id=pr6", "sup", "#finalizarBtn", "ITEM 00: falta migrar, validar, atualizar"],
  ["Sistemas (supervisor)", "levantamento/sistemas.html", "sup"],
  ["Itens e Subitens (supervisor)", "levantamento/itens.html", "sup"]
];

const dados = JSON.stringify(gerarDados());
const falso = fs.readFileSync(path.join(RAIZ, "testes/leituras/firebase-falso.js"));
const resultados = {};
const TIPOS = { ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html; charset=utf-8", ".css": "text/css" };

// Roda antes do CSP da pagina (o <meta> so vale para o que vem depois dele).
const espiao = `<script>
addEventListener("error", (e) => (window.__erros = [...(window.__erros || []), String(e.message)]));
addEventListener("unhandledrejection", (e) => (window.__erros = [...(window.__erros || []), String(e.reason && e.reason.message || e.reason)]));
window.confirm = () => true; window.alert = () => {};
const P = new URLSearchParams(location.search);
for (const [k, v] of Object.entries(JSON.parse(P.get("ls") || "{}"))) localStorage.setItem(k, v === "hoje" ? new Date().toLocaleDateString("sv") : v);
// Clica em cada seletor assim que ele aparece na tela; envia o resultado 2 s depois.
const fila = (P.get("c") || "").split("|").filter(Boolean);
const enviar = () => fetch("/fim/" + P.get("n"), { method: "POST", body: JSON.stringify({ leituras: window.__leituras || {}, escritas: (window.__escritas || []).length, erros: window.__erros || [], texto: document.body.innerText, status: document.getElementById("statusLine")?.textContent || "" }) });
const clicar = () => {
  if (!fila.length) return setTimeout(enviar, 2000);
  const el = document.querySelector(fila[0]);
  if (el && el.offsetParent && !el.disabled) { fila.shift(); el.click(); }
  setTimeout(clicar, 300);
};
setTimeout(clicar, 1000);
</script>`;

const servidor = http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  if (url.startsWith("/fim/")) {
    let corpo = ""; req.on("data", (x) => (corpo += x));
    req.on("end", () => { resultados[url.slice(5)] = JSON.parse(corpo); res.end(); });
    return;
  }
  if (url === "/dados.json") { res.setHeader("content-type", "application/json"); return res.end(dados); }
  if (url === "/fb.js") { res.setHeader("content-type", "text/javascript"); return res.end(falso); }
  const arquivo = path.join(RAIZ, url.endsWith("/") ? url + "index.html" : url);
  if (!arquivo.startsWith(RAIZ) || !fs.existsSync(arquivo)) { res.statusCode = 404; return res.end(); }
  let corpo = fs.readFileSync(arquivo);
  const tipo = TIPOS[path.extname(arquivo)];
  if (tipo) {
    corpo = corpo.toString("utf8").replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[^"']*/g, "/fb.js");
    if (arquivo.endsWith(".html")) corpo = corpo.replace("<head>", "<head>" + espiao);
    res.setHeader("content-type", tipo);
  }
  res.end(corpo);
});

function abrir(i, [, pagina, u, cliques]) {
  const sep = pagina.includes("?") ? "&" : "?";
  const url = `http://127.0.0.1:${PORTA}/${pagina}${sep}u=${u}&n=${i}${cliques ? "&c=" + encodeURIComponent(cliques) : ""}`;
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), "leituras-"));
  const p = spawn(EDGE, ["--headless", "--disable-gpu", "--no-first-run", `--user-data-dir=${perfil}`, "--virtual-time-budget=8000", "--dump-dom", url], { stdio: "ignore" });
  return { p, perfil };
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));
// --so <trecho do nome>: mede so essas telas. --texto: mostra o texto da tela.
const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] || "" : null; };
const SO = arg("--so");
if (SO) TELAS.splice(0, TELAS.length, ...TELAS.filter((t) => t[0].includes(SO)));

async function medir() {
  if (!EDGE) throw new Error("Microsoft Edge nao encontrado.");
  await new Promise((r) => servidor.listen(PORTA, "127.0.0.1", r));
  const abertos = [];
  for (let i = 0; i < TELAS.length; i += 6) {
    const lote = TELAS.slice(i, i + 6).map((t, j) => abrir(i + j, t));
    abertos.push(...lote);
    for (let s = 0; s < 60 && TELAS.slice(i, i + 6).some((_, j) => !resultados[i + j]); s++) await esperar(500);
  }
  servidor.close();
  for (const { p, perfil } of abertos) { try { p.kill(); } catch {} try { fs.rmSync(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch {} }
  return TELAS.map((t, i) => ({ tela: t[0], esperado: t[4], ...(resultados[i] || { leituras: {}, erros: ["sem resposta"] }) }));
}

const total = (r) => Object.values(r.leituras).reduce((a, b) => a + b, 0);
function tabela(lista) {
  return ["| Tela | Leituras | Maiores | Avisos |", "|---|---:|---|---|", ...lista.map((r) => {
    const maiores = Object.entries(r.leituras).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c, n]) => `${c} ${n}`).join(", ");
    const faltou = r.esperado && !(r.texto || "").includes(r.esperado) ? `faltou na tela: ${r.esperado}` : "";
    const avisos = [...r.erros, /n[aã]o foi poss[ií]vel/i.test(r.status) ? r.status : "", faltou].filter(Boolean).join("; ").slice(0, 120);
    return `| ${r.tela} | ${total(r)} | ${maiores} | ${avisos} |`;
  })].join("\n");
}

const lista = await medir();
const texto = tabela(lista);
console.log(texto);
if (process.argv.includes("--texto")) for (const r of lista) console.log(`\n### ${r.tela}\n${(r.texto || "").replace(/\n{2,}/g, "\n").slice(0, 4000)}`);
const i = process.argv.indexOf("--gravar");
if (i > 0) {
  const qual = process.argv[i + 1];
  const arq = path.join(RAIZ, "docs/leituras.md");
  let doc = fs.existsSync(arq) ? fs.readFileSync(arq, "utf8") : "# Leituras por abertura de tela\n\n"
    + "Medidas com `node testes/leituras/medir.mjs`: Firebase falso e dados fictícios. São estimativas, não o volume do site no ar.\n\n"
    + "Dados usados: " + Object.entries(VOLUME).map(([k, v]) => `${k} ${v}`).join(", ") + ".\n";
  doc = doc.replace(new RegExp(`\\n## ${qual}\\n[\\s\\S]*?(?=\\n## |$)`), "");
  fs.writeFileSync(arq, `${doc.trimEnd()}\n\n## ${qual}\n\n${texto}\n`);
  console.log(`gravado em docs/leituras.md (${qual})`);
}
