// Regras de negocio puras do Levantamento (sem Firebase).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  pendenciasFinalizacao, montarCard, emLotes,
  listaDoSistema, linhaAtiva, sistemaDoProjeto, nomeDeSistemaValido, temAndamento
} from "../../levantamento/js/negocio.js";
import {
  SIT_CADASTRADO, SIT_LIBERADO, SIT_CONCLUIDO, SIT_CANCELADO, SITUACOES_PROJETO
} from "../../levantamento/js/modelo.js";

const SIM = 1, NAO = 2, VERIFICAR = 3;
const ok = { migrado: true, validado: true, atualizado: true };

const catalogo = {
  produtos: { descricao: "Produtos", temAtualizado: true, subitens: { reforma: { descricao: "Reforma tributária" } } },
  clientes: { descricao: "Clientes", temAtualizado: true, subitens: {} },
  credito: { descricao: "Crédito rotativo", temAtualizado: false, subitens: {} },
  validade: { descricao: "Validade do estoque", temAtualizado: true, subitens: {} }
};

function base(extra = {}) {
  return {
    subtarefas: [{ id: "s1", nome: "Kick-off", estado: "feito" }],
    itens: {
      produtos: { possui: SIM, ...ok },
      clientes: { possui: SIM, ...ok },
      credito: { possui: SIM, migrado: true, validado: true, atualizado: false },
      validade: { possui: NAO, migrado: false, validado: false, atualizado: false }
    },
    subitens: { reforma: { itemId: "produtos", possui: SIM, migrado: true, validado: true } },
    catalogo,
    colunaCard: "finalizado",
    colunaFinal: "finalizado",
    ...extra
  };
}

test("situacoes novas do projeto", () => {
  assert.deepEqual([SIT_CADASTRADO, SIT_LIBERADO, SIT_CONCLUIDO, SIT_CANCELADO], [0, 1, 2, 3]);
  assert.deepEqual(SITUACOES_PROJETO.map((s) => s.descricao), ["CADASTRADO", "LIBERADO", "CONCLUIDO", "CANCELADO"]);
});

test("pendencias: tudo concluido nao tem pendencia", () => {
  assert.deepEqual(pendenciasFinalizacao(base()), []);
});

test("pendencias: card fora da ultima coluna", () => {
  assert.ok(pendenciasFinalizacao(base({ colunaCard: "fazendo" }))
    .includes("Mova o card para a última coluna do Kanban primeiro"));
});

test("pendencias: subtarefa nao feita", () => {
  const p = pendenciasFinalizacao(base({
    subtarefas: [{ id: "s1", nome: "Kick-off", estado: "feito" }, { id: "s2", nome: "Instalação do servidor", estado: "fazendo" }]
  }));
  assert.ok(p.includes('Subtarefa "Instalação do servidor" não está feita'));
});

test("pendencias: item SIM sem validado", () => {
  const b = base(); b.itens.clientes = { possui: SIM, migrado: true, validado: false, atualizado: true };
  assert.ok(pendenciasFinalizacao(b).includes("Clientes: falta validar"));
});

test("pendencias: item SIM sem migrado, validado e atualizado", () => {
  const b = base(); b.itens.clientes = { possui: SIM, migrado: false, validado: false, atualizado: false };
  assert.ok(pendenciasFinalizacao(b).includes("Clientes: falta migrar, validar, atualizar"));
});

test("pendencias: item sem temAtualizado nao cobra atualizado", () => {
  assert.deepEqual(pendenciasFinalizacao(base()), []); // credito: atualizado false, temAtualizado false
});

test("pendencias: item VERIFICAR bloqueia", () => {
  const b = base(); b.itens.validade = { possui: VERIFICAR, migrado: false, validado: false, atualizado: false };
  assert.ok(pendenciasFinalizacao(b).includes("Validade do estoque: possui está VERIFICAR"));
});

test("pendencias: item NAO nao conta", () => {
  const b = base(); b.itens.clientes = { possui: NAO, migrado: false, validado: false, atualizado: false };
  assert.deepEqual(pendenciasFinalizacao(b), []);
});

