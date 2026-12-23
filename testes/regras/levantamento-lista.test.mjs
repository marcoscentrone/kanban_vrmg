// Itens por sistema (aprovado pelo Marcos em 22/12/2026): o projeto guarda a
// propria lista (possui pode ficar vazio) e o sistema vira lista de marcar.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { negouPeloLimite } from "./veredito.mjs";
import { D, iniciarAmbiente, semearAcessos, semearDocs, como as comoEm, ACESSOS_LEV, projetoBase, aplicarOps } from "./ambiente.mjs";
import { opsOrdemCatalogo } from "../../levantamento/js/catalogo.js";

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
caso("ana (comum da MIGRACAO) grava sistema", true, () =>
  como("ana").doc(`${R}/sistemas/x`).set({ nome: "Sistema X", padrao: false }));
caso("carla (COMERCIAL) grava sistema", false, () =>
  como("carla").doc(`${R}/sistemas/x`).set({ nome: "Sistema X", padrao: false }));
caso("ana (comum da MIGRACAO) exclui sistema", false, () => como("ana").doc(`${R}/sistemas/s1`).delete());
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
caso("ana (comum da MIGRACAO) marca item no sistema", true, () =>
  como("ana").doc(`${R}/sistemas/s1/padraoItens/i1`).set({}));
caso("ana (comum da MIGRACAO) desmarca subitem do sistema", true, () =>
  como("ana").doc(`${R}/sistemas/s1/padraoSubitens/s1`).delete());
caso("carla (COMERCIAL) marca item no sistema", false, () =>
  como("carla").doc(`${R}/sistemas/s1/padraoItens/i1`).set({}));
caso("ana marca item no sistema Padrao", false, () => como("ana").doc(`${R}/sistemas/padrao/padraoItens/i1`).set({}));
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

// ---- Ordem dos itens do catalogo (aprovado em 23/12/2026) ----
const itemCat = (extra) => ({ descricao: "PRODUTO", tipoItem: 1, temAtualizado: true, observacao: "", ...extra });
caso("sup grava item do catalogo com a posicao", true, () =>
  como("sup").doc(`${R}/catalogoItens/c1`).set(itemCat({ ordem: 2 })));
caso("sup muda so a posicao do item", true, async () => {
  await semearDocs(env, { [`${R}/catalogoItens/c1`]: itemCat() });
  return como("sup").doc(`${R}/catalogoItens/c1`).update({ ordem: 5 });
});
caso("sup grava posicao que nao e numero inteiro", false, () =>
  como("sup").doc(`${R}/catalogoItens/c1`).set(itemCat({ ordem: "1" })));
caso("ana (comum da MIGRACAO) muda a posicao do item", true, async () => {
  await semearDocs(env, { [`${R}/catalogoItens/c1`]: itemCat() });
  return como("ana").doc(`${R}/catalogoItens/c1`).update({ ordem: 5 });
});
caso("carla (COMERCIAL) muda a posicao do item", false, async () => {
  await semearDocs(env, { [`${R}/catalogoItens/c1`]: itemCat() });
  return como("carla").doc(`${R}/catalogoItens/c1`).update({ ordem: 5 });
});
caso("ana (comum da MIGRACAO) exclui subitem do catalogo", false, async () => {
  await semearDocs(env, { [`${R}/catalogoItens/c1/catalogoSubitens/x1`]: { descricao: "EAN" } });
  return como("ana").doc(`${R}/catalogoItens/c1/catalogoSubitens/x1`).delete();
});
caso("ana (comum da MIGRACAO) reordena 3 itens e o documento pronto", true, async () => {
  const docs = {};
  for (let i = 0; i < 3; i++) docs[`${R}/catalogoItens/c${i}`] = itemCat({ ordem: i });
  await semearDocs(env, docs);
  const atual = Object.keys(docs).map((c, i) => ({ id: c.split("/").pop(), ...itemCat({ ordem: i }), subitens: [] }));
  return aplicarOps(como("ana"), opsOrdemCatalogo(atual, atual.map((i) => i.id).reverse()));
});
caso("sup reordena 40 itens e o documento pronto num lote so", true, async () => {
  const docs = {};
  for (let i = 0; i < 40; i++) docs[`${R}/catalogoItens/c${i}`] = itemCat({ ordem: i });
  await semearDocs(env, docs);
  const atual = Object.keys(docs).map((c, i) => ({ id: c.split("/").pop(), ...itemCat({ ordem: i }), subitens: [] }));
  return aplicarOps(como("sup"), opsOrdemCatalogo(atual, atual.map((i) => i.id).reverse()));
});

