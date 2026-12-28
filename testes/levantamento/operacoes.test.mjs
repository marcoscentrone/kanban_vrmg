// Operacoes de gravacao projeto+card como listas puras.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AGORA, opsCriarProjeto, opsLiberar, opsEditarProjeto, opsFinalizar, opsCancelar,
  opsReabrir, opsTrocarResponsavelCard, opsExcluirCadastrado, opsSalvarCardLigado
} from "../../levantamento/js/operacoes.js";
import { dadosParaArquivo } from "../../js/arquivo.js";

const col = { cards: "kanban_cards", finalizados: "cards_finalizados", cancelados: "cards_cancelados" };
const P = "levantamento/dados/projetos";
const A = "levantamento/dados/auditoria";
const usuario = { email: "sup@x", nome: "Sup" };
const ana = { email: "ana@x", nome: "Ana" };
const depto = { colunas: [{ id: "demanda", nome: "Demanda" }, { id: "fim", nome: "Fim" }], subtarefasPadrao: ["Kick-off"] };
const dados = { razaoSocial: "CLIENTE LTDA", cnpj: "11222333000181", dataInicio: "2026-12-17", dataPrevista: "2027-01-20" };

const projetoLiberado = {
  razaoSocial: "CLIENTE LTDA", cnpj: "11222333000181", situacao: 1, responsavelEmail: "ana@x",
  responsavelNome: "Ana", criadoPor: "sup@x", kanbanCardId: "k1", dataInicio: "2026-12-17", dataPrevista: "2027-01-20"
};
const card = {
  id: "k1", titulo: "Migração - CLIENTE LTDA", descricao: "", coluna: "fim", departamento: "MIGRACAO",
  responsavel: "Ana", responsavelEmail: "ana@x", prioridade: "media", inicioPrevisto: "", fimPrevisto: "",
  finalizadoEm: null, criadoPor: "sup@x", criadoEm: null, subtarefas: [], levantamentoId: "p1"
};

test("criar com responsavel", () => {
  const ops = opsCriarProjeto({ projetoId: "p1", cardId: "k1", auditId: "a1", dados, responsavel: ana, departamento: depto, usuario, col });
  assert.equal(ops.length, 3);
  const [proj, c, aud] = ops;
  assert.equal(proj.tipo, "set"); assert.equal(proj.caminho, `${P}/p1`);
  assert.equal(proj.dados.situacao, 1);
  assert.equal(proj.dados.kanbanCardId, "k1");
  assert.equal(proj.dados.responsavelEmail, "ana@x");
  assert.equal(proj.dados.criadoPor, "sup@x");
  assert.equal(proj.dados.dataCadastro, AGORA);
  assert.deepEqual(proj.dados.origem, { tipo: "manual", id: "" });
  assert.ok(!("tipoProjetoId" in proj.dados));
  assert.equal(c.tipo, "set"); assert.equal(c.caminho, "kanban_cards/k1");
  assert.equal(c.dados.levantamentoId, "p1"); assert.equal(c.dados.responsavelEmail, "ana@x");
  assert.equal(aud.caminho, `${A}/a1`); assert.equal(aud.dados.acao, "criar");
  assert.equal(aud.dados.porEmail, "sup@x"); assert.equal(aud.dados.em, AGORA);
});

test("criar sem responsavel", () => {
  const ops = opsCriarProjeto({ projetoId: "p1", cardId: "k1", auditId: "a1", dados, responsavel: null, departamento: depto, usuario, col });
  assert.equal(ops.length, 2);
  assert.equal(ops[0].dados.situacao, 0);
  assert.equal(ops[0].dados.responsavelEmail, "");
  assert.ok(!("kanbanCardId" in ops[0].dados));
  assert.equal(ops[1].dados.acao, "criar");
  assert.ok(!ops.some((o) => o.caminho.startsWith("kanban_cards")));
});

