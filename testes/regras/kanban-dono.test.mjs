// Regra R2 (aprovada pelo Marcos em 21/12/2026): ninguem troca o dono do card
// (criadoPor), so a conta de dono do sistema. A R2 so existe nas regras novas
// (regras/desenvolvimento.rules); vai para a producao na efetivacao. Por isso
// fica fora de kanban-acessos.test.mjs, que o publicar:teste roda tambem contra
// a parte de producao do firestore.rules gerado.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { negouPeloLimite } from "./veredito.mjs";
import firebase from "firebase/compat/app";
import "firebase/compat/firestore";
import { D, iniciarAmbiente, semearAcessos, semearDocs, como as comoEm } from "./ambiente.mjs";

const FV = firebase.firestore.FieldValue;
let env;
const como = (nome) => comoEm(env, nome);

before(async () => { env = await iniciarAmbiente(); });
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await semearAcessos(env, {
    ["admin" + D]: { admin: true, supervisor: false, departamentos: [] },
    ["sup" + D]: { admin: false, supervisor: true, departamentos: ["MIGRACAO"] },
    ["comum" + D]: { admin: false, supervisor: false, departamentos: ["MIGRACAO"] }
  });
  await semearDocs(env, {
    "kanban_cards/c1": { titulo: "A", departamento: "MIGRACAO", responsavelEmail: "comum" + D, criadoPor: "sup" + D }
  });
});

const caso = (descricao, deve, fn) =>
  test(`${deve ? "PERMITE" : "NEGA"} ${descricao}`, async () => {
    if (deve) { await assertSucceeds(fn()); return; }
    const erro = await assertFails(fn());
    assert.equal(negouPeloLimite(erro.message), false, `negou pelo limite de expressoes, nao pela regra: ${erro.message}`);
  });

caso("comum responsavel nao troca o dono do card", false, () => como("comum").doc("kanban_cards/c1").update({ criadoPor: "comum" + D }));
caso("supervisor nao troca o dono do card", false, () => como("sup").doc("kanban_cards/c1").update({ criadoPor: "sup2" + D }));
caso("admin nao troca o dono do card", false, () => como("admin").doc("kanban_cards/c1").update({ criadoPor: "admin" + D }));
caso("dono do sistema troca o dono do card", true, () => como("marcos.centrone").doc("kanban_cards/c1").update({ criadoPor: "admin" + D }));
caso("admin edita o card sem mexer no dono", true, () => como("admin").doc("kanban_cards/c1").update({ titulo: "Novo" }));
caso("comum nao apaga o dono do card", false, () => como("comum").doc("kanban_cards/c1").update({ criadoPor: FV.delete() }));
