// Regras do Levantamento: quem entra, e o documento do projeto.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { negouPeloLimite } from "./veredito.mjs";
import firebase from "firebase/compat/app";
import "firebase/compat/firestore";
import { D, iniciarAmbiente, semearAcessos, semearDocs, como as comoEm, ACESSOS_LEV as acessos, projetoBase as projeto } from "./ambiente.mjs";

const FV = firebase.firestore.FieldValue;
const PROJ = "levantamento/dados/projetos";
let env;
const como = (nome) => comoEm(env, nome);

before(async () => { env = await iniciarAmbiente(); });
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await semearAcessos(env, acessos);
  await semearDocs(env, {
    [`${PROJ}/p1`]: projeto({ responsavelEmail: "ana" + D, criadoPor: "sup" + D, kanbanCardId: "k1" }),
    [`${PROJ}/p2`]: projeto({ responsavelEmail: "beto" + D, criadoPor: "beto" + D, kanbanCardId: "k2" }),
    "kanban_cards/k1": { titulo: "Migração - CLIENTE TESTE LTDA", departamento: "MIGRACAO", responsavelEmail: "ana" + D, criadoPor: "sup" + D, levantamentoId: "p1" },
    "kanban_cards/kX": { titulo: "Migração - X", departamento: "MIGRACAO", responsavelEmail: "ana" + D, criadoPor: "ana" + D, levantamentoId: "pnovo" }
  });
});

const caso = (descricao, deve, fn) =>
  test(`${deve ? "PERMITE" : "NEGA"} ${descricao}`, async () => {
    if (deve) { await assertSucceeds(fn()); return; }
    const erro = await assertFails(fn());
    assert.equal(negouPeloLimite(erro.message), false, `negou pelo limite de expressoes, nao pela regra: ${erro.message}`);
  });

// Cria o projeto e o card do Kanban num lote so, como a tela fara.
function criar(nome, { proj = {}, card = {}, semCard = false } = {}) {
  const db = como(nome);
  const pref = db.collection(PROJ).doc();
  const cref = db.collection("kanban_cards").doc();
  const resp = proj.responsavelEmail ?? nome + D;
  const b = db.batch();
  b.set(pref, projeto({
    responsavelEmail: resp, criadoPor: nome + D, kanbanCardId: cref.id,
    dataCadastro: FV.serverTimestamp(), ...proj
  }));
  if (!semCard) {
    b.set(cref, {
      titulo: "Migração - CLIENTE TESTE LTDA", departamento: "MIGRACAO",
      responsavelEmail: resp, criadoPor: nome + D, levantamentoId: pref.id, ...card
    });
  }
  return b.commit();
}

// ---- Ler ----
caso("ana le o projeto em que e responsavel", true, () => como("ana").doc(`${PROJ}/p1`).get());
caso("ana nao le projeto de outra pessoa", false, () => como("ana").doc(`${PROJ}/p2`).get());
caso("supervisor de MIGRACAO le qualquer projeto", true, () => como("sup").doc(`${PROJ}/p2`).get());
caso("admin le qualquer projeto", true, () => como("admin").doc(`${PROJ}/p2`).get());
caso("outro departamento nao le", false, () => como("carla").doc(`${PROJ}/p1`).get());
caso("supervisor de outro departamento nao le", false, () => como("supcom").doc(`${PROJ}/p1`).get());
caso("aguardando acesso nao le", false, () => como("pend").doc(`${PROJ}/p1`).get());
caso("sem cadastro nao le", false, () => como("naocad").doc(`${PROJ}/p1`).get());
caso("usuario comum nao lista todos os projetos", false, () => como("ana").collection(PROJ).get());
caso("usuario comum lista os proprios projetos", true, () => como("ana").collection(PROJ).where("responsavelEmail", "==", "ana" + D).get());
caso("supervisor lista todos os projetos", true, () => como("sup").collection(PROJ).get());