test("pendencias: subitem SIM de item NAO nao conta", () => {
  const b = base();
  b.itens.produtos = { possui: NAO, migrado: false, validado: false, atualizado: false };
  b.subitens.reforma = { itemId: "produtos", possui: SIM, migrado: false, validado: false };
  assert.deepEqual(pendenciasFinalizacao(b), []);
});

test("pendencias: subitem nao conta (nem SIM sem validar, nem VERIFICAR)", () => {
  const b = base(); b.subitens.reforma = { itemId: "produtos", possui: SIM, migrado: true, validado: false };
  assert.deepEqual(pendenciasFinalizacao(b), []);
  b.subitens.reforma = { itemId: "produtos", possui: VERIFICAR };
  assert.deepEqual(pendenciasFinalizacao(b), []);
});

test("pendencias: item SIM sem atualizado, com temAtualizado", () => {
  const cat = { produtos: { descricao: "PRODUTOS", temAtualizado: true, subitens: {} } };
  const p = pendenciasFinalizacao(base({ catalogo: cat, itens: { produtos: { possui: SIM, migrado: true, validado: true, atualizado: false } }, subitens: {} }));
  assert.deepEqual(p, ["PRODUTOS: falta atualizar"]);
});

test("pendencias: item sem possui bloqueia", () => {
  const cat = { produtos: { descricao: "PRODUTOS", temAtualizado: true, subitens: {} } };
  const p = pendenciasFinalizacao(base({ catalogo: cat, itens: { produtos: { descricao: "PRODUTOS", migrado: false } }, subitens: {} }));
  assert.deepEqual(p, ["PRODUTOS: possui não respondido"]);
});

test("pendencias: projeto sem itens nao finaliza", () => {
  assert.deepEqual(pendenciasFinalizacao(base({ itens: {}, subitens: {} })), ["Escolha o sistema do cliente para trazer os itens"]);
});

test("pendencias: item excluido do catalogo (e seus subitens) fica fora", () => {
  const b = base();
  b.itens.sumiu = { descricao: "SUMIU", possui: VERIFICAR };
  b.subitens.x = { itemId: "sumiu", descricao: "X", possui: VERIFICAR };
  assert.deepEqual(pendenciasFinalizacao(b), []);
});

test("pendencias: catalogo com item que nao esta na lista nao conta", () => {
  const b = base(); delete b.itens.clientes;
  assert.deepEqual(pendenciasFinalizacao(b), []);
});

// ---- Lista propria do projeto ----
const CAT = {
  i1: { descricao: "PRODUTOS", temAtualizado: true, subitens: { s1: { descricao: "EAN" }, s2: { descricao: "PESO" } } },
  i2: { descricao: "CLIENTES", temAtualizado: false, subitens: {} }
};
const padraoDe = (itens, subs) => ({ itens: new Set(itens), subitens: new Map(subs) });

test("listaDoSistema: sistema migrado traz possui SIM", () => {
  const r = listaDoSistema({ catalogo: CAT, padrao: padraoDe(["i1"], [["s1", "i1"]]), possui: SIM, itensAtuais: {}, subitensAtuais: {} });
  assert.deepEqual(r, {
    itens: { i1: { descricao: "PRODUTOS", temAtualizado: true, possui: SIM, migrado: false, validado: false, atualizado: false, observacao: "" } },
    subitens: { s1: { itemId: "i1", descricao: "EAN", possui: SIM, migrado: false, validado: false, observacao: "" } }
  });
});

test("listaDoSistema: sem possui (Incluir item) traz em branco", () => {
  const r = listaDoSistema({ catalogo: CAT, padrao: padraoDe(["i2"], []), itensAtuais: {}, subitensAtuais: {} });
  assert.deepEqual(r.itens, { i2: { descricao: "CLIENTES", temAtualizado: false, migrado: false, validado: false, atualizado: false, observacao: "" } });
  assert.ok(!("possui" in r.itens.i2));
});

