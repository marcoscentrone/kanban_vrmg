// Partes comuns do "Passar para..." no Quadro (js/kanban.js) e na tela do
// projeto (levantamento/js/projeto-transf.js). Sem Firebase: as gravacoes ficam
// em js/transferencias-dados.js. Testado em testes/kanban/passar-para.test.mjs.
import { escapeHtml, nomeDoEmail } from "./util.js";

export const ROTULO_STATUS = {
  pendente: "aguardando", aceita: "aceita", recusada: "recusada", desistida: "desistida", cancelada: "cancelada"
};

// Data de um Timestamp do Firestore: "18/12/2026 14:30".
export function dataHora(ts) {
  const d = ts && typeof ts.toDate === "function" ? ts.toDate() : null;
  if (!d) return "";
  return d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

export function htmlHistorico(pedidos) {
  if (!pedidos.length) return '<p class="transf-vazio">Nenhuma transferência registrada.</p>';
  return pedidos.map((p) => `
    <div class="transf-hist-item">
      <div class="transf-hist-linha">
        <span>${escapeHtml(dataHora(p.pedidoEm))}</span>
        <span class="transf-status s-${escapeHtml(p.status)}">${escapeHtml(ROTULO_STATUS[p.status] || p.status)}</span>
      </div>
      <div class="transf-hist-quem">${escapeHtml(p.deNome || nomeDoEmail(p.deEmail))} → ${escapeHtml(p.paraNome || nomeDoEmail(p.paraEmail))}</div>
      ${p.motivo ? `<div class="transf-hist-motivo">${escapeHtml(p.motivo)}</div>` : ""}
    </div>`).join("");
}

// Colegas que podem receber (sem o responsavel atual) e as <option> do select.
export function opcoesColegas(colegas, responsavelEmail) {
  const lista = colegas.filter((p) => p.email !== responsavelEmail);
  const html = lista.length
    ? '<option value="">— escolha o colega —</option>' +
      lista.map((p) => `<option value="${escapeHtml(p.email)}">${escapeHtml(p.nome)}</option>`).join("")
    : '<option value="">Ninguém mais neste departamento</option>';
  return { html, lista };
}
