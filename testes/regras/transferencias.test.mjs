// Regras da transferencia de responsavel com aceite (kanban_transferencias).
// Executa as MESMAS listas de operacoes que as telas gravam (js/transferencias.js
// e levantamento/js/operacoes.js).
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { negouPeloLimite } from "./veredito.mjs";
import { D, iniciarAmbiente, semearAcessos, semearDocs, como as comoEm, ACESSOS_LEV, projetoBase, aplicarOps } from "./ambiente.mjs";
import { opsPedirTransferencia, opsAceitarTransferencia, opsFecharTransferencia } from "../../js/transferencias.js";
import { opsFinalizar, opsTrocarResponsavelCard, AGORA } from "../../levantamento/js/operacoes.js";
import { dadosParaArquivo } from "../../js/arquivo.js";

const PROJ = "levantamento/dados/projetos";
const col = { cards: "kanban_cards", transferencias: "kanban_transferencias", finalizados: "cards_finalizados", cancelados: "cards_cancelados" };
const pessoa = (nome) => ({ email: nome + D, nome: nome[0].toUpperCase() + nome.slice(1) });
let env;
const como = (nome) => comoEm(env, nome);

const card = (id, extra) => ({
  id, titulo: `Tarefa ${id}`, descricao: "", coluna: "demanda", departamento: "MIGRACAO",
  responsavel: "Ana", responsavelEmail: "ana" + D, prioridade: "media", inicioPrevisto: "2026-12-20", fimPrevisto: "2027-01-10",
  finalizadoEm: null, criadoPor: "sup" + D, criadoEm: null, subtarefas: [], ...extra
});
const semId = ({ id, ...resto }) => resto;

// t1: comum, da ana, sem o campo transferenciaId (card antigo).
// t2: ligado ao projeto p1. t3: sem responsavel.
// t4: comum, com o pedido x4 (ana -> beto) aberto.
// t5: ligado ao p5, com o pedido x5 (ana -> beto) aberto.
const T1 = card("t1");
const T2 = card("t2", { levantamentoId: "p1" });
const T3 = card("t3", { responsavel: "", responsavelEmail: "" });
const T4 = card("t4", { transferenciaId: "x4" });
const T5 = card("t5", { levantamentoId: "p5", transferenciaId: "x5" });

// O pedido como a tela grava (pedidoEm vira uma data fixa na semente).
function pedidoSemente(pedidoId, c, para, extra) {
  const dados = opsPedirTransferencia({ pedidoId, card: { ...c, transferenciaId: "" }, para, motivo: "Ferias da supervisora", usuario: pessoa("ana"), col })[0].dados;
  return { ...dados, pedidoEm: new Date("2026-12-18T12:00:00Z"), ...extra };
}
const X4 = pedidoSemente("x4", T4, pessoa("beto"));
const X5 = pedidoSemente("x5", T5, pessoa("beto"));

before(async () => { env = await iniciarAmbiente(); });
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await semearAcessos(env, ACESSOS_LEV);
  await semearDocs(env, {
    "kanban_cards/t1": semId(T1),
    "kanban_cards/t2": semId(T2),
    "kanban_cards/t3": semId(T3),
    "kanban_cards/t4": semId(T4),
    "kanban_cards/t5": semId(T5),
    [`${PROJ}/p1`]: projetoBase({ responsavelEmail: "ana" + D, responsavelNome: "Ana", criadoPor: "sup" + D, kanbanCardId: "t2" }),
    [`${PROJ}/p5`]: projetoBase({ responsavelEmail: "ana" + D, responsavelNome: "Ana", criadoPor: "sup" + D, kanbanCardId: "t5" }),
    "kanban_transferencias/x4": X4,
    "kanban_transferencias/x5": X5,
    // x9: pedido antigo do t1, ja aceito.
    "kanban_transferencias/x9": pedidoSemente("x9", T1, pessoa("beto"), { status: "aceita", respondidoPor: "beto" + D, respondidoEm: new Date() })
  });
});

const caso = (descricao, deve, fn) =>
  test(`${deve ? "PERMITE" : "NEGA"} ${descricao}`, async () => {
    if (deve) { await assertSucceeds(fn()); return; }
    const erro = await assertFails(fn());
    assert.equal(negouPeloLimite(erro.message), false, `negou pelo limite de expressoes, nao pela regra: ${erro.message}`);
  });

