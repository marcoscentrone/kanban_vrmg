// O executor REAL das telas (executar.js + resumo-dados.js) contra o emulador:
// cada gravacao de projeto deixa o resumo por CNPJ em dia.
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { D, iniciarAmbiente, semearAcessos, semearDocs, como as comoEm, ACESSOS_LEV, projetoBase } from "./ambiente.mjs";
import { opsCriarProjeto, opsEditarProjeto, opsExcluirCadastrado } from "../../levantamento/js/operacoes.js";
import { caminhoProjeto } from "../../levantamento/js/modelo.js";

registerHooks({ // o SDK do CDN vira o pacote instalado para os testes
  resolve: (alvo, ctx, prox) => prox(/gstatic\.com\/firebasejs\/.*firebase-firestore\.js$/.test(alvo) ? "firebase/firestore" : alvo, ctx)
});
const { executarOps } = await import("../../levantamento/js/executar.js");
const { conferirResumos, confirmarCnpj } = await import("../../levantamento/js/resumo-dados.js");

const RES = "levantamento/dados/resumosCnpj";
const CNPJ = "11222333000181";
const col = { cards: "kanban_cards", finalizados: "cards_finalizados", cancelados: "cards_cancelados" };
const pessoa = (n) => ({ email: n + D, nome: n });
let env;
const como = (n) => comoEm(env, n);
const resumo = async (id) => (await como("sup").doc(`${RES}/${id}`).get()).data();
const criar = (quem, responsavel) => executarOps(como(quem), opsCriarProjeto({
  projetoId: "n1", cardId: "kn1", auditId: "an1", responsavel, usuario: pessoa(quem), col,
  dados: { razaoSocial: "ACME", cnpj: CNPJ }, departamento: { nome: "MIGRACAO" }
}));
before(async () => { env = await iniciarAmbiente(); });
after(async () => { await env.cleanup(); });
beforeEach(async () => { await env.clearFirestore(); await semearAcessos(env, ACESSOS_LEV); });

test("usuario comum cria o projeto e o resumo nasce; o colega e avisado", async () => {
  await criar("ana", pessoa("ana"));
  assert.deepEqual(await resumo("n1"), { cnpj: CNPJ, razaoSocial: "ACME", responsavelNome: "ana", situacao: 1 });
  let texto = "";
  globalThis.confirm = (t) => { texto = t; return false; };
  assert.equal(await confirmarCnpj(como("beto"), CNPJ), false);
  assert.match(texto, /- ACME — em andamento, com ana\n/);
  texto = "";
  assert.equal(await confirmarCnpj(como("beto"), CNPJ, "n1"), true);
  assert.equal(texto, "");
});

test("editar a razao social atualiza o resumo; excluir apaga", async () => {
  await criar("sup", null);
  const antes = (await como("sup").doc(caminhoProjeto("n1")).get()).data();
  await executarOps(como("sup"), opsEditarProjeto({ projetoId: "n1", antes, depois: { razaoSocial: "NOVA" }, col }));
  assert.equal((await resumo("n1")).razaoSocial, "NOVA");
  await executarOps(como("sup"), opsExcluirCadastrado({ projetoId: "n1" }));
  assert.equal(await resumo("n1"), undefined);
});

test("conferir cria os resumos dos projetos antigos e apaga o orfao", async () => {
  const p = projetoBase({ responsavelNome: "ana" });
  await semearDocs(env, { [caminhoProjeto("velho")]: p, [`${RES}/orfao`]: { cnpj: CNPJ } });
  await conferirResumos(como("sup"), [{ id: "velho", ...p }]);
  assert.equal((await resumo("velho")).responsavelNome, "ana");
  assert.equal(await resumo("orfao"), undefined);
});