test("listaDoSistema: o que ja esta na lista nao volta (trocar de sistema nao muda nada)", () => {
  const r = listaDoSistema({
    catalogo: CAT, padrao: padraoDe(["i1", "i2"], [["s1", "i1"], ["s2", "i1"]]), possui: SIM,
    itensAtuais: { i1: { possui: NAO, observacao: "x" } }, subitensAtuais: { s1: { itemId: "i1", possui: NAO } }
  });
  assert.deepEqual(Object.keys(r.itens), ["i2"]);
  assert.deepEqual(Object.keys(r.subitens), ["s2"]);
});

test("listaDoSistema: id fora do catalogo e ignorado", () => {
  const r = listaDoSistema({ catalogo: CAT, padrao: padraoDe(["zz"], [["s9", "i1"], ["s1", "zz"]]), possui: SIM, itensAtuais: {}, subitensAtuais: {} });
  assert.deepEqual(r, { itens: {}, subitens: {} });
});

test("listaDoSistema: subitem marcado traz o item dele junto", () => {
  const r = listaDoSistema({ catalogo: CAT, padrao: padraoDe([], [["s1", "i1"]]), possui: SIM, itensAtuais: {}, subitensAtuais: {} });
  assert.deepEqual(Object.keys(r.itens), ["i1"]);
});

test("linhaAtiva", () => {
  assert.equal(linhaAtiva("i1", null, CAT), true);
  assert.equal(linhaAtiva("zz", null, CAT), false);
  assert.equal(linhaAtiva("i1", "s1", CAT), true);
  assert.equal(linhaAtiva("i1", "s9", CAT), false);
  assert.equal(linhaAtiva("zz", "s1", CAT), false);
});

test("sistemaDoProjeto: item nao migrado com subitem migrado entra com o subitem", () => {
  const r = sistemaDoProjeto({ catalogo: CAT, itens: { i1: { migrado: false } }, subitens: { s1: { itemId: "i1", migrado: true }, s2: { itemId: "i1", migrado: false } } });
  assert.deepEqual(r, { itens: ["i1"], subitens: [["s1", "i1"]] });
});

test("sistemaDoProjeto: item migrado, subitem nao: so o item", () => {
  const r = sistemaDoProjeto({ catalogo: CAT, itens: { i1: { migrado: true }, i2: { migrado: false } }, subitens: { s1: { itemId: "i1", migrado: false } } });
  assert.deepEqual(r, { itens: ["i1"], subitens: [] });
});

test("sistemaDoProjeto: linha inativa fica fora", () => {
  const r = sistemaDoProjeto({ catalogo: CAT, itens: { zz: { migrado: true } }, subitens: { s9: { itemId: "i1", migrado: true } } });
  assert.deepEqual(r, { itens: [], subitens: [] });
});

test("nomeDeSistemaValido", () => {
  assert.equal(nomeDeSistemaValido("  ", []), "Informe o nome do sistema.");
  assert.equal(nomeDeSistemaValido("alterdata", [{ nome: "ALTERDATA" }]), "Já existe um sistema com este nome.");
  assert.equal(nomeDeSistemaValido(" Alterdata ", [{ nome: "alterdata" }]), "Já existe um sistema com este nome.");
  assert.equal(nomeDeSistemaValido("A".repeat(61), []), "O nome do sistema pode ter até 60 letras.");
  assert.equal(nomeDeSistemaValido("SIAD", [{ nome: "ALTERDATA" }]), "");
});

test("temAndamento: so migrado, validado, atualizado ou observacao contam (Possui nao)", () => {
  assert.equal(temAndamento("i1", { i1: { possui: SIM, migrado: false, observacao: "" } }, { s1: { itemId: "i1", possui: NAO } }), false);
  assert.equal(temAndamento("i1", { i1: { observacao: "" } }, { s1: { itemId: "i1", observacao: "anotado" } }), true);
  assert.equal(temAndamento("i1", { i1: { observacao: "  " } }, {}), false);
  assert.equal(temAndamento("i1", { i1: { atualizado: true } }, {}), true);
  assert.equal(temAndamento("i1", { i1: {} }, { s1: { itemId: "i1", validado: true } }), true);
  assert.equal(temAndamento("i1", { i1: {} }, { s1: { itemId: "outro", migrado: true } }), false);
  assert.equal(temAndamento("i9", {}, {}), false);
});

