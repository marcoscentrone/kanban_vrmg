// Transferencia de responsavel com aceite: validacao e listas de operacoes.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validarPedido, opsPedirTransferencia, opsAceitarTransferencia, opsFecharTransferencia
} from "../../js/transferencias.js";
import { AGORA } from "../../levantamento/js/operacoes.js";

const col = { cards: "kanban_cards", transferencias: "kanban_transferencias" };
const ana = { email: "ana@x.com", nome: "Ana" };
const beto = { email: "beto@x.com", nome: "Beto" };
const card = {
  id: "c1", titulo: "Migração - X", departamento: "MIGRACAO", inicioPrevisto: "2026-12-01", fimPrevisto: "2026-12-31",
  responsavel: "Ana", responsavelEmail: "ana@x.com", transferenciaId: ""
};

test("validarPedido: as cinco mensagens", () => {
  assert.equal(validarPedido({ card: { ...card, responsavelEmail: "" }, para: beto, motivo: "ferias" }),
    "Esta tarefa não tem responsável para passar.");
  assert.equal(validarPedido({ card: { ...card, transferenciaId: "t9" }, para: beto, motivo: "ferias" }),
    "Já existe um pedido aberto para esta tarefa.");
  assert.equal(validarPedido({ card, para: null, motivo: "ferias" }), "Escolha o colega.");
  assert.equal(validarPedido({ card, para: ana, motivo: "ferias" }), "O colega já é o responsável.");
  assert.equal(validarPedido({ card, para: beto, motivo: "   " }), "Escreva o motivo (até 200 caracteres).");
});

test("validarPedido: card antigo sem transferenciaId passa; motivo 200 passa, 201 nao", () => {
  const { transferenciaId, ...antigo } = card;
  assert.equal(validarPedido({ card: antigo, para: beto, motivo: "ferias" }), null);
  assert.equal(validarPedido({ card, para: beto, motivo: "a".repeat(200) }), null);
  assert.equal(validarPedido({ card, para: beto, motivo: "a".repeat(201) }), "Escreva o motivo (até 200 caracteres).");
});

test("pedir: cria o pedido pendente e marca o card", () => {
  const ops = opsPedirTransferencia({ pedidoId: "t1", card, para: beto, motivo: "  ferias  ", usuario: ana, col });
  assert.deepEqual(ops, [
    { tipo: "set", caminho: "kanban_transferencias/t1", dados: {
      cardId: "c1", cardTitulo: "Migração - X", departamento: "MIGRACAO",
      inicioPrevisto: "2026-12-01", fimPrevisto: "2026-12-31", levantamentoId: "",
      deEmail: "ana@x.com", deNome: "Ana", paraEmail: "beto@x.com", paraNome: "Beto",
      motivo: "ferias", pedidoPor: "ana@x.com", pedidoEm: AGORA, status: "pendente",
      respondidoPor: "", respondidoEm: null
    } },
    { tipo: "update", caminho: "kanban_cards/c1", dados: { transferenciaId: "t1", atualizadoEm: AGORA } }
  ]);
});

const pedido = { id: "t1", cardId: "c1", levantamentoId: "", deEmail: "ana@x.com", paraEmail: "beto@x.com", paraNome: "Beto" };

test("aceitar card comum: pedido e card", () => {
  assert.deepEqual(opsAceitarTransferencia({ pedido, usuario: beto, col }), [
    { tipo: "update", caminho: "kanban_transferencias/t1", dados: { status: "aceita", respondidoPor: "beto@x.com", respondidoEm: AGORA } },
    { tipo: "update", caminho: "kanban_cards/c1", dados: { responsavel: "Beto", responsavelEmail: "beto@x.com", transferenciaId: "", atualizadoEm: AGORA } }
  ]);
});

test("aceitar card ligado: leva o projeto junto", () => {
  const ops = opsAceitarTransferencia({ pedido: { ...pedido, levantamentoId: "p1" }, usuario: beto, col });
  assert.equal(ops.length, 3);
  assert.deepEqual(ops[2], { tipo: "update", caminho: "levantamento/dados/projetos/p1",
    dados: { responsavelEmail: "beto@x.com", responsavelNome: "Beto", atualizadoEm: AGORA } });
});

