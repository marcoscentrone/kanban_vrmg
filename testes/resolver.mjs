// Carregado com `node --import`: quando um pacote (ex.: "firebase/compat/app") nao e
// achado a partir do repositorio, procura na pasta de dependencias local (ver ferramentas.mjs).
import path from "node:path";
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { PASTA_DEPS } from "./ferramentas.mjs";

const BASE = pathToFileURL(path.join(PASTA_DEPS, "package.json")).href;
const ehPacote = (s) => !s.startsWith(".") && !s.startsWith("/") && !s.includes(":");

registerHooks({
  resolve(especificador, contexto, proximo) {
    try {
      return proximo(especificador, contexto);
    } catch (e) {
      if (e?.code !== "ERR_MODULE_NOT_FOUND" || !ehPacote(especificador)) throw e;
      return proximo(especificador, { ...contexto, parentURL: BASE });
    }
  }
});