const AGORA = { agora: true };
const depto = { colunas: [{ id: "demanda", nome: "Demanda" }, { id: "fim", nome: "Fim" }], subtarefasPadrao: ["Kick-off", "Migração padrão"] };

test("montarCard", () => {
  const card = montarCard({
    projetoId: "p1", razaoSocial: "SUPERMERCADO EXEMPLO LTDA", responsavel: { email: "ana@x", nome: "Ana" },
    dataInicio: "2026-12-17", dataPrevista: "2027-01-20", departamento: depto, criadoPor: "sup@x", AGORA
  });
  assert.deepEqual(card, {
    titulo: "Migração - SUPERMERCADO EXEMPLO LTDA",
    descricao: "",
    departamento: "MIGRACAO",
    coluna: "demanda",
    responsavel: "Ana",
    responsavelEmail: "ana@x",
    prioridade: "media",
    subtarefas: [{ id: "s1", nome: "Kick-off", estado: "pendente" }, { id: "s2", nome: "Migração padrão", estado: "pendente" }],
    inicioPrevisto: "2026-12-17",
    fimPrevisto: "2027-01-20",
    finalizadoEm: null,
    levantamentoId: "p1",
    criadoPor: "sup@x",
    criadoEm: AGORA,
    atualizadoEm: AGORA
  });
});

test("montarCard corta o título em 200", () => {
  const card = montarCard({
    projetoId: "p1", razaoSocial: "A".repeat(250), responsavel: { email: "a@x", nome: "A" },
    dataInicio: "", dataPrevista: "", departamento: {}, criadoPor: "a@x", AGORA
  });
  assert.equal(card.titulo.length, 200);
});

test("emLotes", () => {
  assert.deepEqual(emLotes(Array.from({ length: 13 }, (_, i) => i)).map((l) => l.length), [6, 6, 1]);
  assert.deepEqual(emLotes([]), []);
});

import { nomeDoEmail, situacaoNaLista } from "../../levantamento/js/negocio.js";

test("nomeDoEmail igual ao do quadro", () => {
  assert.equal(nomeDoEmail("marcos.centrone@vr.com.br"), "Marcos Centrone");
  assert.equal(nomeDoEmail(""), "");
});

test("situacaoNaLista: coluna do card, ou a situacao do projeto", () => {
  const dep = { colunas: [{ id: "demanda", nome: "Demanda" }, { id: "fazendo", nome: "Fazendo" }] };
  assert.equal(situacaoNaLista({ situacao: 1 }, { coluna: "fazendo" }, dep), "Fazendo");
  assert.equal(situacaoNaLista({ situacao: 0 }, null, dep), "Cadastrado");
  assert.equal(situacaoNaLista({ situacao: 2 }, null, dep), "Finalizado");
  assert.equal(situacaoNaLista({ situacao: 3 }, null, dep), "Cancelado");
  assert.equal(situacaoNaLista({ situacao: 1 }, null, dep), "—");
  assert.equal(situacaoNaLista({ situacao: 1 }, { coluna: "sumiu" }, dep), "—");
});

import { formatarCnpj, dataBr } from "../../levantamento/js/negocio.js";

test("formatarCnpj e dataBr", () => {
  assert.equal(formatarCnpj("11222333000181"), "11.222.333/0001-81");
  assert.equal(formatarCnpj("123"), "123");
  assert.equal(dataBr("2027-01-20"), "20/01/2027");
  assert.equal(dataBr(""), "—");
});

import { mostrarNosLiberados } from "../../levantamento/js/negocio.js";

