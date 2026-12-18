/* ==========================================================================
   transferencias-dados.js - Leituras dos pedidos de transferencia
   --------------------------------------------------------------------------
   As consultas espelham as regras (kanban_transferencias e kanban_acessos):
   uma consulta que a regra nao consegue provar e negada inteira.
   ========================================================================== */

import {
  doc, getDoc, getDocs, collection, onSnapshot, query, where
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { filtrarColegas, fatiar30 } from "./transferencias.js";

const comId = (d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) });
const maisNovoPrimeiro = (a, b) => tempo(b.pedidoEm) - tempo(a.pedidoEm);
function tempo(t) {
  if (!t) return 0;
  if (typeof t.toMillis === "function") return t.toMillis();
  return new Date(t).getTime() || 0;
}

// Pedidos pendentes para mim, em tempo real: aoMudar([{ id, ...dados }]).
export function escutarPedidosParaMim(db, col, email, aoMudar, aoFalhar) {
  const q = query(collection(db, col.transferencias),
    where("paraEmail", "==", email), where("status", "==", "pendente"));
  return onSnapshot(q, (snap) => aoMudar(snap.docs.map(comId).sort(maisNovoPrimeiro)), aoFalhar);
}

// Um pedido pelo id, ou null.
export async function lerPedido(db, col, id) {
  if (!id) return null;
  const snap = await getDoc(doc(db, col.transferencias, id));
  return snap.exists() ? comId(snap) : null;
}

// Historico de pedidos de um card, mais novo primeiro. Primeiro pela consulta
// unica (quem le o card); se a regra negar (ex.: o card ja saiu do quadro),
// cai para os pedidos de que a pessoa participou.
export async function lerHistorico(db, col, cardId, { email }) {
  const ref = collection(db, col.transferencias);
  try {
    const snap = await getDocs(query(ref, where("cardId", "==", cardId)));
    return snap.docs.map(comId).sort(maisNovoPrimeiro);
  } catch (e) {
    if (e.code !== "permission-denied") throw e;
  }
  const mapa = new Map();
  for (const campo of ["deEmail", "paraEmail", "pedidoPor"]) {
    try {
      const snap = await getDocs(query(ref, where("cardId", "==", cardId), where(campo, "==", email)));
      snap.docs.forEach((d) => mapa.set(d.id, comId(d)));
    } catch (e) {
      if (e.code !== "permission-denied") throw e;
    }
  }
  return [...mapa.values()].sort(maisNovoPrimeiro);
}

// Colegas de um departamento: [{ email, nome }]. Usuario comum so le o
// cadastro de quem divide um departamento com ele (no maximo 30 na consulta).
export async function colegasDoDepartamento(db, colAcessos, departamento, meusDepartamentos, nomeDe) {
  const deps = fatiar30(meusDepartamentos && meusDepartamentos.length ? meusDepartamentos : [departamento]);
  const snap = await getDocs(query(collection(db, colAcessos), where("departamentos", "array-contains-any", deps)));
  return filtrarColegas(snap.docs.map((d) => ({ id: d.id, ...d.data() })), departamento, nomeDe);
}
