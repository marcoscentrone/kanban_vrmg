// Abas da planilha do projeto (levantamento/js/projeto-planilha.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { abasDoProjeto, nomeDoArquivo } from "../../levantamento/js/projeto-planilha.js";

const base = {
  dados: [["Razão social", "SUP SANTA IZABEL"], ["CNPJ", "05.279.067/0001-20"]],
  itens: [
    { item: "Produto", possui: 1, migrado: true, validado: false, atualizado: true, temAtualizado: true, observacao: "ok",
      subitens: [{ subitem: "Código de barras", possui: 2, migrado: false, validado: true, observacao: "" }] },
    { item: "Cheque", possui: null, migrado: false, validado: false, temAtualizado: false, inativo: true, subitens: [] },
    { item: "Fornecedor", possui: 2, subitens: [{ subitem: "Contato", possui: 1 }] }
  ],
  checklist: [{ nome: "1 - INICIAL", linhas: [
    { descricao: "TOTAIS DE PRODUTO", feito: true, data: "2026-12-28", observacao: "conferido" },
    { descricao: "VELHA", feito: false, data: "", observacao: "", inativa: true }
  ] }]
};

test("tres abas: Dados, Itens do sistema e Checklist", () => {
  const abas = abasDoProjeto(base);
  assert.deepEqual(abas.map((a) => a.nome), ["Dados", "Itens do sistema", "Checklist"]);
  assert.deepEqual(abas[0].linhas, [["Campo", "Valor"], ["Razão social", "SUP SANTA IZABEL"], ["CNPJ", "05.279.067/0001-20"]]);
});

test("itens: uma linha por item, subitens migrados e nao migrados separados por virgula", () => {
  const [, itens] = abasDoProjeto({ ...base, itens: [
    ...base.itens,
    { item: "Cliente", possui: 1, subitens: [
      { subitem: "CNPJ", migrado: true }, { subitem: "RAZÃO SOCIAL", migrado: true },
      { subitem: "LIMITE", migrado: false, inativo: true }, { subitem: "TIPO", possui: 3 }
    ] }
  ] });
  assert.deepEqual(itens.linhas, [
    ["Item", "Subitem Migrado", "Subitem Não Migrado"],
    ["Produto", "", "Código de barras"],
    ["Cheque (excluído do cadastro)", "", ""],
    ["Fornecedor", "", "Contato"],
    ["Cliente", "CNPJ, RAZÃO SOCIAL", "LIMITE (excluído do cadastro), TIPO"]
  ]);
});

test("checklist: etapa, atividade, SIM/NÃO, data dd/mm/aaaa e observação", () => {
  const [, , ck] = abasDoProjeto(base);
  assert.deepEqual(ck.linhas, [
    ["Etapa", "Atividade", "Feito", "Data", "Observação"],
    ["1 - INICIAL", "TOTAIS DE PRODUTO", "SIM", "28/12/2026", "conferido"],
    ["1 - INICIAL", "VELHA (saiu do cadastro)", "NÃO", "", ""]
  ]);
});

test("checklist que nao carregou: aba avisa em vez de ficar vazia", () => {
  const [, , ck] = abasDoProjeto({ ...base, checklist: null });
  assert.deepEqual(ck.linhas, [["Etapa", "Atividade", "Feito", "Data", "Observação"], ["O checklist ainda não foi cadastrado."]]);
});

test("nome do arquivo: razao social limpa e a data", () => {
  assert.equal(nomeDoArquivo("SUP SANTA IZABEL", new Date(2026, 11, 28)), "Levantamento - SUP SANTA IZABEL - 28-12-2026.xlsx");
  assert.equal(nomeDoArquivo('A/B:C*?"<>|', new Date(2026, 0, 5)), "Levantamento - A B C - 05-01-2026.xlsx");
  assert.equal(nomeDoArquivo("", new Date(2026, 0, 5)), "Levantamento - projeto - 05-01-2026.xlsx");
});