test("liberados: finalizado e cancelado saem da lista, salvo se escolhidos no filtro", () => {
  assert.equal(mostrarNosLiberados("Fazendo", ""), true);
  assert.equal(mostrarNosLiberados("Finalizado", ""), false);
  assert.equal(mostrarNosLiberados("Cancelado", ""), false);
  assert.equal(mostrarNosLiberados("Finalizado", "Finalizado"), true);
  assert.equal(mostrarNosLiberados("Fazendo", "Finalizado"), false);
});

// Revisao final C1: itens e subitens chegam por duas escutas; ninguem decide
// (finalizar, aplicar padrao) com so uma delas.
import { juntarItens } from "../../levantamento/js/negocio.js";

test("juntarItens so entrega quando itens e subitens chegaram", () => {
  const chegar = juntarItens();
  assert.equal(chegar("subitens", { s1: { possui: "VERIFICAR" } }), null);
  assert.deepEqual(chegar("itens", { i1: { possui: "SIM" } }),
    { itens: { i1: { possui: "SIM" } }, subitens: { s1: { possui: "VERIFICAR" } } });
  assert.deepEqual(chegar("itens", {}), { itens: {}, subitens: { s1: { possui: "VERIFICAR" } } });
});

// ---- Tela Sistemas: lista de marcar ----
import { padraoDosDocs, marcarNoPadrao } from "../../levantamento/js/negocio.js";

test("padraoDosDocs: documento existir = marcado", () => {
  const p = padraoDosDocs([{ id: "i1" }, { id: "i2" }], [{ id: "s1", itemId: "i1" }]);
  assert.deepEqual([...p.itens], ["i1", "i2"]);
  assert.deepEqual([...p.subitens], [["s1", "i1"]]);
});

test("marcarNoPadrao: marcar subitem marca o item", () => {
  const p = marcarNoPadrao({ itens: new Set(), subitens: new Map() }, { itemId: "i1", subId: "s1", marcado: true });
  assert.deepEqual([...p.itens], ["i1"]);
  assert.deepEqual([...p.subitens], [["s1", "i1"]]);
});

test("marcarNoPadrao: desmarcar o item desmarca os subitens dele", () => {
  const antes = { itens: new Set(["i1", "i2"]), subitens: new Map([["s1", "i1"], ["s2", "i2"]]) };
  const p = marcarNoPadrao(antes, { itemId: "i1", marcado: false });
  assert.deepEqual([...p.itens], ["i2"]);
  assert.deepEqual([...p.subitens], [["s2", "i2"]]);
  assert.deepEqual([...antes.itens], ["i1", "i2"]); // nao muda o recebido
});

test("marcarNoPadrao: desmarcar subitem deixa o item marcado", () => {
  const p = marcarNoPadrao({ itens: new Set(["i1"]), subitens: new Map([["s1", "i1"]]) }, { itemId: "i1", subId: "s1", marcado: false });
  assert.deepEqual([...p.itens], ["i1"]);
  assert.deepEqual([...p.subitens], []);
});

import { oferecerTrazer } from "../../levantamento/js/negocio.js";

test("oferecerTrazer: projeto com sistema e sem linha ativa", () => {
  const cat = { i1: { descricao: "A", subitens: {} } };
  assert.equal(oferecerTrazer({ sistemaId: "s1", itens: {}, catalogo: cat }), true);
  assert.equal(oferecerTrazer({ sistemaId: "s1", itens: { zz: {} }, catalogo: cat }), true); // so linha excluida
  assert.equal(oferecerTrazer({ sistemaId: "s1", itens: { i1: {} }, catalogo: cat }), false);
  assert.equal(oferecerTrazer({ sistemaId: "", itens: {}, catalogo: cat }), false);
});

import { subTemAndamento } from "../../levantamento/js/negocio.js";

test("subTemAndamento: Possui nao conta", () => {
  assert.equal(subTemAndamento({ itemId: "i1", possui: SIM }), false);
  assert.equal(subTemAndamento({ itemId: "i1", migrado: true }), true);
  assert.equal(subTemAndamento({ itemId: "i1", observacao: " ok " }), true);
  assert.equal(subTemAndamento(undefined), false);
});