// ---- Criar ----
caso("ana cria para si junto com o card", true, () => criar("ana"));
caso("ana nao cria para outra pessoa", false, () => criar("ana", { proj: { responsavelEmail: "beto" + D } }));
caso("supervisor cria para outra pessoa da MIGRACAO", true, () => criar("sup", { proj: { responsavelEmail: "beto" + D } }));
caso("supervisor nao cria para quem nao e da MIGRACAO", false, () => criar("sup", { proj: { responsavelEmail: "carla" + D } }));
caso("admin cria para pessoa da MIGRACAO", true, () => criar("admin", { proj: { responsavelEmail: "ana" + D } }));
caso("nao cria sem o card no mesmo lote", false, () => criar("ana", { semCard: true }));
caso("nao cria com card de outro departamento", false, () => criar("ana", { card: { departamento: "COMERCIAL" } }));
caso("nao cria com card de outro responsavel", false, () => criar("sup", { proj: { responsavelEmail: "beto" + D }, card: { responsavelEmail: "ana" + D } }));
caso("nao cria com card ligado a outro projeto", false, () => criar("ana", { card: { levantamentoId: "outro" } }));
caso("nao cria com CNPJ invalido", false, () => criar("ana", { proj: { cnpj: "123" } }));
caso("nao cria com campo desconhecido", false, () => criar("ana", { proj: { xyz: 1 } }));
caso("nao cria com origem neon", false, () => criar("ana", { proj: { origem: { tipo: "neon", id: "15" } } }));
caso("nao cria em nome de outra pessoa (criadoPor)", false, () => criar("ana", { proj: { criadoPor: "beto" + D } }));
caso("nao cria com razao social vazia", false, () => criar("ana", { proj: { razaoSocial: "" } }));
caso("nao cria com data em outro formato", false, () => criar("ana", { proj: { dataInicio: "12/10/2026" } }));
caso("cria com os campos opcionais preenchidos", true, () => criar("ana", { proj: {
  responsavelNome: "Ana", sistemaId: "s1", dataInicio: "2026-12-01", dataPrevista: "",
  quantidadeLoja: 3, modeloBancoDados: 1, bancoUnificado: 1, temBackup: 2, temPlanilha: 3,
  cienciaSofthouse: 1, temProfissionalTi: 2, usuarioBanco: "sysdba", responsavelValidacao: "Joao",
  periodoDisponibilidade: 4, regimeTributario: 1, pastaDriveId: "abc", observacao: "obs",
  atualizadoEm: FV.serverTimestamp()
} }));
caso("supervisor de outro departamento nao cria", false, () => criar("supcom"));
caso("outro departamento nao cria", false, () => criar("carla"));
caso("aguardando acesso nao cria", false, () => criar("pend"));

caso("nao liga a um card que ja existia (tem que nascer no mesmo lote)", false, () =>
  como("ana").doc(`${PROJ}/pnovo`).set(projeto({ kanbanCardId: "kX", dataCadastro: FV.serverTimestamp() })));

// ---- Card do Kanban ligado ao projeto ----
caso("ana edita o titulo do card ligado", true, () => como("ana").doc("kanban_cards/k1").update({ titulo: "Migração - NOVO NOME" }));
caso("ana nao desliga o card do projeto", false, () => como("ana").doc("kanban_cards/k1").update({ levantamentoId: "outro" }));
caso("ana nao tira o levantamentoId do card", false, () => como("ana").doc("kanban_cards/k1").update({ levantamentoId: FV.delete() }));
caso("ana nao muda o departamento do card ligado", false, () => como("ana").doc("kanban_cards/k1").update({ departamento: "COMERCIAL" }));
caso("supervisor nao muda o departamento do card ligado", false, () => como("sup").doc("kanban_cards/k1").update({ departamento: "COMERCIAL" }));
caso("card sem projeto pode ganhar levantamentoId? nao: so na criacao", false, () => como("ana").doc("kanban_cards/kX").update({ levantamentoId: "p1" }));

