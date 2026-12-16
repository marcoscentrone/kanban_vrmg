// Regras GERADAS (firestore.rules = producao + bloco de teste): o ambiente de
// teste funciona e NAO enxerga nem mexe na producao, mesmo para quem e admin
// so no cadastro de teste.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import firebase from "firebase/compat/app";
import "firebase/compat/firestore";
import { D, iniciarAmbiente, semearDocs, como as comoEm, projetoBase } from "./ambiente.mjs";
import { negouPeloLimite } from "./veredito.mjs";

const FV = firebase.firestore.FieldValue;
const T = "teste_";
const PROJ = "levantamento/dados/projetos";
const TPROJ = "teste_levantamento/dados/teste_projetos";
let env;
const como = (nome) => comoEm(env, nome);

before(async () => { env = await iniciarAmbiente({ arquivo: "firestore.rules", projectId: "demo-kanban-gerado" }); });
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  const acesso = (email, d) => ({ email: email + D, ...d });
  await semearDocs(env, {
    // Producao: ana e beto comuns da MIGRACAO.
    [`kanban_acessos/ana${D}`]: acesso("ana", { admin: false, supervisor: false, departamentos: ["MIGRACAO"] }),
    [`kanban_acessos/beto${D}`]: acesso("beto", { admin: false, supervisor: false, departamentos: ["MIGRACAO"] }),
    // Teste: ana e ADMIN so aqui.
    [`${T}kanban_acessos/ana${D}`]: acesso("ana", { admin: true, supervisor: false, departamentos: [] }),
    [`${T}kanban_acessos/beto${D}`]: acesso("beto", { admin: false, supervisor: false, departamentos: ["MIGRACAO"] }),

    [`${PROJ}/p1`]: projetoBase({ responsavelEmail: "beto" + D, criadoPor: "beto" + D, kanbanCardId: "k1" }),
    [`${PROJ}/p1/atividades/a1`]: { projetoId: "p1", descricao: "Produtos", situacao: 0, ordem: 0 },
    "kanban_cards/k1": { titulo: "Migração - X", departamento: "MIGRACAO", responsavelEmail: "beto" + D, criadoPor: "beto" + D, levantamentoId: "p1" },

    [`${TPROJ}/tp1`]: projetoBase({ responsavelEmail: "beto" + D, criadoPor: "beto" + D, kanbanCardId: "tk1" }),
    [`${TPROJ}/tp1/${T}atividades/a1`]: { projetoId: "tp1", descricao: "Produtos", situacao: 0, ordem: 0 },
    [`${T}kanban_cards/tk1`]: { titulo: "Migração - X", departamento: "MIGRACAO", responsavelEmail: "beto" + D, criadoPor: "beto" + D, levantamentoId: "tp1" }
  });
});

const caso = (descricao, deve, fn) =>
  test(`${deve ? "PERMITE" : "NEGA"} ${descricao}`, async () => {
    if (deve) { await assertSucceeds(fn()); return; }
    const erro = await assertFails(fn());
    assert.equal(negouPeloLimite(erro.message), false, `negou pelo limite de expressoes: ${erro.message}`);
  });

// ---- O teste funciona ----
caso("admin do teste le projeto de teste", true, () => como("ana").doc(`${TPROJ}/tp1`).get());
caso("admin do teste le card de teste", true, () => como("ana").doc(`${T}kanban_cards/tk1`).get());
caso("admin do teste faz relatorio entre projetos de teste", true, () => como("ana").collectionGroup(`${T}atividades`).where("situacao", "==", 0).get());
caso("admin do teste cadastra pessoa no teste", true, () => como("ana").doc(`${T}kanban_acessos/novo${D}`).set({ email: "novo" + D, admin: false, supervisor: false, departamentos: ["MIGRACAO"] }));
caso("beto cria projeto + card no teste", true, () => {
  const db = como("beto");
  const pref = db.collection(TPROJ).doc();
  const cref = db.collection(`${T}kanban_cards`).doc();
  const b = db.batch();
  b.set(pref, projetoBase({ responsavelEmail: "beto" + D, criadoPor: "beto" + D, kanbanCardId: cref.id, dataCadastro: FV.serverTimestamp() }));
  b.set(cref, { titulo: "Migração - X", departamento: "MIGRACAO", responsavelEmail: "beto" + D, criadoPor: "beto" + D, levantamentoId: pref.id });
  return b.commit();
});

// ---- O teste nao alcanca a producao ----
caso("admin do teste NAO le projeto de producao", false, () => como("ana").doc(`${PROJ}/p1`).get());
caso("admin do teste NAO le card de producao", false, () => como("ana").doc("kanban_cards/k1").get());
caso("admin do teste NAO faz relatorio da producao", false, () => como("ana").collectionGroup("atividades").where("situacao", "==", 0).get());
caso("admin do teste NAO cadastra pessoa na producao", false, () => como("ana").doc(`kanban_acessos/novo${D}`).set({ email: "novo" + D, admin: false, supervisor: false, departamentos: ["MIGRACAO"] }));
caso("admin do teste NAO se faz admin na producao", false, () => como("ana").doc(`kanban_acessos/ana${D}`).update({ admin: true }));
caso("projeto de teste NAO liga a card de producao", false, () => {
  const db = como("beto");
  const pref = db.collection(TPROJ).doc();
  const cref = db.collection("kanban_cards").doc();
  const b = db.batch();
  b.set(pref, projetoBase({ responsavelEmail: "beto" + D, criadoPor: "beto" + D, kanbanCardId: cref.id, dataCadastro: FV.serverTimestamp() }));
  b.set(cref, { titulo: "Migração - X", departamento: "MIGRACAO", responsavelEmail: "beto" + D, criadoPor: "beto" + D, levantamentoId: pref.id });
  return b.commit();
});

// ---- A producao continua igual ----
caso("producao: beto le o proprio projeto", true, () => como("beto").doc(`${PROJ}/p1`).get());
caso("producao: beto le o proprio card", true, () => como("beto").doc("kanban_cards/k1").get());
caso("producao: ana (comum la) nao le projeto do beto", false, () => como("ana").doc(`${PROJ}/p1`).get());
