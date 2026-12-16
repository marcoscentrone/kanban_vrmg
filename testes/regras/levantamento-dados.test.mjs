// Regras do Levantamento: subcolecoes do projeto, relatorios entre projetos,
// cadastros gerais e auditoria.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { negouPeloLimite } from "./veredito.mjs";
import firebase from "firebase/compat/app";
import "firebase/compat/firestore";
import { D, iniciarAmbiente, semearAcessos, semearDocs, como as comoEm, ACESSOS_LEV, projetoBase } from "./ambiente.mjs";

const FV = firebase.firestore.FieldValue;
const R = "levantamento/dados";
const PROJ = `${R}/projetos`;
let env;
const como = (nome) => comoEm(env, nome);

const atividade = (extra) => ({
  projetoId: "p1", descricao: "Produtos", dataInicio: "", dataTermino: "",
  situacao: 0, observacao: "", modeloId: "", ordem: 0, ...extra
});
const item = (extra) => ({ projetoId: "p1", possui: 3, migrado: false, validado: false, atualizado: false, observacao: "", ...extra });

before(async () => { env = await iniciarAmbiente(); });
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await semearAcessos(env, ACESSOS_LEV);
  await semearDocs(env, {
    [`${PROJ}/p1`]: projetoBase({ responsavelEmail: "ana" + D, criadoPor: "sup" + D, kanbanCardId: "k1" }),
    [`${PROJ}/p2`]: projetoBase({ responsavelEmail: "beto" + D, criadoPor: "beto" + D, kanbanCardId: "k2" }),
    [`${PROJ}/p1/atividades/a1`]: atividade(),
    [`${PROJ}/p1/itens/7`]: item(),
    [`${PROJ}/p1/subitens/40`]: { projetoId: "p1", itemId: "7", possui: 1, migrado: false, validado: false, observacao: "" },
    [`${PROJ}/p1/privado/senhaBanco`]: { valor: "segredo" },
    [`${PROJ}/p2/atividades/b1`]: atividade({ projetoId: "p2" }),
    [`${R}/tiposProjeto/1`]: { descricao: "MIGRACAO PADRAO" },
    [`${R}/tiposProjeto/1/atividadesModelo/m1`]: { descricao: "Produtos", sql: "select 1", mensagem: "", nomeRelatorio: "", observacao: "", ordem: 0 },
    [`${R}/catalogoItens/7`]: { descricao: "Produtos", tipoItem: 1, observacao: "" },
    [`${R}/auditoria/x1`]: { projetoId: "p1", responsavelEmail: "ana" + D, acao: "criar", porEmail: "ana" + D, em: new Date() }
  });
});

const caso = (descricao, deve, fn) =>
  test(`${deve ? "PERMITE" : "NEGA"} ${descricao}`, async () => {
    if (deve) { await assertSucceeds(fn()); return; }
    const erro = await assertFails(fn());
    assert.equal(negouPeloLimite(erro.message), false, `negou pelo limite de expressoes, nao pela regra: ${erro.message}`);
  });

