// Resumo por CNPJ (nome, responsavel e situacao), lido por toda a equipe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { resumoDoProjeto, projetosDasOps, corrigirResumos, avisoCnpjRepetido, resumoNasOps } from "../../levantamento/js/resumo.js";
import { caminhoProjeto, caminhoItemProjeto } from "../../levantamento/js/modelo.js";

const CNPJ = "11222333000181";
const proj = (extra) => ({ id: "p1", razaoSocial: "ACME", cnpj: CNPJ, situacao: 1, responsavelNome: "Ana", ...extra });

test("resumo: so os quatro campos, sem a ficha", () => {
  assert.deepEqual(resumoDoProjeto(proj({ observacao: "x", usuarioBanco: "y", responsavelNome: undefined })),
    { cnpj: CNPJ, razaoSocial: "ACME", responsavelNome: "", situacao: 1 });
});

test("ops: acha o projeto criado, alterado e excluido; ignora o resto", () => {
  assert.deepEqual(projetosDasOps([
    { tipo: "set", caminho: caminhoProjeto("a"), dados: {} },
    { tipo: "update", caminho: caminhoProjeto("b"), dados: { situacao: 2 } },
    { tipo: "update", caminho: caminhoProjeto("c"), dados: { observacao: "x", atualizadoEm: 1 } },
    { tipo: "delete", caminho: caminhoProjeto("d") },
    { tipo: "set", caminho: caminhoItemProjeto("e", "i"), dados: { situacao: 1 } },
    { tipo: "update", caminho: "kanban_cards/k", dados: { razaoSocial: "x" } }
  ]), { gravar: ["a", "b"], apagar: ["d"] });
});

test("corrigir: cria o que falta, refaz o diferente e apaga o orfao", () => {
  const certo = { id: "p1", ...resumoDoProjeto(proj()) };
  const r = corrigirResumos(
    [proj(), proj({ id: "p2" }), proj({ id: "p3", responsavelNome: "Beto" })],
    [certo, { ...certo, id: "p3" }, { ...certo, id: "p9" }]);
  assert.deepEqual(r.gravar.map((x) => [x.id, x.dados.responsavelNome]), [["p2", "Ana"], ["p3", "Beto"]]);
  assert.deepEqual(r.apagar, ["p9"]);
});

test("aviso: nome, com quem esta e a situacao; finalizado e cancelado nao entram", () => {
  assert.equal(avisoCnpjRepetido([
    proj(),
    proj({ id: "p2", razaoSocial: "FILIAL", situacao: 0, responsavelNome: "" }),
    proj({ id: "p3", razaoSocial: "ANTIGO", situacao: 2, responsavelNome: "Beto" }),
    proj({ id: "p4", razaoSocial: "OUTRO", situacao: 3, responsavelNome: "" })
  ], "11.222.333/0001-81"),
  "Já existe projeto aberto com este CNPJ:\n" +
  "- ACME — em andamento, com Ana\n" +
  "- FILIAL — aguardando liberação, sem responsável\n" +
  "\nDeseja continuar?");
  assert.equal(avisoCnpjRepetido([proj({ situacao: 2 }), proj({ situacao: 3 })], CNPJ), null);
});

test("aviso: ignora o proprio projeto, outro CNPJ e CNPJ vazio", () => {
  assert.equal(avisoCnpjRepetido([proj()], CNPJ, "p1"), null);
  assert.equal(avisoCnpjRepetido([proj({ cnpj: "00000000000191" }), proj({ cnpj: undefined })], CNPJ), null);
  assert.equal(avisoCnpjRepetido([proj({ cnpj: "" })], ""), null);
});

test("projeto gravado inteiro no lote: o resumo sai dele, sem ler de novo", () => {
  const P = "levantamento/dados/projetos";
  const ops = [
    { tipo: "set", caminho: `${P}/p1`, dados: { cnpj: "1", razaoSocial: "A", responsavelNome: "Ana", situacao: 1, criadoPor: "x" } },
    { tipo: "update", caminho: `${P}/p2`, dados: { situacao: 2 } },
    { tipo: "set", caminho: "kanban_cards/k1", dados: { titulo: "t" } }
  ];
  assert.deepEqual(resumoNasOps(ops, "p1"), { cnpj: "1", razaoSocial: "A", responsavelNome: "Ana", situacao: 1 });
  assert.equal(resumoNasOps(ops, "p2"), null);
  assert.equal(resumoNasOps(ops, "p9"), null);
});
