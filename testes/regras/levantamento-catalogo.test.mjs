// Regra R1 (aprovada pelo Marcos em 21/12/2026): catalogo num documento so.
// Le: quem entra no Levantamento. Grava: supervisao da MIGRACAO e admin.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import firebase from "firebase/compat/app";
import "firebase/compat/firestore";
import { negouPeloLimite } from "./veredito.mjs";
import { iniciarAmbiente, semearAcessos, semearDocs, como as comoEm, ACESSOS_LEV } from "./ambiente.mjs";

const FV = firebase.firestore.FieldValue;
const C = "levantamento/dados/catalogoPronto";
let env;
const como = (nome) => comoEm(env, nome);
const pronto = (extra) => ({ itens: [{ id: "7", descricao: "Produtos", subitens: [] }], atualizadoEm: FV.serverTimestamp(), ...extra });

before(async () => { env = await iniciarAmbiente(); });
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await semearAcessos(env, ACESSOS_LEV);
  await semearDocs(env, { [`${C}/atual`]: { itens: [], atualizadoEm: new Date() } });
});

const caso = (descricao, deve, fn) =>
  test(`${deve ? "PERMITE" : "NEGA"} ${descricao}`, async () => {
    if (deve) { await assertSucceeds(fn()); return; }
    const erro = await assertFails(fn());
    assert.equal(negouPeloLimite(erro.message), false, erro.message);
  });

caso("ana (MIGRACAO) le o catalogo pronto", true, () => como("ana").doc(`${C}/atual`).get());
caso("admin le o catalogo pronto", true, () => como("admin").doc(`${C}/atual`).get());
caso("carla (COMERCIAL) nao le o catalogo pronto", false, () => como("carla").doc(`${C}/atual`).get());
caso("pendente nao le o catalogo pronto", false, () => como("pend").doc(`${C}/atual`).get());
caso("supervisor da MIGRACAO grava o catalogo pronto", true, () => como("sup").doc(`${C}/atual`).set(pronto()));
caso("admin grava o catalogo pronto", true, () => como("admin").doc(`${C}/atual`).set(pronto()));
caso("ana (comum da MIGRACAO) grava o catalogo pronto", true, () => como("ana").doc(`${C}/atual`).set(pronto()));
caso("carla (COMERCIAL) nao grava o catalogo pronto", false, () => como("carla").doc(`${C}/atual`).set(pronto()));
caso("ana (comum da MIGRACAO) nao exclui o catalogo pronto", false, () => como("ana").doc(`${C}/atual`).delete());
caso("supervisor de outro departamento nao grava", false, () => como("supcom").doc(`${C}/atual`).set(pronto()));
caso("supervisor nao grava outro documento", false, () => como("sup").doc(`${C}/outro`).set(pronto()));
caso("supervisor nao grava campo a mais", false, () => como("sup").doc(`${C}/atual`).set(pronto({ extra: 1 })));
caso("supervisor nao grava itens fora de lista", false, () => como("sup").doc(`${C}/atual`).set(pronto({ itens: "x" })));
caso("supervisor nao grava data inventada", false, () => como("sup").doc(`${C}/atual`).set(pronto({ atualizadoEm: new Date("2020-01-01") })));
caso("ana nao apaga o catalogo pronto", false, () => como("ana").doc(`${C}/atual`).delete());