// ---- Subcolecoes do projeto ----
caso("ana le atividade do proprio projeto", true, () => como("ana").doc(`${PROJ}/p1/atividades/a1`).get());
caso("ana lista as atividades do proprio projeto", true, () => como("ana").collection(`${PROJ}/p1/atividades`).get());
caso("beto nao le atividade do projeto da ana", false, () => como("beto").doc(`${PROJ}/p1/atividades/a1`).get());
caso("carla (outro departamento) nao le atividade", false, () => como("carla").doc(`${PROJ}/p1/atividades/a1`).get());
caso("supervisor le atividade de qualquer projeto", true, () => como("sup").doc(`${PROJ}/p1/atividades/a1`).get());
caso("ana muda a situacao da atividade", true, () => como("ana").doc(`${PROJ}/p1/atividades/a1`).update({ situacao: 1, dataInicio: "2026-12-16" }));
caso("ana nao poe situacao invalida na atividade", false, () => como("ana").doc(`${PROJ}/p1/atividades/a1`).update({ situacao: 5 }));
caso("ana nao muda o projetoId da atividade", false, () => como("ana").doc(`${PROJ}/p1/atividades/a1`).update({ projetoId: "p2" }));
caso("ana cria atividade no proprio projeto", true, () => como("ana").doc(`${PROJ}/p1/atividades/a2`).set(atividade({ descricao: "Clientes", ordem: 1 })));
caso("beto nao cria atividade no projeto da ana", false, () => como("beto").doc(`${PROJ}/p1/atividades/a2`).set(atividade()));
caso("ana nao cria atividade com campo estranho", false, () => como("ana").doc(`${PROJ}/p1/atividades/a2`).set(atividade({ xyz: 1 })));
caso("ana apaga atividade do proprio projeto", true, () => como("ana").doc(`${PROJ}/p1/atividades/a1`).delete());
caso("ana marca item como migrado", true, () => como("ana").doc(`${PROJ}/p1/itens/7`).update({ migrado: true }));
caso("ana nao poe possui invalido no item", false, () => como("ana").doc(`${PROJ}/p1/itens/7`).update({ possui: 9 }));
caso("ana marca subitem como validado", true, () => como("ana").doc(`${PROJ}/p1/subitens/40`).update({ validado: true }));
caso("beto nao mexe em subitem do projeto da ana", false, () => como("beto").doc(`${PROJ}/p1/subitens/40`).update({ validado: true }));
caso("ana le a senha do proprio projeto", true, () => como("ana").doc(`${PROJ}/p1/privado/senhaBanco`).get());
caso("beto nao le a senha do projeto da ana", false, () => como("beto").doc(`${PROJ}/p1/privado/senhaBanco`).get());
caso("ana troca a senha do proprio projeto", true, () => como("ana").doc(`${PROJ}/p1/privado/senhaBanco`).set({ valor: "nova" }));
caso("so existe o documento senhaBanco em privado", false, () => como("ana").doc(`${PROJ}/p1/privado/outro`).set({ valor: "x" }));
caso("atividade de projeto que nao existe e negada", false, () => como("ana").doc(`${PROJ}/nao-existe/atividades/a1`).set(atividade({ projetoId: "nao-existe" })));

caso("ana cria projeto, card e atividades num lote so", true, () => {
  const db = como("ana");
  const pref = db.collection(PROJ).doc();
  const cref = db.collection("kanban_cards").doc();
  const b = db.batch();
  b.set(pref, projetoBase({ kanbanCardId: cref.id, dataCadastro: FV.serverTimestamp() }));
  b.set(cref, { titulo: "Migração - CLIENTE TESTE LTDA", departamento: "MIGRACAO", responsavelEmail: "ana" + D, criadoPor: "ana" + D, levantamentoId: pref.id });
  b.set(pref.collection("atividades").doc("x"), atividade({ projetoId: pref.id }));
  b.set(pref.collection("itens").doc("7"), item({ projetoId: pref.id }));
  return b.commit();
});

// ---- Relatorios entre projetos (collection group) ----
caso("supervisor consulta atividades de todos os projetos", true, () => como("sup").collectionGroup("atividades").where("situacao", "==", 0).get());
caso("admin consulta itens de todos os projetos", true, () => como("admin").collectionGroup("itens").where("migrado", "==", false).get());
caso("usuario comum nao consulta atividades de todos os projetos", false, () => como("ana").collectionGroup("atividades").where("situacao", "==", 0).get());
caso("usuario comum nao consulta subitens de todos os projetos", false, () => como("ana").collectionGroup("subitens").get());
caso("ninguem consulta as senhas por collection group", false, () => como("admin").collectionGroup("privado").get());

