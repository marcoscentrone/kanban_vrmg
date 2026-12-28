// Checklist da migracao (aprovado pelo Marcos em 28/12/2026): cadastro num
// documento so, que quem e da MIGRACAO edita, e a resposta de cada tarefa
// dentro do projeto, que quem edita o projeto marca.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { negouPeloLimite } from "./veredito.mjs";
import firebase from "firebase/compat/app";
import "firebase/compat/firestore";
import { D, iniciarAmbiente, semearAcessos, semearDocs, como as comoEm, ACESSOS_LEV, projetoBase } from "./ambiente.mjs";
import { CHECKLIST_INICIAL } from "../../levantamento/js/checklist-padrao.js";

const FV = firebase.firestore.FieldValue;
const R = "levantamento/dados";
const PROJ = `${R}/projetos`;
const CAD = `${R}/checklist/atual`;
let env;
const como = (nome) => comoEm(env, nome);

before(async () => { env = await iniciarAmbiente(); });
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await semearAcessos(env, ACESSOS_LEV);
  await semearDocs(env, {
    [`${PROJ}/p1`]: projetoBase({ responsavelEmail: "ana" + D, criadoPor: "sup" + D, kanbanCardId: "k1" }),
    [`${R}/checklist/existente`]: { etapas: [] },
    [`${PROJ}/p1/checklist/t02`]: { projetoId: "p1", etapa: "E", descricao: "B", feito: true, data: "2026-12-28", observacao: "" }
  });
});

const caso = (descricao, deve, fn) =>
  test(`${deve ? "PERMITE" : "NEGA"} ${descricao}`, async () => {
    if (deve) { await assertSucceeds(fn()); return; }
    const erro = await assertFails(fn());
    assert.equal(negouPeloLimite(erro.message), false, erro.message);
  });

const cadastro = (extra) => ({ ...structuredClone(CHECKLIST_INICIAL), atualizadoEm: FV.serverTimestamp(), ...extra });

// ---- Cadastro ----
for (const quem of ["ana", "beto", "sup", "admin"]) {
  caso(`${quem} grava o cadastro do checklist`, true, () => como(quem).doc(CAD).set(cadastro()));
}
caso("carla (COMERCIAL) grava o cadastro", false, () => como("carla").doc(CAD).set(cadastro()));
caso("ana grava o cadastro com outro id", false, () => como("ana").doc(`${R}/checklist/outro`).set(cadastro()));
caso("ana grava o cadastro com campo a mais", false, () => como("ana").doc(CAD).set(cadastro({ dono: "ana" })));
caso("ana grava etapas que nao sao lista", false, () => como("ana").doc(CAD).set(cadastro({ etapas: "x" })));
caso("ana grava mais de 30 etapas", false, () => como("ana").doc(CAD).set(cadastro({
  etapas: Array.from({ length: 31 }, (_, i) => ({ id: "e" + i, nome: "E", tarefas: [] }))
})));
caso("ana grava o cadastro com data que nao e a do servidor", false, () =>
  como("ana").doc(CAD).set(cadastro({ atualizadoEm: new Date(2026, 0, 1) })));
caso("ana le o cadastro", true, () => como("ana").doc(`${R}/checklist/existente`).get());
caso("carla le o cadastro", false, () => como("carla").doc(`${R}/checklist/existente`).get());
caso("ana apaga o cadastro", false, () => como("ana").doc(`${R}/checklist/existente`).delete());
caso("sup apaga o cadastro", true, () => como("sup").doc(`${R}/checklist/existente`).delete());

// ---- Resposta no projeto ----
const resposta = (extra) => ({
  projetoId: "p1", etapa: "Após Importar | Antes de Validar", descricao: "Verificar [EANS DUPLICADOS]",
  feito: true, data: "2026-12-28", observacao: "", atualizadoEm: FV.serverTimestamp(), ...extra
});
const T = `${PROJ}/p1/checklist/t03`;

caso("ana (responsavel) marca uma tarefa", true, () => como("ana").doc(T).set(resposta()));
caso("ana marca com data e observacao vazias", true, () => como("ana").doc(T).set(resposta({ feito: false, data: "" })));
caso("beto (nao e o responsavel) marca uma tarefa", false, () => como("beto").doc(T).set(resposta()));
caso("sup marca uma tarefa", true, () => como("sup").doc(T).set(resposta()));
caso("carla marca uma tarefa", false, () => como("carla").doc(T).set(resposta()));
caso("ana marca com projetoId de outro projeto", false, () => como("ana").doc(T).set(resposta({ projetoId: "p2" })));
caso("ana marca com descricao vazia", false, () => como("ana").doc(T).set(resposta({ descricao: "" })));
caso("ana marca com data fora do formato", false, () => como("ana").doc(T).set(resposta({ data: "28/12/2026" })));
caso("ana marca com observacao de 5001", false, () => como("ana").doc(T).set(resposta({ observacao: "x".repeat(5001) })));
caso("ana marca com feito que nao e sim/nao", false, () => como("ana").doc(T).set(resposta({ feito: "SIM" })));
caso("ana marca com campo a mais", false, () => como("ana").doc(T).set(resposta({ quem: "ana" })));
caso("ana marca sem etapa", false, () => {
  const r = resposta(); delete r.etapa;
  return como("ana").doc(T).set(r);
});
caso("ana le a resposta", true, () => como("ana").doc(`${PROJ}/p1/checklist/t02`).get());
caso("ana le as respostas do projeto", true, () => como("ana").collection(`${PROJ}/p1/checklist`).get());
caso("beto le a resposta", false, () => como("beto").doc(`${PROJ}/p1/checklist/t02`).get());
caso("ana apaga a resposta", true, () => como("ana").doc(`${PROJ}/p1/checklist/t02`).delete());
caso("carla apaga a resposta", false, () => como("carla").doc(`${PROJ}/p1/checklist/t02`).delete());