const novoId = (db) => db.collection(col.transferencias).doc().id;

function pedir(nome, c, para, { motivo = "Ferias da supervisora", soPedido = false, pedidoId } = {}) {
  const db = como(nome);
  let ops = opsPedirTransferencia({ pedidoId: pedidoId || novoId(db), card: c, para: pessoa(para), motivo, usuario: pessoa(nome), col });
  if (soPedido) ops = ops.slice(0, 1);
  return aplicarOps(db, ops);
}

const aceitar = (nome, pedidoId, pedido, ajustar = (ops) => ops) =>
  aplicarOps(como(nome), ajustar(opsAceitarTransferencia({ pedido: { id: pedidoId, ...pedido }, usuario: pessoa(nome), col })));

const fechar = (nome, pedidoId, cardId, status) =>
  aplicarOps(como(nome), opsFecharTransferencia({ pedidoId, cardId, status, usuario: pessoa(nome), col }));

// ---- Pedido ----
caso("ana pede t1 -> beto", true, () => pedir("ana", T1, "beto"));
caso("sup pede t1 -> beto", true, () => pedir("sup", T1, "beto"));
caso("ana pede o card ligado t2 -> beto", true, () => pedir("ana", T2, "beto"));
caso("beto pede t1 (nao e o responsavel)", false, () => pedir("beto", T1, "sup"));
caso("ana pede t1 -> carla (outro departamento)", false, () => pedir("ana", T1, "carla"));
caso("ana pede t1 -> ana", false, () => pedir("ana", T1, "ana"));
caso("ana pede t3 (sem responsavel)", false, () => pedir("ana", T3, "beto"));
caso("segundo pedido com o card ja tendo transferenciaId", false, () => pedir("ana", { ...T4, transferenciaId: "" }, "sup"));
caso("dois pedidos seguidos para o mesmo card: o segundo", false, async () => {
  await pedir("ana", T1, "beto");
  return pedir("sup", T1, "sup");
});
caso("pedido sem atualizar o card no lote", false, () => pedir("ana", T1, "beto", { soPedido: true }));
caso("pedido com motivo vazio", false, () => pedir("ana", T1, "beto", { motivo: "   " }));
caso("pedido com motivo de 201 caracteres", false, () => pedir("ana", T1, "beto", { motivo: "m".repeat(201) }));
caso("pedido com motivo de 200 caracteres", true, () => pedir("ana", T1, "beto", { motivo: "m".repeat(200) }));
caso("pedido ja nascendo aceito", false, () => {
  const db = como("ana");
  const ops = opsPedirTransferencia({ pedidoId: novoId(db), card: T1, para: pessoa("beto"), motivo: "x", usuario: pessoa("ana"), col });
  ops[0].dados.status = "aceita";
  return aplicarOps(db, ops);
});
caso("pedido em nome de outra pessoa (pedidoPor falso)", false, () => {
  const db = como("ana");
  const ops = opsPedirTransferencia({ pedidoId: novoId(db), card: T1, para: pessoa("beto"), motivo: "x", usuario: pessoa("sup"), col });
  return aplicarOps(db, ops);
});
// O retrato do card no pedido e fiel ao card (o colega decide pelo pedido).
const pedirAlterado = (alterar) => {
  const db = como("ana");
  const ops = opsPedirTransferencia({ pedidoId: novoId(db), card: T1, para: pessoa("beto"), motivo: "x", usuario: pessoa("ana"), col });
  Object.assign(ops[0].dados, alterar);
  return aplicarOps(db, ops);
};
caso("pedido com o titulo de outro card", false, () => pedirAlterado({ cardTitulo: "Tarefa t2" }));
caso("pedido com fimPrevisto diferente do card", false, () => pedirAlterado({ fimPrevisto: "2027-12-31" }));
caso("pedido com inicioPrevisto diferente do card", false, () => pedirAlterado({ inicioPrevisto: "2026-01-01" }));
caso("pedido com deNome diferente do card", false, () => pedirAlterado({ deNome: "Outra" }));
caso("pedido de card antigo com datas null (viram '')", true, async () => {
  await semearDocs(env, { "kanban_cards/t1": { ...semId(T1), inicioPrevisto: null, fimPrevisto: null } });
  return pedir("ana", { ...T1, inicioPrevisto: null, fimPrevisto: null }, "beto");
});
caso("card aponta para pedido inexistente", false, () =>
  como("ana").doc("kanban_cards/t1").update({ transferenciaId: "nao-existe" }));
