// Regras do Kanban: acesso por departamento, pedido de acesso e aprovacao.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { negouPeloLimite } from "./veredito.mjs";
import firebase from "firebase/compat/app";
import "firebase/compat/firestore";
import { emailParaGravar } from "../../js/responsavel.js";
import { D, iniciarAmbiente, semearAcessos, semearDocs, como as comoEm } from "./ambiente.mjs";

const FV = firebase.firestore.FieldValue;
let env;
const como = (nome) => comoEm(env, nome);
const acessos = {
  ["admin" + D]: { admin: true, supervisor: false, departamentos: [] },
  ["sup" + D]: { admin: false, supervisor: true, departamentos: ["MIGRACAO"] },
  ["supcom" + D]: { admin: false, supervisor: true, departamentos: ["COMERCIAL"] },
  ["comum" + D]: { admin: false, supervisor: false, departamentos: ["MIGRACAO"] },
  ["pend" + D]: { admin: false, supervisor: false, departamentos: [], departamentoSolicitado: "MIGRACAO" },
  ["pendcom" + D]: { admin: false, supervisor: false, departamentos: [], departamentoSolicitado: "COMERCIAL" },
  ["legado" + D]: { admin: false, supervisor: false, departamentos: [] }
};
const cards = {
  c1: { titulo: "A", departamento: "MIGRACAO", responsavelEmail: "comum" + D, criadoPor: "sup" + D },
  c2: { titulo: "B", departamento: "MIGRACAO", responsavelEmail: "", criadoPor: "sup" + D },
  c3: { titulo: "C", departamento: "COMERCIAL", responsavelEmail: "x" + D, criadoPor: "x" + D }
};

before(async () => { env = await iniciarAmbiente(); });
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await semearAcessos(env, acessos);
  await semearDocs(env, {
    ...Object.fromEntries(Object.entries(cards).map(([id, d]) => [`kanban_cards/${id}`, d])),
    "cards_finalizados/f1": { ...cards.c1 }
  });
});

const caso = (descricao, deve, fn) =>
  test(`${deve ? "PERMITE" : "NEGA"} ${descricao}`, async () => {
    if (deve) { await assertSucceeds(fn()); return; }
    const erro = await assertFails(fn());
    assert.equal(negouPeloLimite(erro.message), false, `negou pelo limite de expressoes, nao pela regra: ${erro.message}`);
  });

// Ver tarefas
caso("aguardando nao le card do departamento pedido", false, () => como("pend").doc("kanban_cards/c1").get());
caso("aguardando nao le card sem responsavel", false, () => como("pend").doc("kanban_cards/c2").get());
caso("cadastrado sem departamento (legado) nao le", false, () => como("legado").doc("kanban_cards/c1").get());
caso("sem cadastro nao le", false, () => como("naocad").doc("kanban_cards/c1").get());
caso("aguardando nao le arquivo", false, () => como("pend").doc("cards_finalizados/f1").get());
caso("comum le o proprio card", true, () => como("comum").doc("kanban_cards/c1").get());
caso("comum le card sem responsavel do depto", true, () => como("comum").doc("kanban_cards/c2").get());
caso("comum nao le card de outro depto", false, () => como("comum").doc("kanban_cards/c3").get());
caso("supervisor le card do depto dele", true, () => como("sup").doc("kanban_cards/c1").get());
caso("supervisor nao le card de outro depto", false, () => como("sup").doc("kanban_cards/c3").get());
caso("admin le qualquer card", true, () => como("admin").doc("kanban_cards/c3").get());
caso("dono le qualquer card", true, () => como("marcos.centrone").doc("kanban_cards/c3").get());

