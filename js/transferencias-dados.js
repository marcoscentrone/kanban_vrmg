/* ==========================================================================
   transferencias-dados.js - Leituras dos pedidos de transferencia
   --------------------------------------------------------------------------
   As consultas espelham as regras (kanban_transferencias e kanban_acessos):
   uma consulta que a regra nao consegue provar e negada inteira.
   ========================================================================== */

import {
  doc, getDoc, getDocs, collection, onSnapshot, query, where
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { filtrarColegas, opsPedirTransferencia, opsFecharTransferencia, opsAceitarTransferencia } from "./transferencias.js";
import { registrarTransferencia } from "./auditoria.js";
import { executarOps } from "../levantamento/js/executar.js";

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

// Colegas de um departamento: [{ email, nome }]. Consulta so pelo departamento
// do card (a regra deixa o usuario comum ler quem divide um departamento com ele;
// admin le todos), sem depender dos departamentos de quem abre a tela.
export async function colegasDoDepartamento(db, colAcessos, departamento, nomeDe) {
  const snap = await getDocs(query(collection(db, colAcessos), where("departamentos", "array-contains-any", [departamento])));
  return filtrarColegas(snap.docs.map((d) => ({ id: d.id, ...d.data() })), departamento, nomeDe);
}

// ---- Gravacoes do pedido (lote + auditoria), iguais no Quadro e no projeto ----
// usuario: { email, nome }. col: { cards, transferencias }.

// Novo pedido: devolve o pedido gravado ({ id, ...dados }).
export async function pedirTransferencia(db, { card, para, motivo, usuario, col }) {
  const pedidoId = doc(collection(db, col.transferencias)).id;
  const ops = opsPedirTransferencia({ pedidoId, card, para, motivo, usuario, col });
  await executarOps(db, ops);
  const pedido = { id: pedidoId, ...ops[0].dados };
  registrarTransferencia(pedido, "pediu_transf", usuario);
  return pedido;
}

// Desistir ou recusar: o pedido fecha e o card fica como esta.
export async function fecharPedido(db, { pedido, cardId, status, usuario, col }) {
  await executarOps(db, opsFecharTransferencia({ pedidoId: pedido.id, cardId, status, usuario, col }));
  registrarTransferencia(pedido, status === "recusada" ? "recusou_transf" : "desistiu_transf", usuario);
}

// Aceitar: o card (e o projeto ligado) passa para quem aceita, num lote.
export async function aceitarPedido(db, { pedido, usuario, col }) {
  await executarOps(db, opsAceitarTransferencia({ pedido, usuario, col }));
  registrarTransferencia(pedido, "aceitou_transf", usuario);
}
