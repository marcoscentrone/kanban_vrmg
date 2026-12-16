// Regras do Levantamento: quem entra, e o documento do projeto.
import { test, before, after, beforeEach } from "node:test";
import { assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import firebase from "firebase/compat/app";
import "firebase/compat/firestore";
import { D, iniciarAmbiente, semearAcessos, semearDocs, como as comoEm } from "./ambiente.mjs";

const FV = firebase.firestore.FieldValue;
const PROJ = "levantamento/dados/projetos";
let env;
const como = (nome) => comoEm(env, nome);

const acessos = {
  ["admin" + D]: { admin: true, supervisor: false, departamentos: [] },
  ["sup" + D]: { admin: false, supervisor: true, departamentos: ["MIGRACAO"] },
  ["supcom" + D]: { admin: false, supervisor: true, departamentos: ["COMERCIAL"] },
  ["ana" + D]: { admin: false, supervisor: false, departamentos: ["MIGRACAO"] },
  ["beto" + D]: { admin: false, supervisor: false, departamentos: ["MIGRACAO"] },
  ["carla" + D]: { admin: false, supervisor: false, departamentos: ["COMERCIAL"] },
  ["pend" + D]: { admin: false, supervisor: false, departamentos: [], departamentoSolicitado: "MIGRACAO" }
};

const projeto = (extra) => ({
  razaoSocial: "CLIENTE TESTE LTDA",
  cnpj: "11222333000181",
  situacao: 0,
  tipoProjetoId: "t1",
  responsavelEmail: "ana" + D,
  criadoPor: "ana" + D,
  dataCadastro: new Date("2026-12-01T12:00:00Z"),
  origem: { tipo: "manual", id: "" },
  kanbanCardId: "k1",
  ...extra
});

before(async () => { env = await iniciarAmbiente(); });
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await semearAcessos(env, acessos);
  await semearDocs(env, {
    [`${PROJ}/p1`]: projeto({ responsavelEmail: "ana" + D, criadoPor: "sup" + D, kanbanCardId: "k1" }),
    [`${PROJ}/p2`]: projeto({ responsavelEmail: "beto" + D, criadoPor: "beto" + D, kanbanCardId: "k2" })
  });
});

const caso = (descricao, deve, fn) =>
  test(`${deve ? "PERMITE" : "NEGA"} ${descricao}`, async () => { await (deve ? assertSucceeds(fn()) : assertFails(fn())); });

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

// ---- Editar ----
caso("ana edita o proprio projeto", true, () => como("ana").doc(`${PROJ}/p1`).update({ observacao: "nova" }));
caso("ana nao troca o responsavel", false, () => como("ana").doc(`${PROJ}/p1`).update({ responsavelEmail: "beto" + D }));
caso("supervisor troca o responsavel", true, () => como("sup").doc(`${PROJ}/p1`).update({ responsavelEmail: "beto" + D }));
caso("supervisor nao troca para quem nao e da MIGRACAO", false, () => como("sup").doc(`${PROJ}/p1`).update({ responsavelEmail: "carla" + D }));
caso("ana nao muda criadoPor", false, () => como("ana").doc(`${PROJ}/p1`).update({ criadoPor: "ana" + D }));
caso("ninguem muda a origem", false, () => como("sup").doc(`${PROJ}/p1`).update({ origem: { tipo: "artia", id: "9" } }));
caso("supervisor edita projeto de outra pessoa", true, () => como("sup").doc(`${PROJ}/p2`).update({ observacao: "x" }));
caso("ana nao edita projeto de outra pessoa", false, () => como("ana").doc(`${PROJ}/p2`).update({ observacao: "x" }));
caso("ana nao troca o card ja ligado", false, () => como("ana").doc(`${PROJ}/p1`).update({ kanbanCardId: "k9" }));
caso("ana nao coloca situacao invalida", false, () => como("ana").doc(`${PROJ}/p1`).update({ situacao: 7 }));

// ---- Apagar ----
caso("ana apaga o proprio projeto", true, () => como("ana").doc(`${PROJ}/p1`).delete());
caso("beto nao apaga projeto da ana", false, () => como("beto").doc(`${PROJ}/p1`).delete());
caso("supervisor apaga qualquer projeto", true, () => como("sup").doc(`${PROJ}/p2`).delete());