caso("card nasce com transferenciaId", false, () =>
  como("ana").doc("kanban_cards/tn").set({ titulo: "Novo", departamento: "MIGRACAO", responsavelEmail: "ana" + D, criadoPor: "ana" + D, transferenciaId: "x4" }));

// ---- Aceite ----
caso("beto aceita", true, async () => {
  await aceitar("beto", "x4", X4);
  const c = await como("beto").doc("kanban_cards/t4").get();
  assert.equal(c.data().responsavelEmail, "beto" + D);
  assert.equal(c.data().transferenciaId, "");
});
caso("ana pede t1 e beto aceita (fluxo completo)", true, async () => {
  const pedidoId = novoId(como("ana"));
  await pedir("ana", T1, "beto", { pedidoId });
  const p = await como("beto").doc(`kanban_transferencias/${pedidoId}`).get();
  return aceitar("beto", pedidoId, p.data());
});
caso("carla aceita o pedido do beto", false, () =>
  aplicarOps(como("carla"), opsAceitarTransferencia({ pedido: { id: "x4", ...X4, paraEmail: "carla" + D }, usuario: pessoa("carla"), col })));
caso("sup aceita o pedido do beto", false, () =>
  aplicarOps(como("sup"), opsAceitarTransferencia({ pedido: { id: "x4", ...X4 }, usuario: pessoa("sup"), col })));
caso("beto aceita mudando tambem o titulo do card", false, () =>
  aceitar("beto", "x4", X4, (ops) => { ops[1].dados.titulo = "Outro"; return ops; }));
caso("beto aceita, mas foi tirado da MIGRACAO depois do pedido", false, async () => {
  await semearAcessos(env, { ["beto" + D]: { admin: false, supervisor: false, departamentos: ["COMERCIAL"] } });
  return aceitar("beto", "x4", X4);
});
caso("beto aceita o card ligado t5 com o projeto p5 no lote", true, async () => {
  await aceitar("beto", "x5", X5);
  const p = await como("beto").doc(`${PROJ}/p5`).get();
  assert.equal(p.data().responsavelEmail, "beto" + D);
});
caso("beto aceita t5 sem o projeto no lote", false, () => aceitar("beto", "x5", X5, (ops) => ops.slice(0, 2)));
caso("beto aceita so o pedido, sem o card", false, () => aceitar("beto", "x4", X4, (ops) => ops.slice(0, 1)));
caso("beto pega o card apontando para um pedido ja aceito antes do lote", false, async () => {
  await semearDocs(env, { "kanban_cards/t1": { ...semId(T1), transferenciaId: "x9" } });
  return como("beto").doc("kanban_cards/t1").update({ responsavel: "Beto", responsavelEmail: "beto" + D, transferenciaId: "" });
});
caso("beto muda o projeto p1 para si sem pedido", false, () =>
  como("beto").doc(`${PROJ}/p1`).update({ responsavelEmail: "beto" + D, responsavelNome: "Beto" }));

// ---- Fechar o pedido ----
caso("beto recusa", true, () => fechar("beto", "x4", "t4", "recusada"));
caso("ana desiste", true, () => fechar("ana", "x4", "t4", "desistida"));
caso("sup desiste de pedido da ana", true, () => fechar("sup", "x4", "t4", "desistida"));
caso("beto desiste", false, () => fechar("beto", "x4", "t4", "desistida"));
caso("ana recusa (so o colega recusa)", false, () => fechar("ana", "x4", "t4", "recusada"));
caso("ana cancela com o card ainda no quadro", false, () => fechar("ana", "x4", "t4", "cancelada"));
caso("desistir sem limpar o card", false, () => fechar("ana", "x4", null, "desistida"));
caso("ana limpa o transferenciaId sem fechar o pedido", false, () =>
  como("ana").doc("kanban_cards/t4").update({ transferenciaId: "" }));
caso("pedido aceito volta para pendente", false, () =>
  como("admin").doc("kanban_transferencias/x9").update({ status: "pendente" }));