test("liberar", () => {
  const projeto = { ...projetoLiberado, situacao: 0, responsavelEmail: "", responsavelNome: "" };
  delete projeto.kanbanCardId;
  const ops = opsLiberar({ projetoId: "p1", projeto, cardId: "k9", responsavel: ana, departamento: depto, usuario, col });
  assert.equal(ops.length, 2);
  assert.deepEqual(ops[0], {
    tipo: "update", caminho: `${P}/p1`,
    dados: { situacao: 1, responsavelEmail: "ana@x", responsavelNome: "Ana", kanbanCardId: "k9", atualizadoEm: AGORA }
  });
  assert.equal(ops[1].tipo, "set"); assert.equal(ops[1].caminho, "kanban_cards/k9");
  assert.equal(ops[1].dados.titulo, "Migração - CLIENTE LTDA");
  assert.equal(ops[1].dados.criadoPor, "sup@x");
});

test("opsEditarProjeto só inclui campos alterados", () => {
  const ops = opsEditarProjeto({ projetoId: "p1", antes: { ...projetoLiberado, quantidadeLoja: 1 }, depois: { ...projetoLiberado, quantidadeLoja: 3 }, col });
  assert.deepEqual(ops, [{ tipo: "update", caminho: `${P}/p1`, dados: { quantidadeLoja: 3, atualizadoEm: AGORA } }]);
});

test("editar razao social de projeto liberado atualiza titulo do card", () => {
  const ops = opsEditarProjeto({ projetoId: "p1", antes: projetoLiberado, depois: { ...projetoLiberado, razaoSocial: "NOVO NOME" }, col });
  assert.deepEqual(ops[1], { tipo: "update", caminho: "kanban_cards/k1", dados: { titulo: "Migração - NOVO NOME", atualizadoEm: AGORA } });
});

test("editar datas atualiza inicioPrevisto/fimPrevisto do card", () => {
  const ops = opsEditarProjeto({ projetoId: "p1", antes: projetoLiberado, depois: { ...projetoLiberado, dataInicio: "2027-01-02", dataPrevista: "2027-02-03" }, col });
  assert.deepEqual(ops[1].dados, { inicioPrevisto: "2027-01-02", fimPrevisto: "2027-02-03", atualizadoEm: AGORA });
});

test("editar responsavel atualiza responsavel/responsavelEmail do card", () => {
  const ops = opsEditarProjeto({ projetoId: "p1", antes: projetoLiberado, depois: { ...projetoLiberado, responsavelEmail: "beto@x", responsavelNome: "Beto" }, col });
  assert.deepEqual(ops[1].dados, { responsavel: "Beto", responsavelEmail: "beto@x", atualizadoEm: AGORA });
});

test("projeto em situacao 0 nao gera op de card", () => {
  const antes = { ...projetoLiberado, situacao: 0, responsavelEmail: "" }; delete antes.kanbanCardId;
  const ops = opsEditarProjeto({ projetoId: "p1", antes, depois: { ...antes, razaoSocial: "OUTRO" }, col });
  assert.equal(ops.length, 1);
});

test("finalizar", () => {
  const ops = opsFinalizar({ projetoId: "p1", projeto: projetoLiberado, card, auditId: "a2", usuario: ana, col });
  assert.deepEqual(ops.map((o) => [o.tipo, o.caminho]), [
    ["set", "cards_finalizados/k1"], ["delete", "kanban_cards/k1"], ["update", `${P}/p1`], ["set", `${A}/a2`]
  ]);
  assert.equal(ops[0].dados.levantamentoId, "p1");
  assert.equal(ops[0].dados.status, "finalizado");
  assert.equal(ops[0].dados.arquivadoEm, AGORA);
  assert.equal(ops[0].dados.arquivadoPor, "ana@x");
  assert.deepEqual(ops[2].dados, { situacao: 2, atualizadoEm: AGORA });
  assert.equal(ops[3].dados.acao, "finalizar");
});

test("cancelar", () => {
  const ops = opsCancelar({ projetoId: "p1", projeto: projetoLiberado, card, auditId: "a3", usuario: ana, col });
  assert.equal(ops[0].caminho, "cards_cancelados/k1");
  assert.equal(ops[0].dados.status, "cancelado");
  assert.deepEqual(ops[2].dados, { situacao: 3, atualizadoEm: AGORA });
  assert.equal(ops[3].dados.acao, "cancelar");
});