test("fechar: com card limpa o transferenciaId; sem card so o pedido", () => {
  const com = opsFecharTransferencia({ pedidoId: "t1", cardId: "c1", status: "recusada", usuario: beto, col });
  assert.deepEqual(com, [
    { tipo: "update", caminho: "kanban_transferencias/t1", dados: { status: "recusada", respondidoPor: "beto@x.com", respondidoEm: AGORA } },
    { tipo: "update", caminho: "kanban_cards/c1", dados: { transferenciaId: "", atualizadoEm: AGORA } }
  ]);
  assert.equal(opsFecharTransferencia({ pedidoId: "t1", cardId: null, status: "cancelada", usuario: ana, col }).length, 1);
  assert.throws(() => opsFecharTransferencia({ pedidoId: "t1", cardId: "c1", status: "aceita", usuario: ana, col }));
});

import { filtrarColegas, fatiar30, linhasAuditoriaTransferencia } from "../../js/transferencias.js";

test("filtrarColegas: so quem tem o departamento, por nome, sem repetir", () => {
  const docs = [
    { id: "zeca@x.com", departamentos: ["MIGRACAO"] },
    { id: "ana@x.com", email: "Ana@x.com", departamentos: ["MIGRACAO", "SUPORTE"] },
    { id: "carla@x.com", departamentos: ["COMERCIAL"] },
    { id: "semdep@x.com" },
    { id: "ana@x.com", departamentos: ["MIGRACAO"] }
  ];
  assert.deepEqual(filtrarColegas(docs, "MIGRACAO").map((p) => p.email), ["ana@x.com", "zeca@x.com"]);
});

test("fatiar30: corta a lista em 30 (limite do array-contains-any)", () => {
  const lista = Array.from({ length: 35 }, (_, i) => `D${i}`);
  assert.equal(fatiar30(lista).length, 30);
  assert.deepEqual(fatiar30(["A"]), ["A"]);
  assert.deepEqual(fatiar30(undefined), []);
});

const pedidoAud = { cardId: "c1", cardTitulo: "T", departamento: "MIGRACAO", deEmail: "ana@x.com", paraEmail: "beto@x.com", motivo: "ferias" };

test("auditoria: pedido leva o motivo; responsavelEmail e quem tinha a tarefa", () => {
  const [l] = linhasAuditoriaTransferencia(pedidoAud, "pediu_transf");
  assert.deepEqual(l, { tarefaId: "c1", tarefaTitulo: "T", departamento: "MIGRACAO", responsavelEmail: "ana@x.com",
    acao: "pediu_transf", alvo: "responsavel", campo: "responsavel", de: "ana@x.com", para: "beto@x.com — ferias" });
});

test("auditoria: aceite grava uma linha so, no nome do novo responsavel", () => {
  const linhas = linhasAuditoriaTransferencia(pedidoAud, "aceitou_transf");
  assert.equal(linhas.length, 1);
  assert.equal(linhas[0].responsavelEmail, "beto@x.com");
  assert.equal(linhas[0].de, "ana@x.com");
  assert.equal(linhasAuditoriaTransferencia(pedidoAud, "recusou_transf").length, 1);
});

import { textoTransferencia } from "../../js/transferencias.js";
test("auditoria: texto da transferencia mostra so o nome antes do @", () => {
  assert.equal(textoTransferencia({ acao: "pediu_transf", de: "ruan.esteves@vr.com.br", para: "marcos@vr.com.br — ferias da ana@x.com" }),
    "pediu para passar a tarefa de ruan.esteves para marcos — ferias da ana@x.com");
  assert.equal(textoTransferencia({ acao: "aceitou_transf", de: "ruan.esteves@vr.com.br", para: "marcos@vr.com.br" }),
    "aceitou a tarefa passada por ruan.esteves");
  assert.equal(textoTransferencia({ acao: "recusou_transf", de: "a@x.com" }), "recusou a tarefa passada por a");
  assert.equal(textoTransferencia({ acao: "desistiu_transf", para: "b@x.com" }), "desistiu de passar a tarefa para b");
  assert.equal(textoTransferencia({ acao: "cancelou_transf", para: "b@x.com" }), "cancelou o pedido de passar a tarefa para b");
  assert.equal(textoTransferencia({ acao: "alterou" }), null);
});

// ---- Apoio as telas do Kanban (Task 4) ----
import {
  podePedirTransferencia, podeDesistir, statusFechamentoJunto, precisaFecharPedido,
  comPedidoFechado, acaoDoFechamento
} from "../../js/transferencias.js";

const quem = (email, permissao = {}) => ({ email, permissao: { admin: false, supervisor: false, departamentos: ["MIGRACAO"], ...permissao } });
const anaU = quem("ana@x.com");
const betoU = quem("beto@x.com");
const supU = quem("sup@x.com", { supervisor: true });
const supOutro = quem("sc@x.com", { supervisor: true, departamentos: ["COMERCIAL"] });
const adminU = quem("adm@x.com", { admin: true, departamentos: [] });