caso("ana apaga um pedido", false, () => como("ana").doc("kanban_transferencias/x4").delete());
caso("admin apaga um pedido", false, () => como("admin").doc("kanban_transferencias/x9").delete());
caso("ana muda o motivo do pedido", false, () => como("ana").doc("kanban_transferencias/x4").update({ motivo: "outro" }));

// ---- Junto com outras acoes ----
const trocaDireta = (nome, { fechaPedido = true, limpaCard = true } = {}) => {
  const ops = [{ tipo: "update", caminho: "kanban_cards/t4", dados: {
    responsavel: "Sup", responsavelEmail: "sup" + D, ...(limpaCard ? { transferenciaId: "" } : {}), atualizadoEm: AGORA
  } }];
  if (fechaPedido) ops.push(...opsFecharTransferencia({ pedidoId: "x4", cardId: null, status: "cancelada", usuario: pessoa(nome), col }));
  return aplicarOps(como(nome), ops);
};
caso("sup troca o responsavel de t4 direto e cancela o pedido no lote", true, () => trocaDireta("sup"));
caso("sup troca o responsavel de t4 direto sem fechar o pedido", false, () => trocaDireta("sup", { fechaPedido: false, limpaCard: false }));
caso("sup troca o responsavel e limpa o card sem fechar o pedido", false, () => trocaDireta("sup", { fechaPedido: false }));
caso("sup troca o responsavel do ligado t5 direto e cancela o pedido", true, () => {
  const ops = opsTrocarResponsavelCard({ card: T5, novo: pessoa("sup"), col });
  ops[0].dados.transferenciaId = "";
  ops.push(...opsFecharTransferencia({ pedidoId: "x5", cardId: null, status: "cancelada", usuario: pessoa("sup"), col }));
  return aplicarOps(como("sup"), ops);
});

const finalizarT4 = (nome, fechaPedido) => {
  const ops = [
    { tipo: "set", caminho: "cards_finalizados/t4", dados: { ...dadosParaArquivo(T4), status: "finalizado", arquivadoEm: AGORA, arquivadoPor: nome + D } },
    { tipo: "delete", caminho: "kanban_cards/t4" }
  ];
  if (fechaPedido) ops.push(...opsFecharTransferencia({ pedidoId: "x4", cardId: null, status: "cancelada", usuario: pessoa(nome), col }));
  return aplicarOps(como(nome), ops);
};
caso("ana finaliza t4 com pedido aberto e fecha o pedido no lote", true, () => finalizarT4("ana", true));
caso("ana finaliza t4 com pedido aberto sem fechar o pedido", false, () => finalizarT4("ana", false));
caso("beto cancela o pedido finalizando t4 (nao pode mexer no card)", false, () => finalizarT4("beto", true));

const finalizarT5 = (nome, fechaPedido) => {
  const db = como(nome);
  const ops = opsFinalizar({ projetoId: "p5", projeto: projetoBase({ kanbanCardId: "t5" }), card: T5, auditId: db.collection("levantamento/dados/auditoria").doc().id, usuario: pessoa(nome), col });
  if (fechaPedido) ops.push(...opsFecharTransferencia({ pedidoId: "x5", cardId: null, status: "cancelada", usuario: pessoa(nome), col }));
  return aplicarOps(db, ops);
};
caso("ana finaliza o projeto p5 (card t5 com pedido aberto) e fecha o pedido", true, () => finalizarT5("ana", true));
caso("ana finaliza o projeto p5 sem fechar o pedido", false, () => finalizarT5("ana", false));

// ---- Departamento travado com pedido aberto ----
caso("ana muda o departamento de t4 com o pedido aberto sem fechar", false, () =>
  como("ana").doc("kanban_cards/t4").update({ departamento: "COMERCIAL" }));
caso("ana muda o departamento de t4 e desiste do pedido no lote", true, () =>
  aplicarOps(como("ana"), [
    { tipo: "update", caminho: "kanban_cards/t4", dados: { departamento: "COMERCIAL", transferenciaId: "", atualizadoEm: AGORA } },
    ...opsFecharTransferencia({ pedidoId: "x4", cardId: null, status: "desistida", usuario: pessoa("ana"), col })
  ]));
caso("ana muda o departamento de t1 (sem pedido)", true, () =>
  como("ana").doc("kanban_cards/t1").update({ departamento: "COMERCIAL" }));

