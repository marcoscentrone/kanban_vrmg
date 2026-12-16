// Onde ficam as ferramentas dos testes: fora do Google Drive, na maquina local.
// (O Drive nao aguenta os milhares de arquivos do node_modules.)
import path from "node:path";

export const PASTA = process.env.KANBAN_FERRAMENTAS
  || path.join(process.env.LOCALAPPDATA || path.join(process.env.HOME || "", ".local"), "kanban-ferramentas");
export const PASTA_DEPS = path.join(PASTA, "deps");
export const PASTA_JDK = process.env.JDK21_HOME || path.join(PASTA, "jdk-21");

// Dependencias dos testes das regras.
export const DEPENDENCIAS = {
  "@firebase/rules-unit-testing": "^6.0.0",
  "firebase": "^13.5.1"
};
