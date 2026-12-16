// Roda os testes das regras no emulador do Firestore (projeto demo, nada vai para a nuvem).
// O emulador precisa de Java 21. Usa um JDK portatil, colocado no PATH so deste processo:
// o Java instalado na maquina (Java 8) nao e tocado.
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { PASTA_JDK, PASTA_DEPS } from "./ferramentas.mjs";

const java = path.join(PASTA_JDK, "bin", process.platform === "win32" ? "java.exe" : "java");
if (!fs.existsSync(java)) {
  console.error(`JDK 21 não encontrado em ${PASTA_JDK}. Baixe o zip do Temurin 21 (https://adoptium.net) e descompacte nessa pasta. Não instale Java na máquina.`);
  process.exit(1);
}
if (!fs.existsSync(path.join(PASTA_DEPS, "node_modules", "@firebase", "rules-unit-testing"))) {
  console.error(`Dependências dos testes não encontradas em ${PASTA_DEPS}. Rode: npm run instalar:testes`);
  process.exit(1);
}

const arquivos = process.argv.length > 2 ? process.argv.slice(2).join(" ") : "testes/regras/*.test.mjs";
const comando = `firebase emulators:exec --project demo-kanban --only firestore "node --import ./testes/resolver.mjs --test --test-concurrency=1 ${arquivos}"`;
const r = spawnSync(comando, {
  shell: true,
  stdio: "inherit",
  env: { ...process.env, PATH: path.join(PASTA_JDK, "bin") + path.delimiter + process.env.PATH, JAVA_HOME: PASTA_JDK }
});
process.exit(r.status ?? 1);
