// Regras de negocio puras do Levantamento (sem Firebase).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  pendenciasFinalizacao, itemPreenchido, aplicarPadraoSistema, montarCard, emLotes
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

test("pendencias: subitem SIM sem validado de item SIM bloqueia", () => {
  const b = base(); b.subitens.reforma = { itemId: "produtos", possui: SIM, migrado: true, validado: false };
  const p = pendenciasFinalizacao(b);
  assert.ok(p.includes("Produtos › Reforma tributária: falta validar"));
  assert.ok(!p.some((x) => x.includes("Reforma") && x.includes("atualizar")));
});

test("itemPreenchido", () => {
  assert.equal(itemPreenchido({ possui: 2, migrado: false, validado: false, atualizado: false, observacao: "" }, 2), false);
  assert.equal(itemPreenchido({ possui: 1, migrado: false, validado: false, atualizado: false, observacao: "" }, 2), true);
  assert.equal(itemPreenchido({ possui: 2, migrado: true, validado: false, atualizado: false, observacao: "" }, 2), true);
  assert.equal(itemPreenchido({ possui: 2, migrado: false, validado: false, atualizado: false, observacao: "x" }, 2), true);
});

const vazio = (possui) => ({ possui, migrado: false, validado: false, atualizado: false, observacao: "" });

test("aplicarPadraoSistema: primeira vez cria todos do padrao", () => {
  const r = aplicarPadraoSistema({ itensAtuais: {}, padraoAnterior: {}, padraoNovo: { produtos: { possui: SIM }, clientes: { possui: NAO } } });
  assert.deepEqual(r, { produtos: vazio(SIM), clientes: vazio(NAO) });
});

test("aplicarPadraoSistema: nao mexe nos ja preenchidos", () => {
  const r = aplicarPadraoSistema({
    itensAtuais: { produtos: { ...vazio(SIM), migrado: true }, clientes: vazio(NAO) },
    padraoAnterior: { produtos: { possui: SIM }, clientes: { possui: NAO } },
    padraoNovo: { produtos: { possui: NAO }, clientes: { possui: SIM } }
  });
  assert.deepEqual(r, { clientes: vazio(SIM) });
});

test("aplicarPadraoSistema aplicado duas vezes dá o mesmo resultado", () => {
  const args = { itensAtuais: {}, padraoAnterior: {}, padraoNovo: { produtos: { possui: SIM } } };
  const r1 = aplicarPadraoSistema(args);
  const r2 = aplicarPadraoSistema({ itensAtuais: r1, padraoAnterior: {}, padraoNovo: args.padraoNovo });
  assert.deepEqual({ ...r1, ...r2 }, r1);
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

// ---- CNPJ repetido no novo projeto ----
import { avisoCnpjRepetido } from "../../levantamento/js/negocio.js";
const proj = (extra) => ({ razaoSocial: "ACME", cnpj: "11222333000181", situacao: SIT_LIBERADO, responsavelNome: "Ana", ...extra });

test("cnpj repetido: avisa com o cliente e o responsavel, mesmo com mascara", () => {
  assert.equal(avisoCnpjRepetido([proj()], "11.222.333/0001-81"),
    "Já existe projeto em andamento com este CNPJ:\n- ACME (responsável: Ana)\n\nCriar mesmo assim?");
});
test("cnpj repetido: lista todos; sem responsavel fica aguardando liberacao", () => {
  assert.equal(avisoCnpjRepetido([proj(), proj({ razaoSocial: "ACME FILIAL", situacao: SIT_CADASTRADO, responsavelNome: "" })], "11222333000181"),
    "Já existe projeto em andamento com este CNPJ:\n- ACME (responsável: Ana)\n- ACME FILIAL (aguardando liberação)\n\nCriar mesmo assim?");
});
test("cnpj repetido: finalizado, cancelado, outro CNPJ e sem CNPJ nao avisam", () => {
  assert.equal(avisoCnpjRepetido([proj({ situacao: SIT_CONCLUIDO }), proj({ situacao: SIT_CANCELADO }), proj({ cnpj: "00000000000191" }), proj({ cnpj: undefined })], "11222333000181"), null);
  assert.equal(avisoCnpjRepetido([proj({ cnpj: "" })], ""), null);
});