test("reabrir", () => {
  const ops = opsReabrir({ projetoId: "p1", cardArquivado: card, colArquivo: "cards_finalizados", colunaFinalId: "fim", col });
  assert.deepEqual(ops.map((o) => [o.tipo, o.caminho]), [
    ["set", "kanban_cards/k1"], ["delete", "cards_finalizados/k1"], ["update", `${P}/p1`]
  ]);
  assert.equal(ops[0].dados.levantamentoId, "p1");
  assert.equal(ops[0].dados.finalizadoEm, AGORA); // voltou para a ultima coluna
  assert.equal(ops[0].dados.atualizadoEm, AGORA);
  assert.ok(!("status" in ops[0].dados));
  assert.deepEqual(ops[2].dados, { situacao: 1, atualizadoEm: AGORA });
});

test("trocar responsavel no card", () => {
  const ops = opsTrocarResponsavelCard({ card, novo: { email: "beto@x", nome: "Beto" }, col });
  assert.deepEqual(ops, [
    { tipo: "update", caminho: "kanban_cards/k1", dados: { responsavel: "Beto", responsavelEmail: "beto@x", atualizadoEm: AGORA } },
    { tipo: "update", caminho: `${P}/p1`, dados: { responsavelEmail: "beto@x", responsavelNome: "Beto", atualizadoEm: AGORA } }
  ]);
});

test("excluir cadastrado apaga projeto, itens, subitens e senha", () => {
  const ops = opsExcluirCadastrado({ projetoId: "p1", itemIds: ["i1"], subitemIds: ["s1"], checklistIds: ["t01"] });
  assert.deepEqual(ops.map((o) => [o.tipo, o.caminho]), [
    ["delete", `${P}/p1/itens/i1`], ["delete", `${P}/p1/subitens/s1`], ["delete", `${P}/p1/checklist/t01`],
    ["delete", `${P}/p1/privado/senhaBanco`], ["delete", `${P}/p1`]
  ]);
});

test("dadosParaArquivo sem levantamentoId nao cria o campo", () => {
  const { levantamentoId, ...semLigacao } = card;
  assert.ok(!("levantamentoId" in dadosParaArquivo(semLigacao)));
  assert.equal(dadosParaArquivo(card).levantamentoId, "p1");
});

// Modal do Kanban num card ligado.
const modal = {
  titulo: "Migração - CLIENTE LTDA", descricao: "obs", departamento: "MIGRACAO",
  responsavel: "Ana", responsavelEmail: "ana@x", prioridade: "alta",
  subtarefas: [], inicioPrevisto: "", fimPrevisto: ""
};

test("salvar card ligado sem trocar responsavel: so o card", () => {
  const ops = opsSalvarCardLigado({ card, dados: modal, col });
  assert.deepEqual(ops, [{ tipo: "update", caminho: "kanban_cards/k1", dados: { ...modal, atualizadoEm: AGORA } }]);
});

test("salvar card ligado trocando responsavel: card uma vez + projeto, no mesmo lote", () => {
  const ops = opsSalvarCardLigado({ card, dados: { ...modal, responsavel: "Beto", responsavelEmail: "beto@x" }, col });
  assert.equal(ops.length, 2);
  assert.deepEqual(ops[0], {
    tipo: "update", caminho: "kanban_cards/k1",
    dados: { ...modal, responsavel: "Beto", responsavelEmail: "beto@x", atualizadoEm: AGORA }
  });
  assert.deepEqual(ops[1], {
    tipo: "update", caminho: `${P}/p1`,
    dados: { responsavelEmail: "beto@x", responsavelNome: "Beto", atualizadoEm: AGORA }
  });
});

import { opsMarcarItem } from "../../levantamento/js/operacoes.js";

test("marcar item existente: update so do campo", () => {
  const ops = opsMarcarItem({ projetoId: "p1", id: "i1", atual: { possui: 1 }, campo: "migrado", valor: true });
  assert.deepEqual(ops, [{ tipo: "update", caminho: `${P}/p1/itens/i1`, dados: { migrado: true } }]);
});

test("marcar item novo: cria com o possui escolhido e caixas desmarcadas", () => {
  const ops = opsMarcarItem({ projetoId: "p1", id: "i1", atual: null, campo: "possui", valor: 1 });
  assert.deepEqual(ops, [{ tipo: "set", caminho: `${P}/p1/itens/i1`,
    dados: { projetoId: "p1", possui: 1, migrado: false, validado: false, atualizado: false, observacao: "" } }]);
});

