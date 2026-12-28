// Checklist da migracao (levantamento/js/checklist-modelo.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CHECKLIST_INICIAL, validarCadastro, comEtapa, renomearEtapa, semEtapa, comTarefa, renomearTarefa,
  semTarefa, moverEtapa, moverTarefa, linhasDoChecklist, respostaNova, hojeISO, digitandoEm
} from "../../levantamento/js/checklist-modelo.js";
import { caminhoChecklist, caminhoChecklistProjeto } from "../../levantamento/js/modelo.js";

const cad = () => ({
  etapas: [
    { id: "e1", nome: "Etapa 1", tarefas: [{ id: "t1", descricao: "A" }, { id: "t2", descricao: "B" }, { id: "t3", descricao: "C" }] },
    { id: "e2", nome: "Etapa 2", tarefas: [{ id: "t4", descricao: "D" }] }
  ]
});

test("caminhos do checklist", () => {
  assert.equal(caminhoChecklist(), "levantamento/dados/checklist/atual");
  assert.equal(caminhoChecklistProjeto("p1", "t1"), "levantamento/dados/projetos/p1/checklist/t1");
});

test("checklist inicial: 5 etapas e as 53 atividades do Ruan, na ordem dele, valido", () => {
  const e = CHECKLIST_INICIAL.etapas;
  assert.deepEqual(e.map((x) => x.nome), [
    "Após Importar | Antes de Validar", "Após Validar | Antes de Atualizar",
    "Antes da Virada", "Durante a Virada", "Após Virada"
  ]);
  assert.deepEqual(e.map((x) => x.tarefas.length), [22, 14, 5, 10, 2]);
  assert.equal(e[0].tarefas[0].descricao, "TOTAIS DE PRODUTO");
  assert.equal(e[0].tarefas[17].descricao, "VERIFICAR [EANS DUPLICADOS]");
  assert.equal(e[4].tarefas[1].descricao, "REPROCESSAR VENDAS NA CONSISTENCIA");
  assert.equal(e[0].id, "e1");
  // Ids novos (a01..a53): as respostas das 28 tarefas antigas (t01..t28) nao
  // caem em tarefa errada; ficam inativas.
  assert.equal(e[0].tarefas[0].id, "a01");
  assert.equal(e[4].tarefas[1].id, "a53");
  assert.deepEqual(validarCadastro(CHECKLIST_INICIAL), []);
});

test("validarCadastro recusa nome vazio, longo e id repetido", () => {
  const vazio = cad(); vazio.etapas[0].nome = "   ";
  assert.ok(validarCadastro(vazio).length);
  const longo = cad(); longo.etapas[1].tarefas[0].descricao = "x".repeat(256);
  assert.ok(validarCadastro(longo).length);
  const repetido = cad(); repetido.etapas[1].tarefas[0].id = "t1";
  assert.ok(validarCadastro(repetido).length);
  const muitas = { etapas: Array.from({ length: 31 }, (_, i) => ({ id: "e" + i, nome: "E", tarefas: [] })) };
  assert.ok(validarCadastro(muitas).length);
  assert.deepEqual(validarCadastro(cad()), []);
});

test("edicoes devolvem cadastro novo e nao mexem no original", () => {
  const a = cad();
  const copia = structuredClone(a);
  assert.deepEqual(comEtapa(a, "e3", "  Nova  ").etapas.at(-1), { id: "e3", nome: "Nova", tarefas: [] });
  assert.equal(renomearEtapa(a, "e2", "X").etapas[1].nome, "X");
  assert.deepEqual(semEtapa(a, "e1").etapas.map((e) => e.id), ["e2"]);
  assert.deepEqual(comTarefa(a, "e2", "t9", " Z ").etapas[1].tarefas.at(-1), { id: "t9", descricao: "Z" });
  assert.equal(renomearTarefa(a, "e1", "t2", "BB").etapas[0].tarefas[1].descricao, "BB");
  assert.deepEqual(semTarefa(a, "e1", "t2").etapas[0].tarefas.map((t) => t.id), ["t1", "t3"]);
  assert.deepEqual(moverEtapa(a, "e2", "e1", false).etapas.map((e) => e.id), ["e2", "e1"]);
  assert.deepEqual(moverTarefa(a, "e1", "t3", "t1", false).etapas[0].tarefas.map((t) => t.id), ["t3", "t1", "t2"]);
  assert.deepEqual(a, copia);
});