// ---- Sistema Padrao: todo o cadastro (23/12/2026) ----
import { padraoDoCatalogo, ehSistemaPadrao, ordenarSistemas, faltaSistemaPadrao } from "../../levantamento/js/negocio.js";
import { SISTEMA_PADRAO } from "../../levantamento/js/modelo.js";

test("Padrao: todos os itens e subitens do cadastro, na ordem do cadastro", () => {
  const p = padraoDoCatalogo(CAT);
  assert.deepEqual([...p.itens], ["i1", "i2"]);
  assert.deepEqual([...p.subitens], [["s1", "i1"], ["s2", "i1"]]);
  assert.deepEqual(padraoDoCatalogo(null), { itens: new Set(), subitens: new Map() });
});

test("Padrao: o sistema de id padrao traz tudo com possui VERIFICAR", () => {
  assert.equal(SISTEMA_PADRAO, "padrao");
  assert.equal(ehSistemaPadrao("padrao"), true);
  assert.equal(ehSistemaPadrao("s1"), false);
  const r = listaDoSistema({ catalogo: CAT, padrao: padraoDoCatalogo(CAT), possui: comoTrazer("padrao", "padrao").possui, itensAtuais: {}, subitensAtuais: {} });
  assert.deepEqual(Object.keys(r.itens), ["i1", "i2"]);
  assert.deepEqual(Object.keys(r.subitens), ["s1", "s2"]);
  assert.equal(r.itens.i1.possui, 3);
  assert.equal(r.subitens.s1.possui, 3);
});

test("sistemas: Padrao primeiro, depois por nome; avisa quando o Padrao falta", () => {
  const l = [{ id: "b", nome: "SIAD" }, { id: "padrao", nome: "Padrão" }, { id: "a", nome: "ARIUS" }];
  assert.deepEqual(ordenarSistemas(l).map((s) => s.id), ["padrao", "a", "b"]);
  assert.equal(faltaSistemaPadrao(l), false);
  assert.equal(faltaSistemaPadrao([{ id: "a", nome: "Padrão" }]), true);
});

// ---- Editar projeto: "Padrão do sistema" ou "Tudo" (23/12/2026) ----
import { comoTrazer, quandoTrazer } from "../../levantamento/js/negocio.js";

test("como trazer: marcados com SIM; Tudo e sistema Padrao trazem o cadastro todo com VERIFICAR", () => {
  assert.deepEqual(comoTrazer("s1", "padrao"), { todoCadastro: false, possui: SIM });
  assert.deepEqual(comoTrazer("s1", "tudo"), { todoCadastro: true, possui: VERIFICAR });
  assert.deepEqual(comoTrazer("padrao", "tudo"), { todoCadastro: true, possui: VERIFICAR });
  assert.deepEqual(comoTrazer("padrao", "padrao"), { todoCadastro: true, possui: VERIFICAR });
  const r = listaDoSistema({ catalogo: CAT, padrao: padraoDoCatalogo(CAT), possui: comoTrazer("s1", "tudo").possui, itensAtuais: {}, subitensAtuais: {} });
  assert.deepEqual(Object.keys(r.itens), ["i1", "i2"]);
  assert.equal(r.itens.i1.possui, 3); // marcado ou nao no sistema: VERIFICAR
  assert.equal(r.subitens.s2.possui, 3);
});

test("quando trazer: escolher sistema traz; trocar pergunta; mesmo sistema so com Tudo; pendente traz", () => {
  const q = (o) => quandoTrazer({ anterior: "", novo: "", modo: "padrao", pendente: null, ...o });
  assert.equal(q({ novo: "s1" }), "sim");
  assert.equal(q({ anterior: "s1", novo: "s2" }), "perguntar");
  assert.equal(q({ anterior: "s1", novo: "s1" }), "nao");
  assert.equal(q({ anterior: "s1", novo: "s1", modo: "tudo" }), "sim");
  assert.equal(q({ anterior: "padrao", novo: "padrao", modo: "tudo" }), "nao"); // o Padrao ja trouxe tudo
  assert.equal(q({ anterior: "s1", novo: "s1", pendente: "s1" }), "sim");
  assert.equal(q({ anterior: "s1", novo: "" }), "nao");
});

