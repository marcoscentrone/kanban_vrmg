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
