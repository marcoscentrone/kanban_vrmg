// Itens por sistema (aprovado pelo Marcos em 22/12/2026): o projeto guarda a
// propria lista (possui pode ficar vazio) e o sistema vira lista de marcar.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { negouPeloLimite } from "./veredito.mjs";
import { D, iniciarAmbiente, semearAcessos, semearDocs, como as comoEm, ACESSOS_LEV, projetoBase } from "./ambiente.mjs";

const R = "levantamento/dados";
const PROJ = `${R}/projetos`;
let env;
const como = (nome) => comoEm(env, nome);

before(async () => { env = await iniciarAmbiente(); });
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await semearAcessos(env, ACESSOS_LEV);
  await semearDocs(env, {
    [`${PROJ}/p1`]: projetoBase({ responsavelEmail: "ana" + D, criadoPor: "sup" + D, kanbanCardId: "k1" }),
    [`${R}/sistemas/s1`]: { nome: "SIAD" }
  });
});

const caso = (descricao, deve, fn) =>
  test(`${deve ? "PERMITE" : "NEGA"} ${descricao}`, async () => {
    if (deve) { await assertSucceeds(fn()); return; }
    const erro = await assertFails(fn());
    assert.equal(negouPeloLimite(erro.message), false, erro.message);
  });

const item = (extra) => ({
  projetoId: "p1", descricao: "PRODUTOS", temAtualizado: true,
  migrado: false, validado: false, atualizado: false, observacao: "", ...extra
});
const subitem = (id, extra) => ({ projetoId: "p1", itemId: "i1", descricao: "EAN " + id, ...extra });

// ---- Lista do projeto ----
caso("ana (responsavel) cria item sem possui, com descricao e temAtualizado", true, () =>
  como("ana").doc(`${PROJ}/p1/itens/i1`).set(item()));
caso("ana cria item com possui invalido", false, () =>
  como("ana").doc(`${PROJ}/p1/itens/i1`).set(item({ possui: 4 })));
caso("ana cria item com possui SIM", true, () =>
  como("ana").doc(`${PROJ}/p1/itens/i1`).set(item({ possui: 1 })));
caso("ana cria item com descricao que nao e texto", false, () =>
  como("ana").doc(`${PROJ}/p1/itens/i1`).set(item({ descricao: 5 })));
caso("ana cria item com temAtualizado que nao e sim/nao", false, () =>
  como("ana").doc(`${PROJ}/p1/itens/i1`).set(item({ temAtualizado: "sim" })));
caso("ana cria subitem sem possui, com descricao", true, () =>
  como("ana").doc(`${PROJ}/p1/subitens/s1`).set(subitem("s1")));
caso("ana cria subitem com campo a mais", false, () =>
  como("ana").doc(`${PROJ}/p1/subitens/s1`).set(subitem("s1", { atualizado: true })));
caso("beto (nao e o responsavel) cria item no projeto da ana", false, () =>
  como("beto").doc(`${PROJ}/p1/itens/i1`).set(item()));
caso("ana grava 1 item + 5 subitens num lote so", true, () => {
  const db = como("ana");
  const b = db.batch();
  b.set(db.doc(`${PROJ}/p1/itens/i1`), item());
  for (const id of ["s1", "s2", "s3", "s4", "s5"]) b.set(db.doc(`${PROJ}/p1/subitens/${id}`), subitem(id));
  return b.commit();
});

// ---- Sistemas ----
caso("sup grava sistema com a marca de padrao", true, () =>
  como("sup").doc(`${R}/sistemas/x`).set({ nome: "PADRÃO (sistema novo)", padrao: true }));
caso("sup grava sistema com padrao que nao e sim/nao", false, () =>
  como("sup").doc(`${R}/sistemas/x`).set({ nome: "X", padrao: "sim" }));
caso("ana grava sistema", false, () =>
  como("ana").doc(`${R}/sistemas/x`).set({ nome: "PADRÃO (sistema novo)", padrao: true }));
caso("sup marca item no sistema", true, () =>
  como("sup").doc(`${R}/sistemas/s1/padraoItens/i1`).set({}));
caso("sup marca item no sistema no formato antigo (possui e observacao)", false, () =>
  como("sup").doc(`${R}/sistemas/s1/padraoItens/i1`).set({ possui: 1, observacao: "" }));
caso("sup marca subitem no sistema", true, () =>
  como("sup").doc(`${R}/sistemas/s1/padraoSubitens/s1`).set({ itemId: "i1" }));
caso("sup marca subitem no sistema no formato antigo", false, () =>
  como("sup").doc(`${R}/sistemas/s1/padraoSubitens/s1`).set({ itemId: "i1", possui: 2, observacao: "" }));
caso("sup marca subitem sem itemId", false, () =>
  como("sup").doc(`${R}/sistemas/s1/padraoSubitens/s1`).set({}));
caso("ana marca item no sistema", false, () =>
  como("ana").doc(`${R}/sistemas/s1/padraoItens/i1`).set({}));
caso("sup desmarca item do sistema", true, () =>
  como("sup").doc(`${R}/sistemas/s1/padraoItens/i1`).delete());

// ---- Tirar um subitem incluido por engano ----
caso("ana tira subitem do projeto dela", true, async () => {
  await semearDocs(env, { [`${PROJ}/p1/subitens/s1`]: subitem("s1") });
  return como("ana").doc(`${PROJ}/p1/subitens/s1`).delete();
});
caso("beto tira subitem do projeto da ana", false, async () => {
  await semearDocs(env, { [`${PROJ}/p1/subitens/s1`]: subitem("s1") });
  return como("beto").doc(`${PROJ}/p1/subitens/s1`).delete();
});