// Criar / mexer em tarefas
const novoCard = (resp) => ({ titulo: "Novo", departamento: "MIGRACAO", responsavelEmail: resp, criadoPor: "" });
caso("aguardando nao cria card", false, () => como("pend").collection("kanban_cards").add({ ...novoCard("pend" + D), criadoPor: "pend" + D }));
caso("sem cadastro nao cria card", false, () => como("naocad").collection("kanban_cards").add({ ...novoCard(""), criadoPor: "naocad" + D }));
caso("comum cria card para si", true, () => como("comum").collection("kanban_cards").add({ ...novoCard("comum" + D), criadoPor: "comum" + D }));
caso("comum nao cria card para outro", false, () => como("comum").collection("kanban_cards").add({ ...novoCard("sup" + D), criadoPor: "comum" + D }));
caso("supervisor cria card para outro", true, () => como("sup").collection("kanban_cards").add({ ...novoCard("comum" + D), criadoPor: "sup" + D }));
caso("comum edita o proprio card", true, () => como("comum").doc("kanban_cards/c1").update({ titulo: "A2" }));
// O que a tela grava ao salvar (js/responsavel.js): a lista de pessoas do
// usuario comum vem vazia, e o e-mail do responsavel nao pode se perder.
const salvarPelaTela = (nome, id, card) => como(nome).doc(`kanban_cards/${id}`).update({
  titulo: "Alterado",
  responsavel: card.responsavel,
  responsavelEmail: emailParaGravar({ nome: card.responsavel, card, pessoas: [], usuario: { nome: "Comum", email: "comum" + D } })
});
test("PERMITE comum salva o proprio card e continua responsavel", async () => {
  await assertSucceeds(salvarPelaTela("comum", "c1", { ...cards.c1, responsavel: "Comum" }));
  await env.withSecurityRulesDisabled(async (ctx) => {
    assert.equal((await ctx.firestore().doc("kanban_cards/c1").get()).data().responsavelEmail, "comum" + D);
  });
});
caso("comum salva o card dele que tinha ficado sem e-mail e volta a ser o responsavel", true, () =>
  salvarPelaTela("comum", "c2", { ...cards.c2, responsavel: "Comum" }));
caso("aguardando nao arquiva", false, () => como("pend").doc("cards_cancelados/c1").set({ ...cards.c1 }));

// Pedido de acesso (primeiro acesso)
const pedido = (extra) => ({ email: "novo" + D, admin: false, supervisor: false, departamentos: [], departamentoSolicitado: "MIGRACAO", ...extra });
caso("novo cria o proprio pedido (sem departamento)", true, () => como("novo").doc(`kanban_acessos/novo${D}`).set(pedido({})));
caso("novo nao se coloca direto num departamento", false, () => como("novo").doc(`kanban_acessos/novo${D}`).set(pedido({ departamentos: ["MIGRACAO"] })));
caso("novo nao se faz admin", false, () => como("novo").doc(`kanban_acessos/novo${D}`).set(pedido({ admin: true })));
caso("novo nao se faz supervisor", false, () => como("novo").doc(`kanban_acessos/novo${D}`).set(pedido({ supervisor: true })));
caso("novo nao cria pedido para outro e-mail", false, () => como("novo").doc(`kanban_acessos/outro${D}`).set({ ...pedido({}), email: "outro" + D }));
caso("aguardando troca o departamento pedido", true, () => como("pend").doc(`kanban_acessos/pend${D}`).update({ departamentoSolicitado: "COMERCIAL", solicitadoEm: FV.serverTimestamp() }));
caso("aguardando nao se inclui no departamento", false, () => como("pend").doc(`kanban_acessos/pend${D}`).update({ departamentos: ["MIGRACAO"] }));
caso("aguardando nao se faz admin", false, () => como("pend").doc(`kanban_acessos/pend${D}`).update({ admin: true }));
caso("comum nao muda os proprios departamentos", false, () => como("comum").doc(`kanban_acessos/comum${D}`).update({ departamentos: ["MIGRACAO", "COMERCIAL"] }));
caso("comum nao faz pedido (ja tem departamento)", false, () => como("comum").doc(`kanban_acessos/comum${D}`).update({ departamentoSolicitado: "COMERCIAL" }));
caso("aguardando le o proprio cadastro", true, () => como("pend").doc(`kanban_acessos/pend${D}`).get());
caso("aguardando nao le cadastro alheio", false, () => como("pend").doc(`kanban_acessos/comum${D}`).get());

// Aprovar / recusar
const aprovar = (dep) => ({ departamentos: [dep], departamentoSolicitado: FV.delete(), solicitadoEm: FV.delete(), atualizadoEm: FV.serverTimestamp() });
caso("supervisor aprova pedido do depto dele", true, () => como("sup").doc(`kanban_acessos/pend${D}`).update(aprovar("MIGRACAO")));
caso("supervisor aprova pelo formulario (setDoc merge)", true, () => como("sup").doc(`kanban_acessos/pend${D}`).set({ email: "pend" + D, departamentos: ["MIGRACAO"], admin: false, supervisor: false, departamentoSolicitado: FV.delete() }, { merge: true }));
caso("supervisor nao aprova pedido de outro depto", false, () => como("sup").doc(`kanban_acessos/pendcom${D}`).update(aprovar("COMERCIAL")));
caso("supervisor nao aprova colocando em depto que nao e dele", false, () => como("sup").doc(`kanban_acessos/pend${D}`).update(aprovar("COMERCIAL")));
caso("supervisor nao aprova como supervisor", false, () => como("sup").doc(`kanban_acessos/pend${D}`).update({ ...aprovar("MIGRACAO"), supervisor: true }));
caso("supervisor de outro depto nao aprova", false, () => como("supcom").doc(`kanban_acessos/pend${D}`).update(aprovar("MIGRACAO")));
caso("supervisor nao mexe em legado sem pedido", false, () => como("sup").doc(`kanban_acessos/legado${D}`).update(aprovar("MIGRACAO")));
caso("admin aprova qualquer pedido", true, () => como("admin").doc(`kanban_acessos/pendcom${D}`).update(aprovar("COMERCIAL")));
caso("admin libera legado sem pedido", true, () => como("admin").doc(`kanban_acessos/legado${D}`).update(aprovar("MIGRACAO")));
caso("supervisor recusa pedido do depto dele", true, () => como("sup").doc(`kanban_acessos/pend${D}`).delete());
caso("supervisor nao recusa pedido de outro depto", false, () => como("sup").doc(`kanban_acessos/pendcom${D}`).delete());
caso("comum nao aprova ninguem", false, () => como("comum").doc(`kanban_acessos/pend${D}`).update(aprovar("MIGRACAO")));
caso("supervisor ainda gerencia membro do depto", true, () => como("sup").doc(`kanban_acessos/comum${D}`).update({ departamentos: ["MIGRACAO"], atualizadoEm: FV.serverTimestamp() }));

