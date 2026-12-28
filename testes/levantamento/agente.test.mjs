// Conversa com o agente local (levantamento/js/agente.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  URL_AGENTE, nomeDaPlanilha, chaveDoBanco, bancoInicial, destinoDaPlanilha, criarAgente
} from "../../levantamento/js/agente.js";

test("endereco do agente", () => {
  assert.equal(URL_AGENTE, "http://127.0.0.1:47811");
});

test("nome da planilha: o relatorio, ou a descricao da tarefa", () => {
  assert.equal(nomeDaPlanilha({ nomeRelatorio: "Planilha de Balança", descricao: "ENVIAR" }), "Planilha de Balança");
  assert.equal(nomeDaPlanilha({ nomeRelatorio: "", descricao: "TOTAIS DE PRODUTO" }), "TOTAIS DE PRODUTO");
});

test("banco guardado por projeto", () => {
  assert.equal(chaveDoBanco("p1"), "lev-agente-banco:p1");
});

test("banco inicial: o guardado, senao o do properties, senao o primeiro", () => {
  const bancos = ["anarosa", "neon", "vr"];
  assert.equal(bancoInicial({ salvo: "neon", padrao: "anarosa", bancos }), "neon");
  assert.equal(bancoInicial({ salvo: "sumiu", padrao: "anarosa", bancos }), "anarosa");
  assert.equal(bancoInicial({ salvo: null, padrao: "fora", bancos }), "anarosa");
  assert.equal(bancoInicial({ salvo: null, padrao: "x", bancos: [] }), "");
});

test("destino da planilha para mostrar na tela", () => {
  assert.equal(destinoDaPlanilha("G:\\Meu Drive\\CLIENTE\\", "TOTAIS"), "G:\\Meu Drive\\CLIENTE\\PLANILHAS\\ENVIAR\\TOTAIS.csv");
  assert.equal(destinoDaPlanilha("/home/vr/cliente", "a"), "/home/vr/cliente/PLANILHAS/ENVIAR/a.csv");
  assert.equal(destinoDaPlanilha("", "a"), "");
});

const resposta = (status, corpo) => ({ ok: status < 300, status, json: async () => corpo });

test("executar manda banco e sql em POST e devolve o resultado", async () => {
  const chamadas = [];
  const ag = criarAgente(async (url, op) => { chamadas.push({ url, op }); return resposta(200, { colunas: ["count"], linhas: [["5"]] }); });
  const r = await ag.executar({ banco: "neon", sql: "SELECT 1" });
  assert.deepEqual(r.linhas, [["5"]]);
  assert.equal(chamadas[0].url, "http://127.0.0.1:47811/executar");
  assert.equal(chamadas[0].op.method, "POST");
  assert.deepEqual(JSON.parse(chamadas[0].op.body), { banco: "neon", sql: "SELECT 1" });
});

test("bancos usa GET", async () => {
  const ag = criarAgente(async (url, op) => { assert.equal(op.method, "GET"); assert.equal(url, URL_AGENTE + "/bancos"); return resposta(200, { padrao: "a", bancos: ["a"] }); });
  assert.deepEqual(await ag.bancos(), { padrao: "a", bancos: ["a"] });
});

test("erro do agente vira Error com a mensagem e o codigo", async () => {
  const ag = criarAgente(async () => resposta(409, { erro: "A planilha já existe.", codigo: "existe" }));
  await assert.rejects(ag.exportar({ banco: "a", sql: "SELECT 1", pasta: "C:\\x", nome: "n" }),
    (e) => e.message === "A planilha já existe." && e.codigo === "existe" && e.status === 409);
});

test("agente desligado: mensagem para abrir o iniciar-agente", async () => {
  const ag = criarAgente(async () => { throw new TypeError("Failed to fetch"); });
  await assert.rejects(ag.status(), (e) => e.codigo === "desligado" && /iniciar-agente/.test(e.message) && /rede local/.test(e.message));
});