test("podePedirTransferencia: responsavel, supervisor do depto ou admin; com responsavel e sem pedido", () => {
  assert.equal(podePedirTransferencia(card, anaU), true);
  assert.equal(podePedirTransferencia(card, supU), true);
  assert.equal(podePedirTransferencia(card, adminU), true);
  assert.equal(podePedirTransferencia(card, betoU), false);
  assert.equal(podePedirTransferencia(card, supOutro), false);
  assert.equal(podePedirTransferencia({ ...card, responsavelEmail: "" }, adminU), false);
  assert.equal(podePedirTransferencia({ ...card, transferenciaId: "t9" }, anaU), false);
  assert.equal(podePedirTransferencia(card, null), false);
});

const pedidoAberto = { id: "t1", cardId: "c1", departamento: "MIGRACAO", deEmail: "ana@x.com", paraEmail: "beto@x.com", pedidoPor: "sup@x.com" };

test("podeDesistir: quem pediu, o responsavel, o supervisor do depto ou o admin", () => {
  assert.equal(podeDesistir(pedidoAberto, anaU), true);
  assert.equal(podeDesistir(pedidoAberto, supU), true);
  assert.equal(podeDesistir(pedidoAberto, adminU), true);
  assert.equal(podeDesistir({ ...pedidoAberto, pedidoPor: "zeca@x.com" }, quem("zeca@x.com")), true);
  assert.equal(podeDesistir(pedidoAberto, betoU), false);
  assert.equal(podeDesistir(pedidoAberto, supOutro), false);
  assert.equal(podeDesistir(null, anaU), false);
});

test("statusFechamentoJunto: supervisor/admin cancelam; quem pediu ou o responsavel desistem; os demais nao", () => {
  assert.equal(statusFechamentoJunto(pedidoAberto, supU), "cancelada");
  assert.equal(statusFechamentoJunto(pedidoAberto, adminU), "cancelada");
  assert.equal(statusFechamentoJunto(pedidoAberto, anaU), "desistida");
  assert.equal(statusFechamentoJunto(pedidoAberto, betoU), null);
});

test("acaoDoFechamento: status -> acao da auditoria", () => {
  assert.equal(acaoDoFechamento("cancelada"), "cancelou_transf");
  assert.equal(acaoDoFechamento("desistida"), "desistiu_transf");
  assert.equal(acaoDoFechamento("recusada"), "recusou_transf");
});

test("precisaFecharPedido: so com pedido aberto e responsavel (e-mail) ou departamento trocado", () => {
  const com = { ...card, transferenciaId: "t1" };
  assert.equal(precisaFecharPedido(card, { responsavelEmail: "beto@x.com", departamento: "MIGRACAO" }), false);
  assert.equal(precisaFecharPedido(com, { responsavelEmail: "ana@x.com", departamento: "MIGRACAO" }), false);
  assert.equal(precisaFecharPedido(com, { responsavelEmail: "beto@x.com", departamento: "MIGRACAO" }), true);
  assert.equal(precisaFecharPedido(com, { responsavelEmail: "", departamento: "MIGRACAO" }), true);
  assert.equal(precisaFecharPedido(com, { responsavelEmail: "ana@x.com", departamento: "SUPORTE" }), true);
});

test("comPedidoFechado: limpa o transferenciaId na MESMA escrita do card e fecha o pedido sem tocar no card", () => {
  const args = { pedidoId: "t1", cardId: "c1", status: "cancelada", usuario: supU, col };
  const fechar = { tipo: "update", caminho: "kanban_transferencias/t1", dados: { status: "cancelada", respondidoPor: "sup@x.com", respondidoEm: AGORA } };

  // update do card (troca direta / departamento)
  const upd = [{ tipo: "update", caminho: "kanban_cards/c1", dados: { responsavel: "Beto", atualizadoEm: AGORA } }];
  assert.deepEqual(comPedidoFechado(upd, args), [
    { tipo: "update", caminho: "kanban_cards/c1", dados: { responsavel: "Beto", atualizadoEm: AGORA, transferenciaId: "" } },
    fechar
  ]);
  assert.equal(upd[0].dados.transferenciaId, undefined, "nao altera a lista recebida");

  // card apagado (finalizar/cancelar): so o pedido entra
  const arq = [
    { tipo: "set", caminho: "cards_finalizados/c1", dados: { titulo: "x" } },
    { tipo: "delete", caminho: "kanban_cards/c1" }
  ];
  const r = comPedidoFechado(arq, args);
  assert.equal(r.length, 3);
  assert.deepEqual(r.slice(0, 2), arq);
  assert.deepEqual(r[2], fechar);
  assert.equal(r.filter((o) => o.caminho === "kanban_cards/c1").length, 1);

  // lote sem o card: entra o fechamento completo (pedido + card)
  const sem = comPedidoFechado([], args);
  assert.deepEqual(sem.map((o) => o.caminho), ["kanban_transferencias/t1", "kanban_cards/c1"]);
});