// ---- Card com pedido aberto continua editavel; card antigo como hoje ----
caso("ana muda o titulo de t4 com o pedido aberto", true, () => como("ana").doc("kanban_cards/t4").update({ titulo: "Novo titulo" }));
caso("ana muda o titulo de t1 (sem o campo transferenciaId)", true, () => como("ana").doc("kanban_cards/t1").update({ titulo: "Novo titulo" }));
caso("ana apaga t1 (sem pedido)", true, () => como("ana").doc("kanban_cards/t1").delete());

// ---- Leitura ----
caso("ana le o pedido", true, () => como("ana").doc("kanban_transferencias/x4").get());
caso("beto le o pedido", true, () => como("beto").doc("kanban_transferencias/x4").get());
caso("sup le o pedido", true, () => como("sup").doc("kanban_transferencias/x4").get());
caso("admin le o pedido", true, () => como("admin").doc("kanban_transferencias/x4").get());
caso("carla le o pedido", false, () => como("carla").doc("kanban_transferencias/x4").get());
caso("supcom (supervisor de outro departamento) le o pedido", false, () => como("supcom").doc("kanban_transferencias/x4").get());
caso("beto consulta os pedidos pendentes para ele", true, () =>
  como("beto").collection(col.transferencias).where("paraEmail", "==", "beto" + D).where("status", "==", "pendente").get());
caso("ana consulta os pedidos pendentes para o beto", false, () =>
  como("ana").collection(col.transferencias).where("paraEmail", "==", "beto" + D).where("status", "==", "pendente").get());
caso("ana consulta o historico de t4 (le o card)", true, () =>
  como("ana").collection(col.transferencias).where("cardId", "==", "t4").orderBy("pedidoEm", "desc").get());
caso("sup consulta o historico de t4", true, () =>
  como("sup").collection(col.transferencias).where("cardId", "==", "t4").orderBy("pedidoEm", "desc").get());
caso("carla consulta o historico de t4", false, () =>
  como("carla").collection(col.transferencias).where("cardId", "==", "t4").orderBy("pedidoEm", "desc").get());
caso("ana consulta os colegas da MIGRACAO em kanban_acessos", true, () =>
  como("ana").collection("kanban_acessos").where("departamentos", "array-contains-any", ["MIGRACAO"]).get());
caso("admin (sem a MIGRACAO no cadastro) consulta os colegas da MIGRACAO", true, () =>
  como("admin").collection("kanban_acessos").where("departamentos", "array-contains-any", ["MIGRACAO"]).get());
caso("sup consulta os colegas da MIGRACAO (so o departamento do card)", true, () =>
  como("sup").collection("kanban_acessos").where("departamentos", "array-contains-any", ["MIGRACAO"]).get());
caso("carla (COMERCIAL) le o cadastro da ana", false, () => como("carla").doc(`kanban_acessos/ana${D}`).get());
caso("carla consulta os cadastros da MIGRACAO", false, () =>
  como("carla").collection("kanban_acessos").where("departamentos", "array-contains-any", ["MIGRACAO"]).get());
caso("ana le o cadastro do beto", true, () => como("ana").doc(`kanban_acessos/beto${D}`).get());
caso("pend (sem departamento) le o cadastro da ana", false, () => como("pend").doc(`kanban_acessos/ana${D}`).get());

// ---- Auditoria do Kanban: as linhas dos passos do pedido passam na regra atual ----
import { linhasAuditoriaTransferencia } from "../../js/transferencias.js";
const pedidoAud = { cardId: "t1", cardTitulo: "Migração - T1", departamento: "MIGRACAO",
  deEmail: "ana" + D, paraEmail: "beto" + D, motivo: "ferias" };
const auditar = (nome, acao) => aplicarOps(como(nome), linhasAuditoriaTransferencia(pedidoAud, acao).map((l, i) => ({
  tipo: "set", caminho: `kanban_auditoria/aud-${acao}-${i}`,
  dados: { ...l, porEmail: nome + D, porNome: nome, em: AGORA }
})));
caso("ana grava a auditoria do pedido", true, () => auditar("ana", "pediu_transf"));
caso("beto grava a linha do aceite", true, () => auditar("beto", "aceitou_transf"));

