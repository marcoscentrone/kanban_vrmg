import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEPARTAMENTO, RAIZ, PERIODOS, SITUACOES_PROJETO, RESPOSTAS,
  validarCnpj, normalizarCnpj, tituloCard, dataTexto,
  caminhoProjeto, caminhoAtividade, caminhoCatalogoSubitem, caminhoSenha
} from "../../levantamento/js/modelo.js";

test("departamento e raiz", () => {
  assert.equal(DEPARTAMENTO, "MIGRACAO");
  assert.equal(RAIZ, "levantamento/dados");
});

test("CNPJ valido com mascara", () => assert.equal(validarCnpj("11.222.333/0001-81"), true));
test("CNPJ com digito errado", () => assert.equal(validarCnpj("11222333000180"), false));
test("CNPJ com digitos iguais", () => assert.equal(validarCnpj("00000000000000"), false));
test("CNPJ curto", () => assert.equal(validarCnpj("123"), false));
test("CNPJ vazio ou nulo", () => {
  assert.equal(validarCnpj(""), false);
  assert.equal(validarCnpj(null), false);
});
test("normalizar CNPJ", () => assert.equal(normalizarCnpj("11.222.333/0001-81"), "11222333000181"));

test("titulo do card", () => assert.equal(tituloCard("  CIDADE NOVA "), "Migração - CIDADE NOVA"));
test("titulo do card cortado em 200", () => {
  const t = tituloCard("X".repeat(255));
  assert.equal(t.length, 200);
  assert.ok(t.startsWith("Migração - X"));
});

test("caminhos", () => {
  assert.equal(caminhoProjeto("15"), "levantamento/dados/projetos/15");
  assert.equal(caminhoAtividade("15", "3"), "levantamento/dados/projetos/15/atividades/3");
  assert.equal(caminhoCatalogoSubitem("7", "40"), "levantamento/dados/catalogoItens/7/catalogoSubitens/40");
  assert.equal(caminhoSenha("15"), "levantamento/dados/projetos/15/privado/senhaBanco");
});

test("dataTexto", () => {
  assert.equal(dataTexto(null), "");
  assert.equal(dataTexto(undefined), "");
  assert.equal(dataTexto(""), "");
  assert.equal(dataTexto("2026-10-12"), "2026-10-12");
  assert.throws(() => dataTexto("12/10/2026"), /Data inválida/);
});

test("tabelas fixas", () => {
  assert.equal(PERIODOS.find((p) => p.id === 4).descricao, "SOBRE AGENDAMENTO");
  assert.deepEqual(SITUACOES_PROJETO.map((s) => s.id), [0, 1, 2, 3]);
  assert.deepEqual(RESPOSTAS.map((s) => s.descricao), ["SIM", "NAO", "VERIFICAR"]);
});

test("em producao o prefixo e vazio", async () => {
  const m = await import("../../levantamento/js/modelo.js");
  assert.equal(m.PREFIXO, "");
});