// ---- Cadastros gerais ----
caso("ana le tipo de projeto", true, () => como("ana").doc(`${R}/tiposProjeto/1`).get());
caso("ana le atividade-modelo", true, () => como("ana").collection(`${R}/tiposProjeto/1/atividadesModelo`).get());
caso("carla nao le tipo de projeto", false, () => como("carla").doc(`${R}/tiposProjeto/1`).get());
caso("ana nao cria tipo de projeto", false, () => como("ana").doc(`${R}/tiposProjeto/2`).set({ descricao: "NOVO" }));
caso("supervisor cria tipo de projeto", true, () => como("sup").doc(`${R}/tiposProjeto/2`).set({ descricao: "NOVO" }));
caso("supervisor cria atividade-modelo com SQL", true, () => como("sup").doc(`${R}/tiposProjeto/1/atividadesModelo/m2`).set({ descricao: "Clientes", sql: "select * from cliente", mensagem: "", nomeRelatorio: "clientes", observacao: "", ordem: 1 }));
caso("supervisor de outro departamento nao cria tipo", false, () => como("supcom").doc(`${R}/tiposProjeto/2`).set({ descricao: "NOVO" }));
caso("supervisor nao cria item do catalogo com tipo invalido", false, () => como("sup").doc(`${R}/catalogoItens/9`).set({ descricao: "X", tipoItem: 3, observacao: "" }));
caso("supervisor cria item do catalogo", true, () => como("sup").doc(`${R}/catalogoItens/9`).set({ descricao: "X", tipoItem: 2, observacao: "" }));
caso("supervisor cria subitem do catalogo", true, () => como("sup").doc(`${R}/catalogoItens/7/catalogoSubitens/41`).set({ descricao: "Codigo de barras", perguntar: true }));
caso("supervisor cria sistema", true, () => como("sup").doc(`${R}/sistemas/s1`).set({ nome: "SIAD" }));
caso("supervisor cria padrao de item do sistema", true, () => como("sup").doc(`${R}/sistemas/s1/padraoItens/7`).set({ possui: 1, observacao: "" }));
caso("supervisor cria padrao de subitem do sistema", true, () => como("sup").doc(`${R}/sistemas/s1/padraoSubitens/41`).set({ itemId: "7", possui: 2, observacao: "" }));
caso("supervisor apaga tipo de projeto", true, () => como("sup").doc(`${R}/tiposProjeto/1`).delete());
caso("ana nao apaga tipo de projeto", false, () => como("ana").doc(`${R}/tiposProjeto/1`).delete());

// ---- Auditoria ----
const registro = (por, extra) => ({ projetoId: "p1", projetoNome: "CLIENTE TESTE LTDA", responsavelEmail: "ana" + D, acao: "criar", porNome: "Ana", porEmail: por + D, em: FV.serverTimestamp(), ...extra });
caso("ana grava auditoria da criacao do projeto", true, () => como("ana").collection(`${R}/auditoria`).add(registro("ana")));
caso("ana grava auditoria da finalizacao do projeto", true, () => como("ana").collection(`${R}/auditoria`).add(registro("ana", { acao: "finalizar" })));
caso("ana grava auditoria do cancelamento do projeto", true, () => como("ana").collection(`${R}/auditoria`).add(registro("ana", { acao: "cancelar" })));
caso("auditoria so de criar, finalizar e cancelar: editar e negado", false, () => como("ana").collection(`${R}/auditoria`).add(registro("ana", { acao: "editar" })));
const semAcao = ({ acao, ...resto }) => resto;
caso("auditoria sem acao e negada", false, () => como("ana").collection(`${R}/auditoria`).add(semAcao(registro("ana"))));
caso("ana nao grava auditoria em nome de outra pessoa", false, () => como("ana").collection(`${R}/auditoria`).add(registro("beto")));
caso("carla nao grava auditoria", false, () => como("carla").collection(`${R}/auditoria`).add(registro("carla")));
caso("auditoria com texto gigante e negada", false, () => como("ana").collection(`${R}/auditoria`).add(registro("ana", { projetoNome: "x".repeat(300) })));
caso("admin nao altera auditoria", false, () => como("admin").doc(`${R}/auditoria/x1`).update({ acao: "outra" }));
caso("admin nao apaga auditoria", false, () => como("admin").doc(`${R}/auditoria/x1`).delete());
caso("supervisor le auditoria", true, () => como("sup").doc(`${R}/auditoria/x1`).get());
caso("ana le auditoria do proprio projeto", true, () => como("ana").doc(`${R}/auditoria/x1`).get());
caso("beto nao le auditoria do projeto da ana", false, () => como("beto").doc(`${R}/auditoria/x1`).get());

// ---- Fora das areas conhecidas ----
caso("nada fora das colecoes do Levantamento", false, () => como("admin").doc(`${R}/outra/1`).set({ a: 1 }));