// ---- Editar ----
caso("ana edita o proprio projeto", true, () => como("ana").doc(`${PROJ}/p1`).update({ observacao: "nova" }));
// Pasta do projeto (aprovado em 28/12/2026): quem edita o projeto.
caso("ana grava a pasta do proprio projeto", true, () =>
  como("ana").doc(`${PROJ}/p1`).update({ pastaProjeto: "G:\\Meu Drive\\Migracao\\CLIENTE TESTE" }));
caso("sup grava a pasta do projeto da ana", true, () => como("sup").doc(`${PROJ}/p1`).update({ pastaProjeto: "/home/vr/cliente" }));
caso("beto (nao e o responsavel) grava a pasta", false, () => como("beto").doc(`${PROJ}/p1`).update({ pastaProjeto: "C:\\x" }));
caso("ana grava pasta com mais de 500 caracteres", false, () => como("ana").doc(`${PROJ}/p1`).update({ pastaProjeto: "x".repeat(501) }));
caso("ana grava pasta que nao e texto", false, () => como("ana").doc(`${PROJ}/p1`).update({ pastaProjeto: 5 }));
caso("ana nao troca o responsavel", false, () => como("ana").doc(`${PROJ}/p1`).update({ responsavelEmail: "beto" + D }));
caso("supervisor troca o responsavel junto com o card", true, () => {
  const db = como("sup");
  const b = db.batch();
  b.update(db.doc(`${PROJ}/p1`), { responsavelEmail: "beto" + D });
  b.update(db.doc("kanban_cards/k1"), { responsavelEmail: "beto" + D });
  return b.commit();
});
caso("supervisor nao troca para quem nao e da MIGRACAO", false, () => como("sup").doc(`${PROJ}/p1`).update({ responsavelEmail: "carla" + D }));
caso("ana nao muda criadoPor", false, () => como("ana").doc(`${PROJ}/p1`).update({ criadoPor: "ana" + D }));
caso("ninguem muda a origem", false, () => como("sup").doc(`${PROJ}/p1`).update({ origem: { tipo: "artia", id: "9" } }));
caso("supervisor edita projeto de outra pessoa", true, () => como("sup").doc(`${PROJ}/p2`).update({ observacao: "x" }));
caso("ana nao edita projeto de outra pessoa", false, () => como("ana").doc(`${PROJ}/p2`).update({ observacao: "x" }));
caso("ana nao troca o card ja ligado", false, () => como("ana").doc(`${PROJ}/p1`).update({ kanbanCardId: "k9" }));
caso("ana nao coloca situacao invalida", false, () => como("ana").doc(`${PROJ}/p1`).update({ situacao: 7 }));

// ---- Apagar ----
caso("ana nao apaga o proprio projeto liberado", false, () => como("ana").doc(`${PROJ}/p1`).delete());
caso("beto nao apaga projeto da ana", false, () => como("beto").doc(`${PROJ}/p1`).delete());
caso("supervisor nao apaga projeto liberado (so o aguardando liberacao)", false, () => como("sup").doc(`${PROJ}/p2`).delete());

// ---- Consultas das listas: so os abertos; encerrados quando o filtro pede ----
caso("ana lista os projetos abertos dela", true, () =>
  como("ana").collection(PROJ).where("responsavelEmail", "==", "ana" + D).where("situacao", "in", [0, 1]).get());
caso("ana lista os projetos encerrados dela", true, () =>
  como("ana").collection(PROJ).where("responsavelEmail", "==", "ana" + D).where("situacao", "in", [2, 3]).get());
caso("ana nao lista os abertos de todos", false, () =>
  como("ana").collection(PROJ).where("situacao", "in", [0, 1]).get());
caso("supervisor lista os abertos de todos", true, () =>
  como("sup").collection(PROJ).where("situacao", "in", [0, 1]).get());
