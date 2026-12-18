/* ==========================================================================
   projeto-transf.js - Transferencia do projeto (via card ligado), com aceite
   --------------------------------------------------------------------------
   Botao "Passar para...", faixa do pedido aberto (Desistir) e historico.
   Usa as mesmas funcoes do Kanban (js/transferencias*.js). O projeto muda de
   responsavel junto com o card, no aceite do colega.
   ========================================================================== */

import {
  db, COLECAO_CARDS, COLECAO_TRANSFERENCIAS, COLECAO_ACESSOS
} from "../../js/firebase-config.js";
import { doc, collection } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import {
  validarPedido, opsPedirTransferencia, opsFecharTransferencia, podePedirTransferencia, podeDesistir,
  statusFechamentoJunto, acaoDoFechamento, precisaFecharPedido, comPedidoFechado
} from "../../js/transferencias.js";
import { lerPedido, lerHistorico, colegasDoDepartamento } from "../../js/transferencias-dados.js";
import { registrarTransferencia } from "../../js/auditoria.js";
import { executarOps } from "./executar.js";
import { nomeDoEmail } from "./negocio.js";
import { DEPARTAMENTO, SIT_LIBERADO } from "./modelo.js";

const $ = (id) => document.getElementById(id);
export const colTransf = { cards: COLECAO_CARDS, transferencias: COLECAO_TRANSFERENCIAS };

let est = null;             // estado da tela do projeto (projeto.js)
let pedido = null;          // pedido aberto do card (lido pelo transferenciaId)
let pedidoLido = "";        // id ja lido (evita reler a cada render)
let historicoDe = "";       // card cujo historico ja foi carregado
let colegas = null;

function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

const eu = () => ({ email: est.logado.email, nome: nomeDoEmail(est.logado.email), permissao: est.logado.permissao });
const cardNoQuadro = () => (est.card && est.card.ondeEsta === "quadro" ? est.card : null);

