// Simulacao local do Levantamento: sobe o emulador do Firestore com as regras do
// repositorio, grava dados de exemplo e abre uma pagina para testar com varias
// pessoas. Nada vai para a nuvem. Rodar: npm run simulacao  (Ctrl+C encerra)
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import net from "node:net";
import { spawn, execSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PASTA_JDK } from "../ferramentas.mjs";
import { semear } from "./dados.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PORTA_EMULADOR = 8089;
const PORTA_PAGINA = 5055;
process.env.FIRESTORE_EMULATOR_HOST = `127.0.0.1:${PORTA_EMULADOR}`;

const java = path.join(PASTA_JDK, "bin", process.platform === "win32" ? "java.exe" : "java");
if (!fs.existsSync(java)) {
  console.error(`JDK 21 não encontrado em ${PASTA_JDK}. Veja o README (seção Testes).`);
  process.exit(1);
}

const portaAberta = (porta) => new Promise((ok) => {
  const s = net.connect(porta, "127.0.0.1", () => { s.end(); ok(true); });
  s.on("error", () => ok(false));
});

if (await portaAberta(PORTA_EMULADOR)) {
  console.error(`A porta ${PORTA_EMULADOR} já está em uso (outro emulador aberto?). Feche-o e rode de novo.`);
  process.exit(1);
}

console.log("Subindo o emulador do Firestore...");
const emulador = spawn("firebase emulators:start --only firestore --project demo-kanban", {
  cwd: RAIZ,
  shell: true,
  stdio: ["ignore", "ignore", "inherit"],
  env: { ...process.env, PATH: path.join(PASTA_JDK, "bin") + path.delimiter + process.env.PATH, JAVA_HOME: PASTA_JDK }
});

function encerrar() {
  try {
    if (process.platform === "win32") execSync(`taskkill /pid ${emulador.pid} /T /F`, { stdio: "ignore" });
    else emulador.kill("SIGINT");
  } catch { /* ja encerrado */ }
  process.exit(0);
}
process.on("SIGINT", encerrar);
process.on("SIGTERM", encerrar);

for (let i = 0; i < 90 && !(await portaAberta(PORTA_EMULADOR)); i++) await new Promise((r) => setTimeout(r, 1000));
if (!(await portaAberta(PORTA_EMULADOR))) { console.error("O emulador não subiu."); encerrar(); }

const regras = fs.readFileSync(path.join(RAIZ, "regras", "desenvolvimento.rules"), "utf8");
await semear(regras);
console.log("Dados de exemplo gravados.");

// Servidor da pagina: so a pasta da simulacao e o modulo do Levantamento.
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8" };
const LIBERADAS = [path.join(RAIZ, "testes", "simulacao"), path.join(RAIZ, "levantamento", "js")];
http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (req.method === "POST" && url.pathname === "/resetar") {
      await semear(regras);
      res.writeHead(200).end("ok");
      return;
    }
    const pedido = url.pathname === "/" ? "/testes/simulacao/index.html" : url.pathname;
    const arquivo = path.normalize(path.join(RAIZ, decodeURIComponent(pedido)));
    if (!LIBERADAS.some((p) => arquivo.startsWith(p + path.sep)) || !fs.existsSync(arquivo)) {
      res.writeHead(404).end("não encontrado");
      return;
    }
    res.writeHead(200, { "Content-Type": TIPOS[path.extname(arquivo)] || "application/octet-stream" });
    fs.createReadStream(arquivo).pipe(res);
  } catch (e) {
    res.writeHead(500).end(String(e));
  }
}).listen(PORTA_PAGINA, "127.0.0.1", () => {
  const url = `http://localhost:${PORTA_PAGINA}/`;
  console.log(`\nSimulação pronta: ${url}\nCtrl+C para encerrar.\n`);
  try { execSync(process.platform === "win32" ? `start "" "${url}"` : `xdg-open ${url}`, { stdio: "ignore", shell: true }); } catch { /* abre na mao */ }
});