test("marcar subitem novo: leva itemId e nao tem atualizado", () => {
  const ops = opsMarcarItem({ projetoId: "p1", subitem: true, id: "s1", itemId: "i1", atual: undefined, campo: "possui", valor: 3 });
  assert.deepEqual(ops, [{ tipo: "set", caminho: `${P}/p1/subitens/s1`,
    dados: { projetoId: "p1", itemId: "i1", possui: 3, migrado: false, validado: false, observacao: "" } }]);
});

test("marcar item novo sem possui: erro (a tela pede o possui antes)", () => {
  assert.throws(() => opsMarcarItem({ projetoId: "p1", id: "i1", atual: null, campo: "migrado", valor: true }));
});

import { opsSalvarItemCatalogo, opsSalvarSistema, opsExcluirItemCatalogo, opsListaDoProjeto, opsTirarDoProjeto } from "../../levantamento/js/operacoes.js";
const D = "levantamento/dados";

test("item do catalogo: grava o item e cada subitem (so a descricao); excluido apaga", () => {
  const ops = opsSalvarItemCatalogo({
    itemId: "i1",
    dados: { descricao: "Produtos", tipoItem: 1, temAtualizado: false, observacao: "" },
    subitens: [{ id: "s1", descricao: "Balanca", perguntar: true }],
    excluidos: ["s9"]
  });
  assert.deepEqual(ops, [
    { tipo: "set", caminho: `${D}/catalogoItens/i1`, dados: { descricao: "Produtos", tipoItem: 1, temAtualizado: false, observacao: "" } },
    { tipo: "set", caminho: `${D}/catalogoItens/i1/catalogoSubitens/s1`, dados: { descricao: "Balanca" } },
    { tipo: "delete", caminho: `${D}/catalogoItens/i1/catalogoSubitens/s9` }
  ]);
});

test("item do catalogo: grava a posicao quando ha uma", () => {
  const [op] = opsSalvarItemCatalogo({ itemId: "i1", dados: { descricao: "Produtos", tipoItem: 1, ordem: 3 } });
  assert.equal(op.dados.ordem, 3);
  const [sem] = opsSalvarItemCatalogo({ itemId: "i1", dados: { descricao: "Produtos", tipoItem: 1, ordem: undefined } });
  assert.equal("ordem" in sem.dados, false);
});

test("subitem do catalogo: grava a posicao quando ha uma", () => {
  const [, a, b] = opsSalvarItemCatalogo({ itemId: "i1", dados: { descricao: "Produtos", tipoItem: 1 },
    subitens: [{ id: "s1", descricao: "EAN", ordem: 0 }, { id: "s2", descricao: "PESO" }] });
  assert.deepEqual(a.dados, { descricao: "EAN", ordem: 0 });
  assert.deepEqual(b.dados, { descricao: "PESO" });
});

test("excluir item do catalogo: apaga os subitens e o item", () => {
  assert.deepEqual(opsExcluirItemCatalogo({ itemId: "i1", subitemIds: ["s1", "s2"] }), [
    { tipo: "delete", caminho: `${D}/catalogoItens/i1/catalogoSubitens/s1` },
    { tipo: "delete", caminho: `${D}/catalogoItens/i1/catalogoSubitens/s2` },
    { tipo: "delete", caminho: `${D}/catalogoItens/i1` }
  ]);
});

test("lista do projeto: grava cada linha com projetoId e descricao", () => {
  const ops = opsListaDoProjeto({
    projetoId: "p1",
    itens: { i1: { descricao: "PRODUTOS", temAtualizado: true, migrado: false, validado: false, atualizado: false, observacao: "" } },
    subitens: { s1: { itemId: "i1", descricao: "EAN", possui: 1, migrado: false, validado: false, observacao: "" } }
  });
  assert.deepEqual(ops, [
    { tipo: "set", caminho: `${P}/p1/itens/i1`, dados: { projetoId: "p1", descricao: "PRODUTOS", temAtualizado: true, migrado: false, validado: false, atualizado: false, observacao: "" } },
    { tipo: "set", caminho: `${P}/p1/subitens/s1`, dados: { projetoId: "p1", itemId: "i1", descricao: "EAN", possui: 1, migrado: false, validado: false, observacao: "" } }
  ]);
});