// ---- Ordem dos subitens do catalogo ----
const SUBCAT = `${R}/catalogoItens/c1/catalogoSubitens/x1`;
caso("sup grava subitem do catalogo com a posicao", true, () => como("sup").doc(SUBCAT).set({ descricao: "EAN", ordem: 3 }));
caso("sup grava posicao de subitem que nao e numero inteiro", false, () => como("sup").doc(SUBCAT).set({ descricao: "EAN", ordem: "3" }));
caso("ana (comum da MIGRACAO) grava a posicao do subitem", true, () => como("ana").doc(SUBCAT).set({ descricao: "EAN", ordem: 3 }));
caso("carla (COMERCIAL) grava subitem do catalogo", false, () => como("carla").doc(SUBCAT).set({ descricao: "EAN", ordem: 3 }));

// ---- Sistema Padrao: todo o cadastro, nunca excluido (aprovado em 23/12/2026) ----
const SP = `${R}/sistemas/padrao`;
caso("sup cria o sistema Padrao", true, () => como("sup").doc(SP).set({ nome: "Padrão", padrao: true }));
caso("sup cria o sistema Padrao com outro nome", false, () => como("sup").doc(SP).set({ nome: "Geral", padrao: true }));
caso("sup cria o sistema Padrao sem a marca", false, () => como("sup").doc(SP).set({ nome: "Padrão", padrao: false }));
caso("ana cria o sistema Padrao", false, () => como("ana").doc(SP).set({ nome: "Padrão", padrao: true }));
caso("ana renomeia o sistema Padrao", false, async () => {
  await semearDocs(env, { [SP]: { nome: "Padrão", padrao: true } });
  return como("ana").doc(SP).update({ nome: "Outro" });
});
caso("sup renomeia o sistema Padrao", false, async () => {
  await semearDocs(env, { [SP]: { nome: "Padrão", padrao: true } });
  return como("sup").doc(SP).update({ nome: "Outro" });
});
caso("sup exclui o sistema Padrao", false, async () => {
  await semearDocs(env, { [SP]: { nome: "Padrão", padrao: true } });
  return como("sup").doc(SP).delete();
});
caso("sup exclui outro sistema", true, () => como("sup").doc(`${R}/sistemas/s1`).delete());
caso("sup marca item no sistema Padrao", false, () => como("sup").doc(`${SP}/padraoItens/i1`).set({}));
caso("sup marca subitem no sistema Padrao", false, () => como("sup").doc(`${SP}/padraoSubitens/x1`).set({ itemId: "i1" }));

// ---- Observacao por sistema (aprovado em 23/12/2026) ----
import { opsObsSistema } from "../../levantamento/js/operacoes.js";
const OI = `${R}/sistemas/s1/obsItens/i1`, OS = `${R}/sistemas/s1/obsSubitens/x1`;
caso("ana (comum da MIGRACAO) grava observacao do item no sistema", true, () => como("ana").doc(OI).set({ observacao: "ver EAN" }));
caso("sup grava observacao do subitem no sistema", true, () => como("sup").doc(OS).set({ itemId: "i1", observacao: "x" }));
caso("admin grava observacao do item no sistema", true, () => como("admin").doc(OI).set({ observacao: "x" }));
caso("ana apaga observacao do sistema", true, async () => {
  await semearDocs(env, { [OI]: { observacao: "a" } });
  return como("ana").doc(OI).delete();
});
caso("ana le a observacao do sistema", true, () => como("ana").doc(OI).get());
caso("carla (COMERCIAL) le a observacao do sistema", false, () => como("carla").doc(OI).get());
caso("carla (COMERCIAL) grava observacao no sistema", false, () => como("carla").doc(OI).set({ observacao: "x" }));
caso("ana grava observacao do item no sistema Padrao", false, () => como("ana").doc(`${R}/sistemas/padrao/obsItens/i1`).set({ observacao: "x" }));
caso("ana grava observacao do subitem no sistema Padrao", false, () => como("ana").doc(`${R}/sistemas/padrao/obsSubitens/x1`).set({ itemId: "i1", observacao: "x" }));
caso("ana grava observacao com mais de 5000 caracteres", false, () => como("ana").doc(OI).set({ observacao: "a".repeat(5001) }));
caso("ana grava observacao vazia", false, () => como("ana").doc(OI).set({ observacao: "  " }));
caso("ana grava observacao com campo a mais", false, () => como("ana").doc(OI).set({ observacao: "x", possui: 1 }));
caso("ana grava observacao de subitem sem itemId", false, () => como("ana").doc(OS).set({ observacao: "x" }));
caso("ana salva 6 observacoes num lote", true, () => {
  const vazio = { itens: new Map(), subitens: new Map() };
  const depois = { itens: new Map([["i1", "a"], ["i2", "b"], ["i3", "c"]]), subitens: new Map([["x1", { itemId: "i1", texto: "d" }], ["x2", { itemId: "i1", texto: "e" }], ["x3", { itemId: "i2", texto: "f" }]]) };
  return aplicarOps(como("ana"), opsObsSistema({ sistemaId: "s1", antes: vazio, depois }));
});
caso("ana grava observacao de subitem so com espacos", false, () => como("ana").doc(OS).set({ itemId: "i1", observacao: "   " }));