// ---- Lotes exatos das telas do Kanban (Task 4): comPedidoFechado ----
import { comPedidoFechado, statusFechamentoJunto } from "../../js/transferencias.js";
import { opsCancelar, opsSalvarCardLigado } from "../../levantamento/js/operacoes.js";

const PERM = {
  sup: { admin: false, supervisor: true, departamentos: ["MIGRACAO"] },
  ana: { admin: false, supervisor: false, departamentos: ["MIGRACAO"] },
  admin: { admin: true, supervisor: false, departamentos: [] }
};
// Os campos que salvarTarefa grava ao salvar o modal.
const dadosModal = (c, mudar) => ({
  titulo: c.titulo, descricao: c.descricao, departamento: c.departamento,
  responsavel: c.responsavel, responsavelEmail: c.responsavelEmail, prioridade: c.prioridade,
  subtarefas: c.subtarefas, inicioPrevisto: c.inicioPrevisto, fimPrevisto: c.fimPrevisto,
  atualizadoEm: AGORA, ...mudar
});
const salvarModal = (nome, c, mudar) => {
  const status = statusFechamentoJunto({ ...X4, id: c.transferenciaId }, { email: nome + D, permissao: PERM[nome] });
  const ops = comPedidoFechado([{ tipo: "update", caminho: `kanban_cards/${c.id}`, dados: dadosModal(c, mudar) }],
    { pedidoId: c.transferenciaId, cardId: c.id, status, usuario: pessoa(nome), col });
  return aplicarOps(como(nome), ops);
};
caso("modal: sup troca o responsavel de t4 (pedido aberto) e cancela no lote", true, () =>
  salvarModal("sup", T4, { responsavel: "Sup", responsavelEmail: "sup" + D }));
caso("modal: admin troca o responsavel de t4 e cancela no lote", true, () =>
  salvarModal("admin", T4, { responsavel: "Beto", responsavelEmail: "beto" + D }));
caso("modal: ana (responsavel) muda o departamento de t4 e desiste no lote", true, () =>
  salvarModal("ana", T4, { departamento: "COMERCIAL" }));
caso("modal: sup muda o departamento de t4 e cancela no lote", true, () =>
  salvarModal("sup", T4, { departamento: "COMERCIAL" }));
caso("modal: ana tira o responsavel de t4 (fica sem) e desiste no lote", true, () =>
  salvarModal("ana", T4, { responsavel: "", responsavelEmail: "" }));

caso("modal ligado: sup troca o responsavel de t5 e cancela no lote", true, () => {
  const { atualizadoEm, ...dados } = dadosModal(T5, { responsavel: "Beto", responsavelEmail: "beto" + D });
  const ops = comPedidoFechado(opsSalvarCardLigado({ card: T5, dados, col }),
    { pedidoId: "x5", cardId: "t5", status: "cancelada", usuario: pessoa("sup"), col });
  return aplicarOps(como("sup"), ops);
});

caso("finalizar t4 pela tela (comPedidoFechado) com pedido aberto", true, () =>
  aplicarOps(como("ana"), comPedidoFechado([
    { tipo: "set", caminho: "cards_finalizados/t4", dados: { ...dadosParaArquivo(T4), status: "finalizado", arquivadoEm: AGORA, arquivadoPor: "ana" + D } },
    { tipo: "delete", caminho: "kanban_cards/t4" }
  ], { pedidoId: "x4", cardId: "t4", status: "cancelada", usuario: pessoa("ana"), col })));
caso("excluir t4 pela tela (cards_cancelados) com pedido aberto", true, () =>
  aplicarOps(como("sup"), comPedidoFechado([
    { tipo: "set", caminho: "cards_cancelados/t4", dados: { ...dadosParaArquivo(T4), status: "cancelado", arquivadoEm: AGORA, arquivadoPor: "sup" + D } },
    { tipo: "delete", caminho: "kanban_cards/t4" }
  ], { pedidoId: "x4", cardId: "t4", status: "cancelada", usuario: pessoa("sup"), col })));
caso("excluir o card ligado t5 (opsCancelar) com pedido aberto", true, () => {
  const db = como("ana");
  const ops = opsCancelar({ projetoId: "p5", projeto: projetoBase({ kanbanCardId: "t5" }), card: T5, auditId: db.collection("levantamento/dados/auditoria").doc().id, usuario: pessoa("ana"), col });
  return aplicarOps(db, comPedidoFechado(ops, { pedidoId: "x5", cardId: "t5", status: "cancelada", usuario: pessoa("ana"), col }));
});

