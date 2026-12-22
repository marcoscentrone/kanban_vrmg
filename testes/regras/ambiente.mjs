// Ambiente comum dos testes de regras (emulador, projeto demo-kanban).
import fs from "node:fs";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import firebase from "firebase/compat/app";
import "firebase/compat/firestore";
import { AGORA } from "../../levantamento/js/operacoes.js";

export const D = "@vrbelohorizonte.com.br";

// Por padrao testa regras/desenvolvimento.rules (a versao em evolucao).
export async function iniciarAmbiente({ arquivo = process.env.REGRAS_ARQUIVO || "regras/desenvolvimento.rules", projectId = "demo-kanban" } = {}) {
  return initializeTestEnvironment({
    projectId,
    firestore: { rules: fs.readFileSync(new URL(`../../${arquivo}`, import.meta.url), "utf8") }
  });
}

// Grava kanban_acessos sem passar pelas regras. As chaves sao e-mails.
export async function semearAcessos(env, acessos) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [email, d] of Object.entries(acessos)) await db.doc(`kanban_acessos/${email}`).set({ email, ...d });
  });
}

// Grava documentos quaisquer sem passar pelas regras: { "caminho/do/doc": dados }.
export async function semearDocs(env, docs) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [caminho, d] of Object.entries(docs)) await db.doc(caminho).set(d);
  });
}

export function como(env, nome) {
  return env.authenticatedContext(nome, { email: nome + D, email_verified: true }).firestore();
}

// ---- Sementes do Levantamento ----
export const ACESSOS_LEV = {
  ["admin" + D]: { admin: true, supervisor: false, departamentos: [] },
  ["sup" + D]: { admin: false, supervisor: true, departamentos: ["MIGRACAO"] },
  ["supcom" + D]: { admin: false, supervisor: true, departamentos: ["COMERCIAL"] },
  ["ana" + D]: { admin: false, supervisor: false, departamentos: ["MIGRACAO"] },
  ["beto" + D]: { admin: false, supervisor: false, departamentos: ["MIGRACAO"] },
  ["carla" + D]: { admin: false, supervisor: false, departamentos: ["COMERCIAL"] },
  ["pend" + D]: { admin: false, supervisor: false, departamentos: [], departamentoSolicitado: "MIGRACAO" }
};

export const projetoBase = (extra) => ({
  razaoSocial: "CLIENTE TESTE LTDA",
  cnpj: "11222333000181",
  situacao: 1,
  responsavelEmail: "ana" + D,
  criadoPor: "ana" + D,
  dataCadastro: new Date("2026-12-01T12:00:00Z"),
  origem: { tipo: "manual", id: "" },
  kanbanCardId: "k1",
  ...extra
});

// Executa uma lista de operacoes (levantamento/js/operacoes.js) num lote so,
// como o executor da tela: AGORA vira serverTimestamp().
function trocarAgora(v) {
  if (v === AGORA) return firebase.firestore.FieldValue.serverTimestamp();
  if (Array.isArray(v)) return v.map(trocarAgora);
  if (v && Object.getPrototypeOf(v) === Object.prototype) {
    return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, trocarAgora(x)]));
  }
  return v;
}

export function aplicarOps(db, ops) {
  const b = db.batch();
  for (const op of ops) {
    const ref = db.doc(op.caminho);
    if (op.tipo === "set") b.set(ref, trocarAgora(op.dados));
    else if (op.tipo === "update") b.update(ref, trocarAgora(op.dados));
    else if (op.tipo === "delete") b.delete(ref);
    else throw new Error(`Operacao desconhecida: ${op.tipo}`);
  }
  return b.commit();
}