import { manterResponsavelComPedido } from "../../js/transferencias.js";

test("manterResponsavelComPedido: com pedido e mesmo nome, mantem o responsavel gravado (e-mail incluso)", () => {
  const com = { ...card, transferenciaId: "t1" };
  // usuario comum: a lista de cadastrados nao carrega e o e-mail viria ""
  assert.deepEqual(manterResponsavelComPedido(com, { titulo: "N", responsavel: " ana ", responsavelEmail: "" }),
    { titulo: "N", responsavel: "Ana", responsavelEmail: "ana@x.com" });
  // nome trocado: nao mexe
  const trocado = { responsavel: "Beto", responsavelEmail: "beto@x.com" };
  assert.deepEqual(manterResponsavelComPedido(com, trocado), trocado);
  // card sem pedido: exatamente como hoje
  const igual = { responsavel: "Ana", responsavelEmail: "" };
  assert.deepEqual(manterResponsavelComPedido(card, igual), igual);
});

// ---- Renomear departamento com pedido aberto ----
import { opsRenomearDepartamento } from "../../js/transferencias.js";
const colR = { cards: "kc", transferencias: "kt", departamentos: "kd", acessos: "ka" };
const AGORA_R = (await import("../../levantamento/js/operacoes.js")).AGORA;

test("renomear departamento: atualiza o nome, as tarefas e os acessos", () => {
  const ops = opsRenomearDepartamento({
    depId: "d1", de: "MIGRACAO", para: "IMPLANTACAO",
    cards: [{ id: "c1", departamento: "MIGRACAO" }, { id: "c2", departamento: "COMERCIAL" }],
    acessos: [{ id: "a@x.com", departamentos: ["COMERCIAL", "MIGRACAO"] }, { id: "b@x.com", departamentos: ["COMERCIAL"] }],
    usuario: { email: "adm@x.com" }, col: colR
  });
  assert.deepEqual(ops, [
    { tipo: "update", caminho: "kd/d1", dados: { nome: "IMPLANTACAO", atualizadoEm: AGORA_R } },
    { tipo: "update", caminho: "kc/c1", dados: { departamento: "IMPLANTACAO" } },
    { tipo: "update", caminho: "ka/a@x.com", dados: { departamentos: ["COMERCIAL", "IMPLANTACAO"], atualizadoEm: AGORA_R } }
  ]);
});

test("renomear departamento: card com pedido aberto cancela o pedido no mesmo lote", () => {
  const ops = opsRenomearDepartamento({
    depId: "d1", de: "MIGRACAO", para: "IMPLANTACAO",
    cards: [{ id: "c1", departamento: "MIGRACAO", transferenciaId: "p1" }, { id: "c2", departamento: "MIGRACAO", transferenciaId: "" }],
    acessos: [], usuario: { email: "adm@x.com" }, col: colR
  });
  assert.deepEqual(ops.find((o) => o.caminho === "kc/c1").dados, { departamento: "IMPLANTACAO", transferenciaId: "" });
  assert.deepEqual(ops.find((o) => o.caminho === "kc/c2").dados, { departamento: "IMPLANTACAO" });
  assert.deepEqual(ops.filter((o) => o.caminho.startsWith("kt/")),
    [{ tipo: "update", caminho: "kt/p1", dados: { status: "cancelada", respondidoPor: "adm@x.com", respondidoEm: AGORA_R } }]);
  assert.equal(ops.filter((o) => o.caminho === "kc/c1").length, 1);
});

import { erroRenomearDepartamento } from "../../js/transferencias.js";
test("renomear departamento: recusa se houver tarefa ligada ao Levantamento", () => {
  assert.equal(erroRenomearDepartamento("MIGRACAO", [{ departamento: "MIGRACAO", levantamentoId: "p1" }, { departamento: "MIGRACAO" }]),
    "\"MIGRACAO\" não pode ser renomeado: 1 tarefa(s) estão ligadas a projetos do Levantamento.");
  assert.equal(erroRenomearDepartamento("MIGRACAO", [{ departamento: "COMERCIAL", levantamentoId: "p1" }, { departamento: "MIGRACAO", levantamentoId: "" }]), null);
});
