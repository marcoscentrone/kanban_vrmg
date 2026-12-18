/* ==========================================================================
   aceitar.js - "Projetos para voce aceitar" (lista de projetos)
   --------------------------------------------------------------------------
   Pedidos de transferencia pendentes para mim, de cards ligados a um projeto.
   Aceitar: o card e o projeto passam a ser meus (um lote). Recusar: nada muda.
   ========================================================================== */

import { db, COLECAO_CARDS, COLECAO_TRANSFERENCIAS } from "../../js/firebase-config.js";
import { escutarPedidosParaMim } from "../../js/transferencias-dados.js";
import { opsAceitarTransferencia, opsFecharTransferencia } from "../../js/transferencias.js";
import { registrarTransferencia } from "../../js/auditoria.js";
import { executarOps } from "./executar.js";
import { pronto } from "./lista.js";
import { entraNoLevantamento } from "./dados.js";
import { nomeDoEmail, dataBr } from "./negocio.js";

const $ = (id) => document.getElementById(id);
const col = { cards: COLECAO_CARDS, transferencias: COLECAO_TRANSFERENCIAS };
let pedidos = [];
let eu = null;
const ocupados = new Set(); // pedidos com aceite/recusa em andamento

function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function render() {
  $("blocoAceitar").style.display = pedidos.length ? "" : "none";
  $("nAceitar").textContent = pedidos.length;
  $("corpoAceitar").innerHTML = pedidos.map((p) => {
    const travado = ocupados.has(p.id) ? " disabled" : "";
    return `<tr>
      <td>${escapeHtml(p.cardTitulo)}</td>
      <td>${escapeHtml(p.deNome || p.deEmail)}</td>
      <td>${escapeHtml(p.motivo)}</td>
      <td>${dataBr(p.inicioPrevisto)}</td>
      <td>${dataBr(p.fimPrevisto)}</td>
      <td class="acoes">
        <button class="btn-primary btn-sm" type="button" data-aceitar="${escapeHtml(p.id)}"${travado}>Aceitar</button>
        <button class="link-btn" type="button" data-recusar="${escapeHtml(p.id)}"${travado}>Recusar</button>
      </td>
    </tr>`;
  }).join("");
}

async function responder(id, aceitar) {
  const p = pedidos.find((x) => x.id === id);
  if (!p || ocupados.has(id)) return;
  if (!aceitar && !confirm(`Recusar "${p.cardTitulo}"?\n\nO projeto continua com ${p.deNome || p.deEmail}.`)) return;
  ocupados.add(id);
  render();
  try {
    await executarOps(db, aceitar
      ? opsAceitarTransferencia({ pedido: p, usuario: eu, col })
      : opsFecharTransferencia({ pedidoId: p.id, cardId: p.cardId, status: "recusada", usuario: eu, col }));
    registrarTransferencia(p, aceitar ? "aceitou_transf" : "recusou_transf", eu);
  } catch (e) {
    console.error("[levantamento] falha ao responder o pedido:", e);
    alert(e.code === "permission-denied"
      ? "Não foi possível: o pedido pode ter sido fechado, ou você não está mais na MIGRACAO."
      : "Erro ao gravar. Verifique a conexão e tente novamente.");
  } finally {
    ocupados.delete(id);
    render();
  }
}

$("corpoAceitar").addEventListener("click", (ev) => {
  const a = ev.target.closest("[data-aceitar]");
  if (a) { responder(a.dataset.aceitar, true); return; }
  const r = ev.target.closest("[data-recusar]");
  if (r) responder(r.dataset.recusar, false);
});

pronto.then((logado) => {
  if (!logado || !entraNoLevantamento(logado.permissao)) return;
  eu = { email: logado.email, nome: nomeDoEmail(logado.email) };
  escutarPedidosParaMim(db, col, logado.email, (lista) => {
    pedidos = lista.filter((p) => p.levantamentoId);
    render();
  }, (e) => console.error("[levantamento] pedidos para mim:", e));
});