// ---- Incluir item: subitens marcados conforme o padrao do sistema (23/12/2026) ----
import { marcadosAoIncluir } from "../../levantamento/js/negocio.js";

test("incluir item: marca os subitens do padrao do sistema; sistema Padrao ou sem sistema marca todos", () => {
  const todos = ["s1", "s2", "s3"];
  assert.deepEqual([...marcadosAoIncluir("sis1", todos, new Set(["s2", "zz"]))], ["s2"]);
  assert.deepEqual([...marcadosAoIncluir("sis1", todos, new Set())], []);
  assert.deepEqual([...marcadosAoIncluir("padrao", todos, new Set())], todos);
  assert.deepEqual([...marcadosAoIncluir("", todos, new Set())], todos);
});

// ---- Observacao por sistema (23/12/2026) ----
import { obsDosDocs, OBS_VAZIA } from "../../levantamento/js/negocio.js";

test("obsDosDocs: ignora texto vazio ou so espacos", () => {
  const o = obsDosDocs([{ id: "i1", observacao: "ver EAN" }, { id: "i2", observacao: "  " }], [{ id: "s1", itemId: "i1", observacao: "x" }]);
  assert.deepEqual([...o.itens], [["i1", "ver EAN"]]);
  assert.deepEqual(o.subitens.get("s1"), { itemId: "i1", texto: "x" });
  assert.equal(OBS_VAZIA().itens.size, 0);
});

test("listaDoSistema: linha nova leva a observacao do sistema", () => {
  const obs = { itens: new Map([["i1", "ver EAN"]]), subitens: new Map([["s1", { itemId: "i1", texto: "x" }]]) };
  const r = listaDoSistema({ catalogo: CAT, padrao: padraoDe(["i1", "i2"], [["s1", "i1"], ["s2", "i1"]]), possui: SIM, obs, itensAtuais: {}, subitensAtuais: {} });
  assert.equal(r.itens.i1.observacao, "ver EAN");
  assert.equal(r.subitens.s1.observacao, "x");
  assert.equal(r.itens.i2.observacao, "");
  assert.equal(r.subitens.s2.observacao, "");
  const sem = listaDoSistema({ catalogo: CAT, padrao: padraoDe(["i1"], []), possui: SIM, itensAtuais: {}, subitensAtuais: {} });
  assert.equal(sem.itens.i1.observacao, "");
});

test("listaDoSistema: linha ja no projeto nao recebe observacao", () => {
  const obs = { itens: new Map([["i1", "ver EAN"]]), subitens: new Map() };
  const r = listaDoSistema({ catalogo: CAT, padrao: padraoDe(["i1"], []), possui: SIM, obs, itensAtuais: { i1: { observacao: "do cliente" } }, subitensAtuais: {} });
  assert.equal(r.itens.i1, undefined);
});

import { marcasLiberadas } from "../../levantamento/js/negocio.js";

test("marcas (migrado, validado, atualizado) so com Possui SIM; subitem tambem depende do item", () => {
  assert.equal(marcasLiberadas(1), true, "SIM");
  assert.equal(marcasLiberadas(2), false, "NAO");
  assert.equal(marcasLiberadas(3), false, "VERIFICAR");
  assert.equal(marcasLiberadas(null), false, "sem resposta");
  assert.equal(marcasLiberadas(undefined), false, "sem resposta");
  assert.equal(marcasLiberadas(1, 1), true, "subitem SIM com item SIM");
  assert.equal(marcasLiberadas(1, 3), false, "subitem SIM com item VERIFICAR");
  assert.equal(marcasLiberadas(3, 1), false, "subitem VERIFICAR com item SIM");
});