function dataHora(ts) {
  const d = ts && typeof ts.toDate === "function" ? ts.toDate() : null;
  return d ? `${d.toLocaleDateString("pt-BR")} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : "";
}

const ROTULO = { pendente: "aguardando", aceita: "aceito", recusada: "recusado", desistida: "desistiu", cancelada: "cancelado" };

/* ---------------- Render (chamado a cada render da tela) ---------------- */

export function renderTransferencia() {
  const card = cardNoQuadro();
  const liberado = est.projeto && est.projeto.situacao === SIT_LIBERADO;
  $("passarBtn").style.display = liberado && podePedirTransferencia(card, eu()) ? "" : "none";

  const id = card ? card.transferenciaId || "" : "";
  if (!id) {
    pedido = null; pedidoLido = "";
    $("transfFaixa").style.display = "none";
  } else if (id !== pedidoLido) {
    pedidoLido = id;
    lerPedido(db, colTransf, id).then((p) => { pedido = p; desenharFaixa(); })
      .catch((e) => { console.error("[levantamento] pedido:", e); pedido = null; desenharFaixa(); });
  } else {
    desenharFaixa();
  }

  const cardId = est.card ? est.card.id : "";
  $("historicoBox").style.display = cardId ? "" : "none";
  if (cardId && cardId !== historicoDe) { historicoDe = cardId; $("historicoCorpo").textContent = "Abra para carregar."; }
}

function desenharFaixa() {
  const card = cardNoQuadro();
  if (!card || !card.transferenciaId) { $("transfFaixa").style.display = "none"; return; }
  $("transfFaixa").style.display = "";
  $("transfTexto").textContent = pedido
    ? `Aguardando ${pedido.paraNome || pedido.paraEmail} aceitar · ${pedido.motivo}`
    : "Há um pedido de transferência aberto para este projeto.";
  $("desistirBtn").style.display = pedido && podeDesistir(pedido, eu()) ? "" : "none";
}

async function carregarHistorico() {
  const cardId = est.card ? est.card.id : "";
  if (!cardId) return;
  $("historicoCorpo").textContent = "Carregando…";
  try {
    const lista = await lerHistorico(db, colTransf, cardId, { email: est.logado.email });
    $("historicoCorpo").innerHTML = lista.length ? lista.map((p) => `<div class="linha">
        <b>${escapeHtml(p.deNome || p.deEmail)} → ${escapeHtml(p.paraNome || p.paraEmail)}</b>
        · ${escapeHtml(ROTULO[p.status] || p.status)}<br>
        <small>${escapeHtml(dataHora(p.pedidoEm))} · ${escapeHtml(p.motivo)}${p.respondidoEm ? ` · respondido em ${escapeHtml(dataHora(p.respondidoEm))}` : ""}</small>
      </div>`).join("") : "Nenhuma transferência.";
  } catch (e) {
    console.error("[levantamento] historico:", e);
    $("historicoCorpo").textContent = "Não foi possível ler o histórico.";
  }
}

/* ---------------- Pedir e desistir ---------------- */

async function abrirPassar() {
  const card = cardNoQuadro();
  if (!card) return;
  $("erroPassar").textContent = "";
  $("pMotivo").value = "";
  $("pColega").innerHTML = `<option value="">Carregando…</option>`;
  $("overlayPassar").classList.add("show");
  try {
    if (!colegas) {
      colegas = await colegasDoDepartamento(db, COLECAO_ACESSOS, DEPARTAMENTO,
        est.logado.permissao.departamentos || [], nomeDoEmail);
    }
    const lista = colegas.filter((c) => c.email !== card.responsavelEmail);
    $("pColega").innerHTML = `<option value="">Escolha…</option>` +
      lista.map((c) => `<option value="${escapeHtml(c.email)}">${escapeHtml(c.nome)}</option>`).join("");
  } catch (e) {
    console.error("[levantamento] colegas:", e);
    $("pColega").innerHTML = `<option value="">—</option>`;
    $("erroPassar").textContent = "Não foi possível ler a lista de colegas.";
  }
}

function fecharPassar() {
  $("overlayPassar").classList.remove("show");
}

async function enviarPedido() {
  const card = cardNoQuadro();
  const erro = $("erroPassar");
  erro.textContent = "";
  if (!card) { erro.textContent = "O card não está no quadro."; return; }
  const para = (colegas || []).find((c) => c.email === $("pColega").value) || null;
  const motivo = $("pMotivo").value;
  const msg = validarPedido({ card, para, motivo });
  if (msg) { erro.textContent = msg; return; }
  const btn = $("enviarPassar");
  btn.disabled = true;
  try {
    const pedidoId = doc(collection(db, COLECAO_TRANSFERENCIAS)).id;
    const ops = opsPedirTransferencia({ pedidoId, card, para, motivo, usuario: eu(), col: colTransf });
    await executarOps(db, ops);
    registrarTransferencia({ ...ops[0].dados, id: pedidoId }, "pediu_transf", eu());
    historicoDe = "";
    fecharPassar();
  } catch (e) {
    console.error("[levantamento] falha ao pedir:", e);
    erro.textContent = e.code === "permission-denied"
      ? "Não foi possível enviar: confira se o colega é da MIGRACAO e se o card não mudou."
      : "Erro ao enviar. Verifique a conexão e tente novamente.";
  } finally {
    btn.disabled = false;
  }
}

async function desistir() {
  const card = cardNoQuadro();
  if (!card || !pedido) return;
  if (!confirm(`Desistir de passar o projeto para ${pedido.paraNome || pedido.paraEmail}?`)) return;
  const btn = $("desistirBtn");
  btn.disabled = true;
  try {
    await executarOps(db, opsFecharTransferencia({ pedidoId: pedido.id, cardId: card.id, status: "desistida", usuario: eu(), col: colTransf }));
    registrarTransferencia(pedido, "desistiu_transf", eu());
    historicoDe = "";
  } catch (e) {
    console.error("[levantamento] falha ao desistir:", e);
    alert("Não foi possível desistir. Tente novamente.");
  } finally {
    btn.disabled = false;
  }
}

/* ---------------- Junto com outras gravacoes da tela ---------------- */

// Editar com troca de responsavel: o pedido aberto fecha no mesmo lote.
// Devolve { ops, aposGravar } ou { erro } quando quem salva nao pode fechar.
export function comPedidoNaEdicao(ops, depois) {
  const card = cardNoQuadro();
  if (!card || !card.transferenciaId) return { ops, aposGravar: () => {} };
  const dados = {
    responsavelEmail: "responsavelEmail" in depois ? depois.responsavelEmail : card.responsavelEmail,
    departamento: card.departamento
  };
  if (!precisaFecharPedido(card, dados)) return { ops, aposGravar: () => {} };
  const base = pedido || { id: card.transferenciaId, cardId: card.id, cardTitulo: card.titulo, departamento: card.departamento,
    deEmail: card.responsavelEmail, paraEmail: "", pedidoPor: "" };
  const status = statusFechamentoJunto(base, eu());
  if (!status) return { erro: "Há um pedido de transferência aberto. Desista dele antes de trocar o responsável." };
  return {
    ops: comPedidoFechado(ops, { pedidoId: card.transferenciaId, cardId: card.id, status, usuario: eu(), col: colTransf }),
    aposGravar: () => registrarTransferencia(base, acaoDoFechamento(status), eu())
  };
}

// Finalizar/cancelar o projeto: o card sai do quadro e o pedido fecha (cancelada).
export function comPedidoAoFechar(ops, card) {
  if (!card || !card.transferenciaId) return { ops, aposGravar: () => {} };
  const base = pedido && pedido.id === card.transferenciaId ? pedido
    : { id: card.transferenciaId, cardId: card.id, cardTitulo: card.titulo, departamento: card.departamento,
        deEmail: card.responsavelEmail, paraEmail: "", pedidoPor: "" };
  return {
    ops: comPedidoFechado(ops, { pedidoId: card.transferenciaId, cardId: card.id, status: "cancelada", usuario: eu(), col: colTransf }),
    aposGravar: () => registrarTransferencia(base, "cancelou_transf", eu())
  };
}

/* ---------------- Ligacao ---------------- */

export function iniciarTransferencias(estado) {
  est = estado;
  $("passarBtn").addEventListener("click", abrirPassar);
  $("fecharPassar").addEventListener("click", fecharPassar);
  $("enviarPassar").addEventListener("click", enviarPedido);
  $("desistirBtn").addEventListener("click", desistir);
  $("historicoBox").addEventListener("toggle", () => { if ($("historicoBox").open) carregarHistorico(); });
  document.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" && $("overlayPassar").classList.contains("show")) fecharPassar();
  });
}
