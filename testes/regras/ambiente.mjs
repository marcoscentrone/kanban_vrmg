// Ambiente comum dos testes de regras (emulador, projeto demo-kanban).
import fs from "node:fs";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";

export const D = "@vrbelohorizonte.com.br";

export async function iniciarAmbiente() {
  return initializeTestEnvironment({
    projectId: "demo-kanban",
    firestore: { rules: fs.readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8") }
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