test("tirar do projeto: apaga o item e os subitens dele", () => {
  assert.deepEqual(opsTirarDoProjeto({ projetoId: "p1", itemId: "i1", subitemIds: ["s1"] }), [
    { tipo: "delete", caminho: `${P}/p1/subitens/s1` },
    { tipo: "delete", caminho: `${P}/p1/itens/i1` }
  ]);
});

test("sistema: grava nome e marca de padrao; marca o novo e apaga o desmarcado", () => {
  const ops = opsSalvarSistema({
    sistemaId: "x",
    nome: "Sistema X",
    padrao: true,
    antes: { itens: new Set(["i1", "i2"]), subitens: new Map([["s1", "i1"], ["s2", "i1"]]) },
    depois: { itens: new Set(["i1", "i3"]), subitens: new Map([["s2", "i1"], ["s3", "i3"]]) }
  });
  assert.deepEqual(ops, [
    { tipo: "set", caminho: `${D}/sistemas/x`, dados: { nome: "Sistema X", padrao: true } },
    { tipo: "set", caminho: `${D}/sistemas/x/padraoItens/i3`, dados: {} },
    { tipo: "delete", caminho: `${D}/sistemas/x/padraoItens/i2` },
    { tipo: "set", caminho: `${D}/sistemas/x/padraoSubitens/s3`, dados: { itemId: "i3" } },
    { tipo: "delete", caminho: `${D}/sistemas/x/padraoSubitens/s1` }
  ]);
});

test("sistema novo sem marca de padrao grava padrao false", () => {
  const ops = opsSalvarSistema({ sistemaId: "y", nome: "Y", depois: { itens: new Set(["i1"]), subitens: new Map() } });
  assert.deepEqual(ops, [
    { tipo: "set", caminho: `${D}/sistemas/y`, dados: { nome: "Y", padrao: false } },
    { tipo: "set", caminho: `${D}/sistemas/y/padraoItens/i1`, dados: {} }
  ]);
});

import { opsCriarSistemaPadrao } from "../../levantamento/js/operacoes.js";

test("sistema Padrao: id fixo, nome Padrão e a marca", () => {
  assert.deepEqual(opsCriarSistemaPadrao(), [
    { tipo: "set", caminho: `${D}/sistemas/padrao`, dados: { nome: "Padrão", padrao: true } }
  ]);
});

import { opsTirarSubitemDoProjeto } from "../../levantamento/js/operacoes.js";

test("tirar subitem do projeto: apaga so o subitem", () => {
  assert.deepEqual(opsTirarSubitemDoProjeto({ projetoId: "p1", subitemId: "s1" }), [{ tipo: "delete", caminho: `${P}/p1/subitens/s1` }]);
});

// ---- Observacao por sistema (23/12/2026) ----
import { opsObsSistema } from "../../levantamento/js/operacoes.js";

test("opsObsSistema: grava novo, apaga esvaziado, ignora igual", () => {
  const antes = { itens: new Map([["i1", "a"], ["i2", "b"]]), subitens: new Map([["s1", { itemId: "i1", texto: "c" }]]) };
  const depois = { itens: new Map([["i1", "a"], ["i2", "  "], ["i3", " novo "]]), subitens: new Map([["s1", { itemId: "i1", texto: "d" }]]) };
  const ops = opsObsSistema({ sistemaId: "x", antes, depois });
  const S = `${D}/sistemas/x`;
  assert.deepEqual(ops.sort((a, b) => a.caminho.localeCompare(b.caminho)), [
    { tipo: "delete", caminho: `${S}/obsItens/i2` },
    { tipo: "set", caminho: `${S}/obsItens/i3`, dados: { observacao: "novo" } },
    { tipo: "set", caminho: `${S}/obsSubitens/s1`, dados: { itemId: "i1", observacao: "d" } }
  ]);
});

test("opsObsSistema: subitem esvaziado apaga; sem mudanca nao gera nada", () => {
  const antes = { itens: new Map(), subitens: new Map([["s1", { itemId: "i1", texto: "c" }]]) };
  const depois = { itens: new Map(), subitens: new Map([["s1", { itemId: "i1", texto: "" }]]) };
  assert.deepEqual(opsObsSistema({ sistemaId: "x", antes, depois }), [{ tipo: "delete", caminho: `${D}/sistemas/x/obsSubitens/s1` }]);
  assert.deepEqual(opsObsSistema({ sistemaId: "x", antes, depois: antes }), []);
});