// ---- Lotes exatos das telas do Levantamento (Task 5) ----
import { opsEditarProjeto } from "../../levantamento/js/operacoes.js";

const P5 = projetoBase({ responsavelEmail: "ana" + D, responsavelNome: "Ana", criadoPor: "sup" + D, kanbanCardId: "t5" });
caso("levantamento: ana finaliza p5 pela tela (comPedidoFechado) com pedido aberto", true, () => {
  const db = como("ana");
  const ops = opsFinalizar({ projetoId: "p5", projeto: P5, card: T5, auditId: db.collection("levantamento/dados/auditoria").doc().id, usuario: pessoa("ana"), col });
  return aplicarOps(db, comPedidoFechado(ops, { pedidoId: "x5", cardId: "t5", status: "cancelada", usuario: pessoa("ana"), col }));
});
const editarP5 = (nome, fechaPedido) => {
  const depois = { ...P5, responsavelEmail: "beto" + D, responsavelNome: "Beto" };
  const ops = opsEditarProjeto({ projetoId: "p5", antes: P5, depois, col });
  const status = statusFechamentoJunto({ ...X5, id: "x5" }, { email: nome + D, permissao: PERM[nome] });
  return aplicarOps(como(nome), fechaPedido
    ? comPedidoFechado(ops, { pedidoId: "x5", cardId: "t5", status, usuario: pessoa(nome), col })
    : ops);
};
caso("levantamento: sup edita p5 trocando o responsavel e cancela o pedido no lote", true, () => editarP5("sup", true));
caso("levantamento: sup edita p5 trocando o responsavel sem fechar o pedido", false, () => editarP5("sup", false));

// ---- Renomear departamento com pedido aberto (tela de configuracao) ----
import { opsRenomearDepartamento } from "../../js/transferencias.js";
const colRen = { ...col, departamentos: "kanban_departamentos", acessos: "kanban_acessos" };
const renomearComercial = async (nome, fechaPedidos) => {
  const cards = [T1, T3, T4].map((c) => ({ ...c, departamento: "COMERCIAL" }));
  await semearDocs(env, {
    "kanban_departamentos/dc": { nome: "COMERCIAL" },
    ...Object.fromEntries(cards.map((c) => [`kanban_cards/${c.id}`, semId(c)])),
    "kanban_transferencias/x4": { ...X4, departamento: "COMERCIAL" }
  });
  const acessos = Object.entries(ACESSOS_LEV).map(([id, a]) => ({ id, ...a }));
  const ops = opsRenomearDepartamento({ depId: "dc", de: "COMERCIAL", para: "VENDAS",
    cards: fechaPedidos ? cards : cards.map((c) => ({ ...c, transferenciaId: "" })), acessos, usuario: pessoa(nome), col: colRen });
  return aplicarOps(como(nome), ops);
};
caso("admin renomeia o departamento com pedido aberto e cancela o pedido no lote", true, () => renomearComercial("admin", true));
caso("admin renomeia o departamento com pedido aberto sem fechar o pedido", false, () => renomearComercial("admin", false));

// ---- MIGRACAO e fixo: o Levantamento depende do nome ----
const noDepto = async (quem, nome, fn) => {
  await semearDocs(env, { "kanban_departamentos/dx": { nome } });
  return fn(como(quem).doc("kanban_departamentos/dx"));
};
caso("admin exclui MIGRACAO", false, () => noDepto("admin", "MIGRACAO", (d) => d.delete()));
caso("admin renomeia MIGRACAO", false, () => noDepto("admin", "MIGRACAO", (d) => d.update({ nome: "IMPLANTACAO" })));
caso("admin muda as listas da MIGRACAO", true, () => noDepto("admin", "MIGRACAO", (d) => d.update({ subtarefasPadrao: ["a"] })));
caso("admin exclui COMERCIAL", true, () => noDepto("admin", "COMERCIAL", (d) => d.delete()));
caso("admin renomeia COMERCIAL", true, () => noDepto("admin", "COMERCIAL", (d) => d.update({ nome: "VENDAS" })));
