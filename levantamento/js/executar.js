// Grava uma lista de operacoes (operacoes.js) num lote atomico: ou tudo, ou nada.
import { writeBatch, doc, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { AGORA } from "./operacoes.js";
import { sincronizarResumos } from "./resumo-dados.js";

function trocarAgora(dados) {
  if (!dados) return dados;
  const saida = {};
  for (const [k, v] of Object.entries(dados)) saida[k] = v === AGORA ? serverTimestamp() : v;
  return saida;
}

export async function executarOps(db, ops) {
  if (!ops.length) return;
  const lote = writeBatch(db);
  for (const op of ops) {
    const ref = doc(db, op.caminho);
    if (op.tipo === "set") lote.set(ref, trocarAgora(op.dados));
    else if (op.tipo === "update") lote.update(ref, trocarAgora(op.dados));
    else if (op.tipo === "delete") lote.delete(ref);
    else throw new Error(`Operação desconhecida: ${op.tipo}`);
  }
  await lote.commit();
  await sincronizarResumos(db, ops); // nunca falha: o lote ja foi gravado
}