// Configuracao: contagens e leituras por departamento (o SDK dos testes nao
// tem contagem; a consulta e a mesma, e a regra de leitura vale para as duas).
caso("supervisor lista as tarefas de uma lista do departamento dele", true, () =>
  como("sup").collection("kanban_cards").where("departamento", "==", "MIGRACAO").where("coluna", "==", "demanda").get());
caso("supervisor nao lista as tarefas de outro departamento", false, () =>
  como("sup").collection("kanban_cards").where("departamento", "==", "COMERCIAL").where("coluna", "==", "demanda").get());
caso("supervisor nao lista todas as tarefas", false, () => como("sup").collection("kanban_cards").get());
caso("admin lista as tarefas de um departamento", true, () =>
  como("admin").collection("kanban_cards").where("departamento", "==", "COMERCIAL").get());
caso("admin lista as tarefas sem e-mail de responsavel", true, () =>
  como("admin").collection("kanban_cards").where("responsavelEmail", "==", "").get());

// Relatorio e auditoria lidos por periodo (consultas das telas).
const noventaDias = new Date(Date.now() - 90 * 86400000);
caso("supervisor le as finalizadas do departamento dele dos ultimos 90 dias", true, () =>
  como("sup").collection("cards_finalizados").where("departamento", "==", "MIGRACAO")
    .where("arquivadoEm", ">=", noventaDias).orderBy("arquivadoEm", "desc").get());
caso("comum le as finalizadas dele dos ultimos 90 dias", true, () =>
  como("comum").collection("cards_finalizados").where("departamento", "==", "MIGRACAO").where("responsavelEmail", "==", "comum" + D)
    .where("arquivadoEm", ">=", noventaDias).orderBy("arquivadoEm", "desc").get());
caso("comum nao le as finalizadas de todos do departamento", false, () =>
  como("comum").collection("cards_finalizados").where("departamento", "==", "MIGRACAO")
    .where("arquivadoEm", ">=", noventaDias).orderBy("arquivadoEm", "desc").get());
caso("comum le a auditoria dele num periodo", true, () =>
  como("comum").collection("kanban_auditoria").where("responsavelEmail", "==", "comum" + D)
    .where("em", ">=", noventaDias).orderBy("em", "desc").limit(100).get());
caso("supervisor le a auditoria do departamento dele num periodo", true, () =>
  como("sup").collection("kanban_auditoria").where("departamento", "in", ["MIGRACAO"])
    .where("em", ">=", noventaDias).orderBy("em", "desc").limit(100).get());

// Regra R2 (aprovada pelo Marcos em 21/12/2026): ninguem troca o dono do card
// (criadoPor), so a conta de dono do sistema.
caso("comum responsavel nao troca o dono do card", false, () => como("comum").doc("kanban_cards/c1").update({ criadoPor: "comum" + D }));
caso("supervisor nao troca o dono do card", false, () => como("sup").doc("kanban_cards/c1").update({ criadoPor: "sup2" + D }));
caso("admin nao troca o dono do card", false, () => como("admin").doc("kanban_cards/c1").update({ criadoPor: "admin" + D }));
caso("dono do sistema troca o dono do card", true, () => como("marcos.centrone").doc("kanban_cards/c1").update({ criadoPor: "admin" + D }));
caso("admin edita o card sem mexer no dono", true, () => como("admin").doc("kanban_cards/c1").update({ titulo: "Novo" }));
caso("comum nao apaga o dono do card", false, () => como("comum").doc("kanban_cards/c1").update({ criadoPor: FV.delete() }));
