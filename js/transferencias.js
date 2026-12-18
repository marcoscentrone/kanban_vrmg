/* ==========================================================================
   transferencias.js - Passar a tarefa a um colega, com aceite
   --------------------------------------------------------------------------
   Modulo puro (sem Firebase): monta as listas de operacoes que a tela grava
   num lote (levantamento/js/executar.js) e que os testes de regras executam.
   Um pedido por vez: o card guarda o id do pedido pendente (transferenciaId).
   ========================================================================== */

import { AGORA } from "../levantamento/js/operacoes.js";
import { caminhoProjeto } from "../levantamento/js/modelo.js";

export const MAX_MOTIVO = 200;
export const STATUS_FINAIS = ["aceita", "recusada", "desistida", "cancelada"];

const update = (caminho, dados) => ({ tipo: "update", caminho, dados });

// Mensagem do que impede o pedido, ou null.
export function validarPedido({ card, para, motivo }) {
  if (!card.responsavelEmail) return "Esta tarefa não tem responsável para passar.";
  if (card.transferenciaId) return "Já existe um pedido aberto para esta tarefa.";
  if (!para) return "Escolha o colega.";
  if (para.email === card.responsavelEmail) return "O colega já é o responsável.";
  const m = String(motivo || "").trim();
  if (!m || m.length > MAX_MOTIVO) return `Escreva o motivo (até ${MAX_MOTIVO} caracteres).`;
  return null;
}

// Pedido pendente + o card apontando para ele (mesmo lote).
export function opsPedirTransferencia({ pedidoId, card, para, motivo, usuario, col }) {
  return [
    { tipo: "set", caminho: `${col.transferencias}/${pedidoId}`, dados: {
      cardId: card.id,
      cardTitulo: card.titulo || "",
      departamento: card.departamento || "",
      inicioPrevisto: card.inicioPrevisto || "",
      fimPrevisto: card.fimPrevisto || "",
      levantamentoId: card.levantamentoId || "",
      deEmail: card.responsavelEmail,
      deNome: card.responsavel || "",
      paraEmail: para.email,
      paraNome: para.nome || "",
      motivo: String(motivo).trim(),
      pedidoPor: usuario.email,
      pedidoEm: AGORA,
      status: "pendente",
      respondidoPor: "",
      respondidoEm: null
    } },
    update(`${col.cards}/${card.id}`, { transferenciaId: pedidoId, atualizadoEm: AGORA })
  ];
}

// Aceite: o colega vira o responsavel do card (e do projeto ligado).
export function opsAceitarTransferencia({ pedido, usuario, col }) {
  const ops = [
    update(`${col.transferencias}/${pedido.id}`, { status: "aceita", respondidoPor: usuario.email, respondidoEm: AGORA }),
    update(`${col.cards}/${pedido.cardId}`, {
      responsavel: pedido.paraNome || "", responsavelEmail: pedido.paraEmail, transferenciaId: "", atualizadoEm: AGORA
    })
  ];
  if (pedido.levantamentoId) {
    ops.push(update(caminhoProjeto(pedido.levantamentoId), {
      responsavelEmail: pedido.paraEmail, responsavelNome: pedido.paraNome || "", atualizadoEm: AGORA
    }));
  }
  return ops;
}

// Recusar, desistir ou cancelar. cardId null: o lote ja tira o card do quadro.
export function opsFecharTransferencia({ pedidoId, cardId, status, usuario, col }) {
  if (!["recusada", "desistida", "cancelada"].includes(status)) throw new Error(`Status inválido: ${status}`);
  const ops = [update(`${col.transferencias}/${pedidoId}`, { status, respondidoPor: usuario.email, respondidoEm: AGORA })];
  if (cardId) ops.push(update(`${col.cards}/${cardId}`, { transferenciaId: "", atualizadoEm: AGORA }));
  return ops;
}

// ---- Apoio as telas (puro) ----

// Cadastros (kanban_acessos) -> colegas de um departamento: [{ email, nome }].
// O nome vem de fora (nomeDoEmail) para este modulo nao depender da tela.
export function filtrarColegas(docs, departamento, nomeDe = (email) => email) {
  const mapa = new Map();
  for (const d of docs || []) {
    const email = String(d.email || d.id || "").toLowerCase();
    if (!email.includes("@") || !(d.departamentos || []).includes(departamento)) continue;
    mapa.set(email, { email, nome: nomeDe(email) });
  }
  return [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

// array-contains-any aceita no maximo 30 valores.
export function fatiar30(lista) {
  return (lista || []).slice(0, 30);
}

// Linhas da auditoria do Kanban para um passo do pedido. responsavelEmail e
// quem tinha a tarefa; no aceite, uma segunda linha para o novo responsavel
// (cada um ve a trilha das proprias tarefas).
export function linhasAuditoriaTransferencia(pedido, acao) {
  const linha = {
    tarefaId: pedido.cardId,
    tarefaTitulo: pedido.cardTitulo || "",
    departamento: pedido.departamento || "",
    responsavelEmail: String(pedido.deEmail || "").toLowerCase(),
    acao,
    alvo: "responsavel",
    campo: "responsavel",
    de: pedido.deEmail || "",
    para: acao === "pediu_transf" ? `${pedido.paraEmail} — ${pedido.motivo || ""}` : (pedido.paraEmail || "")
  };
  if (acao !== "aceitou_transf") return [linha];
  return [linha, { ...linha, responsavelEmail: String(pedido.paraEmail || "").toLowerCase() }];
}
