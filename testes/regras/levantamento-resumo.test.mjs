// Regras do resumo por CNPJ (levantamento/dados/resumosCnpj/{projetoId}).
import { test, before, after, beforeEach } from "node:test";
import { assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { D, iniciarAmbiente, semearAcessos, semearDocs, como as comoEm, ACESSOS_LEV, projetoBase } from "./ambiente.mjs";
import { resumoDoProjeto } from "../../levantamento/js/resumo.js";

const PROJ = "levantamento/dados/projetos";
const RES = "levantamento/dados/resumosCnpj";
const PB = projetoBase({ responsavelEmail: "beto" + D, responsavelNome: "Beto" });
const P0 = projetoBase({ responsavelEmail: "", situacao: 0, kanbanCardId: "" });
let env;
const como = (nome) => comoEm(env, nome);
before(async () => { env = await iniciarAmbiente(); });
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await semearAcessos(env, ACESSOS_LEV);
  await semearDocs(env, {
    [`${PROJ}/pb`]: PB, [`${PROJ}/p0`]: P0,
    [`${RES}/pb`]: resumoDoProjeto(PB),
    [`${RES}/orfao`]: resumoDoProjeto(PB)
  });
});
const caso = (desc, deve, fn) => test(`${deve ? "PERMITE" : "NEGA"} ${desc}`, () => (deve ? assertSucceeds : assertFails)(fn()));
const consulta = (nome) => como(nome).collection(RES).where("cnpj", "==", PB.cnpj).get();

caso("ana acha pelo CNPJ o projeto que esta com o beto", true, () => consulta("ana"));
caso("ana continua sem ler a ficha do projeto do beto", false, () => como("ana").doc(`${PROJ}/pb`).get());
caso("admin consulta o resumo", true, () => consulta("admin"));
caso("carla (COMERCIAL) consulta o resumo", false, () => consulta("carla"));
caso("beto grava o resumo igual ao projeto", true, () => como("beto").doc(`${RES}/pb`).set(resumoDoProjeto(PB)));
caso("sup cria o resumo de projeto sem responsavelNome", true, () => como("sup").doc(`${RES}/p0`).set(resumoDoProjeto(P0)));
for (const [campo, valor] of [["razaoSocial", "FALSO"], ["cnpj", "00000000000191"], ["responsavelNome", "Ana"], ["situacao", 2]]) {
  caso(`beto grava o resumo com ${campo} diferente do projeto`, false, () => como("beto").doc(`${RES}/pb`).set({ ...resumoDoProjeto(PB), [campo]: valor }));
}
caso("resumo com campo a mais", false, () => como("beto").doc(`${RES}/pb`).set({ ...resumoDoProjeto(PB), observacao: "x" }));
caso("resumo sem um campo", false, () => como("beto").doc(`${RES}/pb`).set({ cnpj: PB.cnpj }));
caso("resumo de projeto que nao existe", false, () => como("sup").doc(`${RES}/nao`).set(resumoDoProjeto(PB)));
caso("carla grava resumo", false, () => como("carla").doc(`${RES}/pb`).set(resumoDoProjeto(PB)));
caso("sup apaga o resumo orfao", true, () => como("sup").doc(`${RES}/orfao`).delete());
caso("sup apaga o resumo de projeto que existe", false, () => como("sup").doc(`${RES}/pb`).delete());
