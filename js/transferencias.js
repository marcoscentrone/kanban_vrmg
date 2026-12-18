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

// ---- Quem pode o que (espelha as regras; a regra e quem decide) ----
// usuario: { email, permissao: { admin, supervisor, departamentos } }.

function supervisiona(usuario, dep) {
  const p = (usuario && usuario.permissao) || {};
  return !!p.supervisor && !!dep && (p.departamentos || []).includes(dep);
}

function souAdminOuSupervisor(usuario, dep) {
  return !!(usuario && usuario.permissao && usuario.permissao.admin) || supervisiona(usuario, dep);
}

// "Passar para...": card com responsavel e sem pedido; o responsavel, o
// supervisor do departamento ou o admin.
export function podePedirTransferencia(card, usuario) {
  if (!card || !usuario || !card.responsavelEmail || card.transferenciaId) return false;
  return card.responsavelEmail === usuario.email || souAdminOuSupervisor(usuario, card.departamento);
}

// Desistir: quem pediu, o responsavel (deEmail), o supervisor ou o admin.
export function podeDesistir(pedido, usuario) {
  if (!pedido || !usuario) return false;
  return pedido.pedidoPor === usuario.email || pedido.deEmail === usuario.email
    || souAdminOuSupervisor(usuario, pedido.departamento);
}

// Status com que o pedido fecha quando a mesma gravacao troca o responsavel
// ou o departamento do card: supervisor/admin cancelam; quem pediu ou o
// responsavel desistem; os demais nao podem (null).
export function statusFechamentoJunto(pedido, usuario) {
  if (!pedido || !usuario) return null;
  if (souAdminOuSupervisor(usuario, pedido.departamento)) return "cancelada";
  if (podeDesistir(pedido, usuario)) return "desistida";
  return null;
}

// Acao da auditoria para cada status final.
export function acaoDoFechamento(status) {
  return { cancelada: "cancelou_transf", desistida: "desistiu_transf", recusada: "recusou_transf", aceita: "aceitou_transf" }[status];
}

// Salvar o card com pedido aberto e responsavel (e-mail) ou departamento
// trocado: o pedido fecha no mesmo lote.
export function precisaFecharPedido(card, dados) {
  if (!card || !card.transferenciaId) return false;
  return (dados.responsavelEmail || "") !== (card.responsavelEmail || "")
    || (dados.departamento || "") !== (card.departamento || "");
}

// Card com pedido aberto salvo com o MESMO nome de responsavel: mantem o
// responsavel gravado (nome e e-mail). Sem isto, quem nao le a lista de
// cadastrados (usuario comum) gravaria o e-mail "" e o pedido fecharia sem
// ninguem pedir. Card sem pedido: devolve os dados como vieram.
export function manterResponsavelComPedido(card, dados) {
  if (!card || !card.transferenciaId) return dados;
  const nome = String(dados.responsavel || "").trim().toLowerCase();
  if (!nome || nome !== String(card.responsavel || "").trim().toLowerCase()) return dados;
  return { ...dados, responsavel: card.responsavel, responsavelEmail: card.responsavelEmail };
}

// Junta o fechamento do pedido a um lote que ja mexe no card, com UMA escrita
// por card: o transferenciaId "" entra no update/set do card; se o lote apaga
// o card, so o pedido entra; se o lote nao toca o card, entra o fechamento
// completo (pedido + card). Nao altera a lista recebida.
export function comPedidoFechado(ops, { pedidoId, cardId, status, usuario, col }) {
  const caminhoCard = `${col.cards}/${cardId}`;
  const doCard = ops.find((op) => op.caminho === caminhoCard);
  const saida = ops.map((op) => (op === doCard && op.tipo !== "delete")
    ? { ...op, dados: { ...op.dados, transferenciaId: "" } }
    : op);
  return [...saida, ...opsFecharTransferencia({ pedidoId, cardId: doCard ? null : cardId, status, usuario, col })];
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
  // O aceite fica no nome de quem aceitou (o novo responsavel): uma linha so.
  if (acao === "aceitou_transf") linha.responsavelEmail = String(pedido.paraEmail || "").toLowerCase();
  return [linha];
}

// Na tela da auditoria mostra so o nome antes do @ (o e-mail inteiro continua gravado).
const antesDoArroba = (email) => String(email || "").split("@")[0];

export function textoTransferencia(reg) {
  switch (reg.acao) {
    case "pediu_transf": {
      const texto = String(reg.para || "");
      const i = texto.indexOf(" — ");
      const para = i < 0 ? antesDoArroba(texto) : antesDoArroba(texto.slice(0, i)) + texto.slice(i);
      return `pediu para passar a tarefa de ${antesDoArroba(reg.de)} para ${para}`;
    }
    case "aceitou_transf":  return `aceitou a tarefa passada por ${antesDoArroba(reg.de)}`;
    case "recusou_transf":  return `recusou a tarefa passada por ${antesDoArroba(reg.de)}`;
    case "desistiu_transf": return `desistiu de passar a tarefa para ${antesDoArroba(reg.para)}`;
    case "cancelou_transf": return `cancelou o pedido de passar a tarefa para ${antesDoArroba(reg.para)}`;
    default: return null;
  }
}

// Renomear um departamento propaga o NOME para as tarefas e os acessos. Um card
// com pedido aberto teria o departamento trocado com o pedido ainda apontando o
// nome antigo: o pedido e cancelado no mesmo lote.
// col: { cards, transferencias, departamentos, acessos }.
export function opsRenomearDepartamento({ depId, de, para, cards, acessos, usuario, col }) {
  let ops = [update(`${col.departamentos}/${depId}`, { nome: para, atualizadoEm: AGORA })];
  const tarefas = (cards || []).filter((c) => c.departamento === de);
  ops.push(...tarefas.map((c) => update(`${col.cards}/${c.id}`, { departamento: para })));
  for (const c of tarefas) {
    if (!c.transferenciaId) continue;
    ops = comPedidoFechado(ops, { pedidoId: c.transferenciaId, cardId: c.id, status: "cancelada", usuario, col });
  }
  ops.push(...(acessos || []).filter((a) => (a.departamentos || []).includes(de)).map((a) =>
    update(`${col.acessos}/${a.id}`, { departamentos: a.departamentos.map((n) => (n === de ? para : n)), atualizadoEm: AGORA })));
  return ops;
}

// Card ligado a um projeto do Levantamento nao muda de departamento (regra):
// o renomear e recusado antes, com o motivo.
export function erroRenomearDepartamento(de, cards) {
  const ligadas = (cards || []).filter((c) => c.departamento === de && c.levantamentoId).length;
  return ligadas ? `"${de}" não pode ser renomeado: ${ligadas} tarefa(s) estão ligadas a projetos do Levantamento.` : null;
}
