// Instala as dependencias dos testes fora do Google Drive (ver ferramentas.mjs).
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { PASTA_DEPS, DEPENDENCIAS } from "./ferramentas.mjs";

fs.mkdirSync(PASTA_DEPS, { recursive: true });
fs.writeFileSync(path.join(PASTA_DEPS, "package.json"),
  JSON.stringify({ name: "kanban-testes-deps", private: true, dependencies: DEPENDENCIAS }, null, 2));
console.log(`Instalando em ${PASTA_DEPS} ...`);
const r = spawnSync("npm install --no-audit --no-fund", { cwd: PASTA_DEPS, shell: true, stdio: "inherit" });
process.exit(r.status ?? 1);