test("moverTarefa so dentro da etapa", () => {
  const a = cad();
  assert.deepEqual(moverTarefa(a, "e1", "t1", "t4", true), a);
});

test("linhas sem respostas: tudo NAO", () => {
  const blocos = linhasDoChecklist(cad(), {});
  assert.deepEqual(blocos.map((b) => b.nome), ["Etapa 1", "Etapa 2"]);
  assert.deepEqual(blocos[0].linhas[0], { tarefaId: "t1", descricao: "A", feito: false, data: "", observacao: "", inativa: false });
});

test("linhas: resposta usada e tarefa que saiu do cadastro fica inativa", () => {
  const respostas = {
    t2: { etapa: "Etapa 1", descricao: "B", feito: true, data: "2026-12-28", observacao: "ok" },
    tx: { etapa: "Etapa 1", descricao: "Velha", feito: true, data: "2026-12-01", observacao: "" },
    ty: { etapa: "Etapa sumida", descricao: "Outra", feito: false, data: "", observacao: "obs" }
  };
  const blocos = linhasDoChecklist(cad(), respostas);
  assert.deepEqual(blocos[0].linhas[1], { tarefaId: "t2", descricao: "B", feito: true, data: "2026-12-28", observacao: "ok", inativa: false });
  assert.deepEqual(blocos[0].linhas.at(-1), { tarefaId: "tx", descricao: "Velha", feito: true, data: "2026-12-01", observacao: "", inativa: true });
  assert.equal(blocos.length, 3);
  assert.equal(blocos[2].nome, "Etapa sumida");
  assert.deepEqual(blocos[2].linhas, [{ tarefaId: "ty", descricao: "Outra", feito: false, data: "", observacao: "obs", inativa: true }]);
});

test("linhas sem cadastro: so as respostas, inativas", () => {
  const blocos = linhasDoChecklist(null, { t1: { etapa: "E", descricao: "A", feito: true, data: "", observacao: "" } });
  assert.equal(blocos.length, 1);
  assert.equal(blocos[0].linhas[0].inativa, true);
});

test("respostaNova: SIM preenche hoje; SIM com data mantem; NAO mantem a data", () => {
  const base = { projetoId: "p1", etapa: "Etapa 1", descricao: "A", hoje: "2026-12-28" };
  assert.deepEqual(respostaNova({ ...base, antes: null, campo: "feito", valor: true }),
    { projetoId: "p1", etapa: "Etapa 1", descricao: "A", feito: true, data: "2026-12-28", observacao: "" });
  const comData = { feito: false, data: "2026-12-01", observacao: "x" };
  assert.equal(respostaNova({ ...base, antes: comData, campo: "feito", valor: true }).data, "2026-12-01");
  const sim = { feito: true, data: "2026-12-28", observacao: "x" };
  const nao = respostaNova({ ...base, antes: sim, campo: "feito", valor: false });
  assert.equal(nao.feito, false);
  assert.equal(nao.data, "2026-12-28");
  assert.equal(nao.observacao, "x");
  assert.equal(respostaNova({ ...base, antes: sim, campo: "observacao", valor: "  nova  " }).observacao, "nova");
  assert.equal(respostaNova({ ...base, antes: sim, campo: "data", valor: "" }).data, "");
});

test("hojeISO no horario local", () => {
  assert.equal(hojeISO(new Date(2026, 11, 5)), "2026-12-05");
});

test("digitandoEm: so campo de digitar dentro da area espera o redesenho", () => {
  const dentro = new Set();
  const area = { contains: (el) => dentro.has(el) };
  const texto = { tagName: "INPUT", type: "text" };
  const data = { tagName: "INPUT", type: "date" };
  const escolha = { tagName: "SELECT" };
  const fora = { tagName: "INPUT", type: "text" };
  dentro.add(texto); dentro.add(data); dentro.add(escolha);
  assert.equal(digitandoEm(area, texto), true);
  assert.equal(digitandoEm(area, data), true);
  assert.equal(digitandoEm(area, escolha), false);
  assert.equal(digitandoEm(area, fora), false);
  assert.equal(digitandoEm(area, null), false);
});
