// Regras da fase 2 do Levantamento: liberacao, projeto e card ligados
// (finalizar, cancelar, reabrir, responsavel). Executa as MESMAS listas de
// operacoes que as telas gravam (levantamento/js/operacoes.js).
import { test, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { assertSucceeds, assertFails } from "@firebase/rules-unit-testing";
import { negouPeloLimite } from "./veredito.mjs";
import { D, iniciarAmbiente, semearAcessos, semearDocs, como as comoEm, ACESSOS_LEV, projetoBase, aplicarOps } from "./ambiente.mjs";
import {
  opsCriarProjeto, opsLiberar, opsEditarProjeto, opsFinalizar, opsCancelar,
  opsReabrir, opsTrocarResponsavelCard, opsExcluirCadastrado, opsSalvarCardLigado,
  opsMarcarItem, opsSalvarItemCatalogo, opsSalvarSistema, opsExcluirItemCatalogo, opsListaDoProjeto, opsTirarDoProjeto
} from "../../levantamento/js/operacoes.js";
import { listaDoSistema } from "../../levantamento/js/negocio.js";

const R = "levantamento/dados";
const PROJ = `${R}/projetos`;
const col = { cards: "kanban_cards", finalizados: "cards_finalizados", cancelados: "cards_cancelados" };
const depto = { colunas: [{ id: "demanda", nome: "Demanda" }, { id: "fim", nome: "Fim" }], subtarefasPadrao: ["Kick-off", "Produtos"] };
const dados = { razaoSocial: "CLIENTE NOVO LTDA", cnpj: "11222333000181", dataInicio: "2026-12-17", dataPrevista: "2027-01-20" };
const pessoa = (nome) => ({ email: nome + D, nome: nome[0].toUpperCase() + nome.slice(1) });
let env;
const como = (nome) => comoEm(env, nome);

// Card do Kanban ligado (como o quadro grava).
const cardLigado = (id, projetoId, extra) => ({
  id, titulo: "Migração - CLIENTE TESTE LTDA", descricao: "", coluna: "fim", departamento: "MIGRACAO",
  responsavel: "Ana", responsavelEmail: "ana" + D, prioridade: "media", inicioPrevisto: "", fimPrevisto: "",
  finalizadoEm: null, criadoPor: "sup" + D, criadoEm: null, subtarefas: [], levantamentoId: projetoId, ...extra
});
const semId = ({ id, ...resto }) => resto;

const projCadastrado = projetoBase({ situacao: 0, responsavelEmail: "", responsavelNome: "", criadoPor: "sup" + D, kanbanCardId: undefined });
delete projCadastrado.kanbanCardId;

const K1 = cardLigado("k1", "p1");
const KB = cardLigado("kb", "pb", { criadoPor: "beto" + D });
const KC = cardLigado("kc", "pc", { criadoPor: "carla" + D });
const K2 = cardLigado("k2", "p2");

before(async () => { env = await iniciarAmbiente(); });
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await semearAcessos(env, ACESSOS_LEV);
  await semearDocs(env, {
    "kanban_departamentos/MIGRACAO": { nome: "MIGRACAO", ...depto },
    // p0: aguardando liberacao (sem responsavel, sem card).
    [`${PROJ}/p0`]: projCadastrado,
    [`${PROJ}/p0/itens/7`]: { projetoId: "p0", possui: 1, migrado: false, validado: false, atualizado: false, observacao: "" },
    // p1: liberado para a ana, card k1.
    [`${PROJ}/p1`]: projetoBase({ responsavelEmail: "ana" + D, responsavelNome: "Ana", criadoPor: "sup" + D, kanbanCardId: "k1" }),
    "kanban_cards/k1": semId(K1),
    // pb: criado pelo beto e liberado para a ana.
    [`${PROJ}/pb`]: projetoBase({ responsavelEmail: "ana" + D, criadoPor: "beto" + D, kanbanCardId: "kb" }),
    "kanban_cards/kb": semId(KB),
    // pc: card ligado criado por alguem de fora da MIGRACAO (carla).
    [`${PROJ}/pc`]: projetoBase({ responsavelEmail: "ana" + D, criadoPor: "sup" + D, kanbanCardId: "kc" }),
    "kanban_cards/kc": semId(KC),
    // p2: concluido, card k2 no arquivo.
    [`${PROJ}/p2`]: projetoBase({ situacao: 2, responsavelEmail: "ana" + D, criadoPor: "sup" + D, kanbanCardId: "k2" }),
    "cards_finalizados/k2": { ...semId(K2), status: "finalizado", arquivadoEm: new Date(), arquivadoPor: "ana" + D },
    // Card sem projeto (o Kanban de sempre).
    "kanban_cards/ku": { titulo: "Avulso", departamento: "MIGRACAO", responsavelEmail: "ana" + D, criadoPor: "ana" + D },
    [`${R}/catalogoItens/7`]: { descricao: "Produtos", tipoItem: 1, observacao: "" }
  });
});

const caso = (descricao, deve, fn) =>
  test(`${deve ? "PERMITE" : "NEGA"} ${descricao}`, async () => {
    if (deve) { await assertSucceeds(fn()); return; }
    const erro = await assertFails(fn());
    assert.equal(negouPeloLimite(erro.message), false, `negou pelo limite de expressoes, nao pela regra: ${erro.message}`);
  });

// Ids novos gerados pelo proprio Firestore, como a tela faz.
function ids(db) {
  return {
    projetoId: db.collection(PROJ).doc().id,
    cardId: db.collection("kanban_cards").doc().id,
    auditId: db.collection(`${R}/auditoria`).doc().id
  };
}

function criar(nome, responsavel) {
  const db = como(nome);
  return aplicarOps(db, opsCriarProjeto({ ...ids(db), dados, responsavel, departamento: depto, usuario: pessoa(nome), col }));
}

function liberar(nome, responsavel, { semCard = false } = {}) {
  const db = como(nome);
  let ops = opsLiberar({ projetoId: "p0", projeto: projCadastrado, cardId: ids(db).cardId, responsavel, departamento: depto, usuario: pessoa(nome), col });
  if (semCard) ops = ops.filter((o) => !o.caminho.startsWith("kanban_cards/"));
  return aplicarOps(db, ops);
}

const projetoDe = (id, extra) => ({ ...projetoBase({ responsavelEmail: "ana" + D, responsavelNome: "Ana", criadoPor: "sup" + D, kanbanCardId: "k1" }), ...extra });

// ---- Criacao: com responsavel nasce liberado; sem responsavel aguarda ----
caso("sup cria projeto sem responsavel (aguardando liberacao)", true, () => criar("sup", null));
caso("ana cria projeto sem responsavel", false, () => criar("ana", null));
caso("ana cria projeto para si com o card no lote", true, () => criar("ana", pessoa("ana")));
caso("sup cria projeto para o beto com o card no lote", true, () => criar("sup", pessoa("beto")));
caso("projeto aguardando nao nasce com card", false, () => {
  const db = como("sup");
  const ops = opsCriarProjeto({ ...ids(db), dados, responsavel: null, departamento: depto, usuario: pessoa("sup"), col });
  ops[0].dados.kanbanCardId = "kqualquer";
  return aplicarOps(db, ops);
});
caso("projeto nao nasce concluido", false, () => {
  const db = como("sup");
  const ops = opsCriarProjeto({ ...ids(db), dados, responsavel: pessoa("ana"), departamento: depto, usuario: pessoa("sup"), col });
  ops[0].dados.situacao = 2;
  return aplicarOps(db, ops);
});

// ---- Quem le ----
caso("ana le projeto aguardando liberacao", false, () => como("ana").doc(`${PROJ}/p0`).get());
caso("sup le projeto aguardando liberacao", true, () => como("sup").doc(`${PROJ}/p0`).get());
caso("beto le projeto criado por ele e liberado para a ana", false, () => como("beto").doc(`${PROJ}/pb`).get());
caso("ana le o projeto concluido dela", true, () => como("ana").doc(`${PROJ}/p2`).get());
caso("ana lista os proprios projetos", true, () => como("ana").collection(PROJ).where("responsavelEmail", "==", "ana" + D).get());

// ---- Liberar ----
caso("sup libera para a ana (card no mesmo lote)", true, () => liberar("sup", pessoa("ana")));
caso("ana libera", false, () => liberar("ana", pessoa("ana")));
caso("liberar sem o card no lote", false, () => liberar("sup", pessoa("ana"), { semCard: true }));
caso("liberar para a carla (COMERCIAL)", false, () => liberar("sup", pessoa("carla")));
caso("sup poe responsavel no aguardando sem liberar", false, () =>
  como("sup").doc(`${PROJ}/p0`).update({ responsavelEmail: "ana" + D }));
caso("projeto liberado volta para aguardando", false, () =>
  como("sup").doc(`${PROJ}/p1`).update({ situacao: 0, responsavelEmail: "" }));
caso("sup edita o projeto aguardando", true, () =>
  aplicarOps(como("sup"), opsEditarProjeto({ projetoId: "p0", antes: projCadastrado, depois: { ...projCadastrado, observacao: "ligar dia 20" }, col })));

// ---- Editar projeto liberado (leva ao card) ----
caso("ana muda a razao social e o titulo do card vai junto", true, () =>
  aplicarOps(como("ana"), opsEditarProjeto({ projetoId: "p1", antes: projetoDe("p1"), depois: projetoDe("p1", { razaoSocial: "NOVO NOME LTDA" }), col })));
caso("sup troca o responsavel no projeto e o card vai junto", true, () =>
  aplicarOps(como("sup"), opsEditarProjeto({ projetoId: "p1", antes: projetoDe("p1"), depois: projetoDe("p1", { responsavelEmail: "beto" + D, responsavelNome: "Beto" }), col })));
caso("sup troca o responsavel so no projeto, sem o card", false, () =>
  como("sup").doc(`${PROJ}/p1`).update({ responsavelEmail: "beto" + D, responsavelNome: "Beto" }));

// ---- Finalizar / cancelar: projeto e card juntos ----
const finalizar = (nome, projetoId, card, fn = opsFinalizar) => {
  const db = como(nome);
  return aplicarOps(db, fn({ projetoId, projeto: projetoDe(projetoId, { kanbanCardId: card.id }), card, auditId: ids(db).auditId, usuario: pessoa(nome), col }));
};
caso("ana finaliza (card arquivado + projeto concluido)", true, () => finalizar("ana", "p1", K1));
caso("projeto vai para 2 sem arquivar o card", false, () => como("ana").doc(`${PROJ}/p1`).update({ situacao: 2 }));
caso("projeto vai para 2 com o card em cancelados", false, () => {
  const db = como("ana");
  const ops = opsCancelar({ projetoId: "p1", projeto: projetoDe("p1"), card: K1, auditId: ids(db).auditId, usuario: pessoa("ana"), col });
  ops[2].dados.situacao = 2;
  return aplicarOps(db, ops);
});
caso("apagar card ligado sem mudar o projeto", false, () => como("ana").doc("kanban_cards/k1").delete());
caso("arquivar card ligado sem mudar o projeto", false, () => {
  const db = como("ana");
  return aplicarOps(db, opsFinalizar({ projetoId: "p1", projeto: projetoDe("p1"), card: K1, auditId: ids(db).auditId, usuario: pessoa("ana"), col }).slice(0, 2));
});
caso("carla finaliza card ligado (nao edita o projeto)", false, () => finalizar("carla", "pc", KC));
caso("ana cancela (card arquivado + projeto cancelado)", true, () => finalizar("ana", "p1", K1, opsCancelar));
caso("sup finaliza projeto da ana", true, () => finalizar("sup", "p1", K1));

// ---- Reabrir (restaurar o card no relatorio) ----
const reabrir = (nome, ops) => aplicarOps(como(nome), ops);
const opsReabrirP2 = () => opsReabrir({ projetoId: "p2", cardArquivado: K2, colArquivo: col.finalizados, colunaFinalId: "fim", col });
caso("ana reabre: card volta e projeto volta para liberado", true, async () => {
  await reabrir("ana", opsReabrirP2());
  const p = await como("ana").doc(`${PROJ}/p2`).get();
  assert.equal(p.data().situacao, 1);
});
const opsReabrirCom = (extra) => opsReabrir({ projetoId: "p2", cardArquivado: { ...K2, ...extra }, colArquivo: col.finalizados, colunaFinalId: "fim", col });
caso("reabrir com o card sem responsavel", false, () => reabrir("ana", opsReabrirCom({ responsavel: "", responsavelEmail: "" })));
caso("admin reabre com o card em outro departamento", false, () => reabrir("admin", opsReabrirCom({ departamento: "COMERCIAL" })));
caso("reabrir com o card de outro responsavel", false, () => reabrir("sup", opsReabrirCom({ responsavel: "Beto", responsavelEmail: "beto" + D })));
caso("reabrir o projeto sem recriar o card", false, () => como("ana").doc(`${PROJ}/p2`).update({ situacao: 1 }));
caso("recriar o card ligado sem reabrir o projeto", false, () => reabrir("ana", opsReabrirP2().slice(0, 2)));

// ---- Responsavel trocado no card (Kanban) ----
const trocar = (nome, novo, { soCard = false } = {}) => {
  let ops = opsTrocarResponsavelCard({ card: K1, novo, col });
  if (soCard) ops = ops.slice(0, 1);
  return aplicarOps(como(nome), ops);
};
caso("sup troca o responsavel do card para o beto (projeto junto)", true, () => trocar("sup", pessoa("beto")));
caso("trocar o responsavel do card ligado para vazio", false, () => trocar("sup", { email: "", nome: "" }));
caso("trocar o responsavel do card ligado para a carla", false, () => trocar("sup", pessoa("carla")));
caso("trocar o responsavel so no card, sem o projeto", false, () => trocar("sup", pessoa("beto"), { soCard: true }));

// ---- Modal do Kanban salvo num card ligado (todos os campos num lote) ----
const modalK1 = ({ id, levantamentoId, coluna, finalizadoEm, criadoPor, criadoEm, ...resto }) => resto;
const salvarModal = (nome, extra) =>
  aplicarOps(como(nome), opsSalvarCardLigado({ card: K1, dados: { ...modalK1(K1), descricao: "nova", ...extra }, col }));
caso("ana salva o modal do card ligado sem trocar o responsavel", true, () => salvarModal("ana"));
caso("sup salva o modal do card ligado trocando o responsavel para o beto", true, () =>
  salvarModal("sup", { responsavel: "Beto", responsavelEmail: "beto" + D }));
caso("sup salva o modal do card ligado com responsavel de fora da MIGRACAO", false, () =>
  salvarModal("sup", { responsavel: "Carla", responsavelEmail: "carla" + D }));

// ---- Card avulso nao se liga a projeto existente ----
caso("criar card com levantamentoId de projeto existente", false, () =>
  como("ana").doc("kanban_cards/knovo").set(semId(cardLigado("knovo", "p1"))));
caso("criar card com levantamentoId de projeto que nao existe", false, () =>
  como("ana").doc("kanban_cards/knovo").set(semId(cardLigado("knovo", "nao-existe"))));

// ---- Apagar projeto: so aguardando liberacao ----
caso("sup apaga projeto aguardando liberacao", true, () =>
  aplicarOps(como("sup"), opsExcluirCadastrado({ projetoId: "p0", itemIds: ["7"] })));
caso("sup apaga projeto aguardando liberacao junto com o checklist marcado", true, async () => {
  await semearDocs(env, { [`${PROJ}/p0/checklist/t01`]: { projetoId: "p0", etapa: "E", descricao: "A", feito: true, data: "", observacao: "" } });
  return aplicarOps(como("sup"), opsExcluirCadastrado({ projetoId: "p0", itemIds: ["7"], checklistIds: ["t01"] }));
});
caso("sup apaga projeto liberado", false, () => como("sup").doc(`${PROJ}/p1`).delete());
caso("ana apaga o proprio projeto liberado", false, () => como("ana").doc(`${PROJ}/p1`).delete());

// ---- Catalogo: temAtualizado ----
caso("sup grava temAtualizado false no catalogo", true, () =>
  como("sup").doc(`${R}/catalogoItens/7`).set({ descricao: "Produtos", tipoItem: 1, observacao: "", temAtualizado: false }));
caso("temAtualizado que nao e booleano", false, () =>
  como("sup").doc(`${R}/catalogoItens/7`).update({ temAtualizado: "x" }));

// ---- Card sem levantamentoId: como hoje ----
caso("ana cria card sem levantamentoId", true, () =>
  como("ana").doc("kanban_cards/kv").set({ titulo: "Novo", departamento: "MIGRACAO", responsavelEmail: "ana" + D, criadoPor: "ana" + D }));
caso("ana cria card com levantamentoId vazio", true, () =>
  como("ana").doc("kanban_cards/kv").set({ titulo: "Novo", departamento: "MIGRACAO", responsavelEmail: "ana" + D, criadoPor: "ana" + D, levantamentoId: "" }));
caso("ana atualiza card sem levantamentoId (inclusive tira o responsavel)", true, () =>
  como("ana").doc("kanban_cards/ku").update({ titulo: "Outro", responsavelEmail: "" }));
caso("ana apaga card sem levantamentoId", true, () => como("ana").doc("kanban_cards/ku").delete());

// ---- Telas: aba Itens do projeto e cadastros (mesmas listas das telas) ----
const marcar = (nome, args) => aplicarOps(como(nome), opsMarcarItem({ projetoId: "p1", ...args }));
caso("ana (responsavel) cria o item 7 no projeto pelo possui", true, () => marcar("ana", { id: "7", atual: null, campo: "possui", valor: 1 }));
caso("ana (responsavel) cria o subitem do item 7", true, () => marcar("ana", { subitem: true, id: "s1", itemId: "7", atual: null, campo: "possui", valor: 3 }));
caso("beto (nao e o responsavel) marca item do projeto da ana", false, () => marcar("beto", { id: "7", atual: null, campo: "possui", valor: 1 }));
caso("ana marca migrado num item que ja existe", true, async () => {
  await marcar("ana", { id: "7", atual: null, campo: "possui", valor: 1 });
  return marcar("ana", { id: "7", atual: { possui: 1 }, campo: "migrado", valor: true });
});

const itemCat = (nome) => aplicarOps(como(nome), opsSalvarItemCatalogo({
  itemId: "8", dados: { descricao: "Clientes", tipoItem: 1, temAtualizado: false, observacao: "" },
  subitens: [{ id: "c1", descricao: "Limite de credito", perguntar: true }]
}));
caso("sup grava item do catalogo com subitem", true, () => itemCat("sup"));
caso("ana (comum da MIGRACAO) grava item do catalogo com subitem", true, () => itemCat("ana"));
caso("carla (COMERCIAL) grava item do catalogo", false, () => itemCat("carla"));

const sistema = (nome) => aplicarOps(como(nome), opsSalvarSistema({
  sistemaId: "sx", nome: "Sistema X", padrao: false,
  antes: { itens: new Set(), subitens: new Map() },
  depois: { itens: new Set(["7"]), subitens: new Map([["c1", "7"]]) }
}));
caso("sup grava sistema com o padrao", true, () => sistema("sup"));
caso("ana (comum da MIGRACAO) grava sistema com o padrao", true, () => sistema("ana"));
caso("carla (COMERCIAL) grava sistema", false, () => sistema("carla"));
caso("ana (comum da MIGRACAO) desmarca item e subitem do sistema", true, async () => {
  await sistema("ana");
  return aplicarOps(como("ana"), opsSalvarSistema({
    sistemaId: "sx", nome: "Sistema X", padrao: false,
    antes: { itens: new Set(["7"]), subitens: new Map([["c1", "7"]]) },
    depois: { itens: new Set(), subitens: new Map() }
  }));
});
caso("sup desmarca item e subitem do sistema", true, async () => {
  await sistema("sup");
  return aplicarOps(como("sup"), opsSalvarSistema({
    sistemaId: "sx", nome: "Sistema X", padrao: true,
    antes: { itens: new Set(["7"]), subitens: new Map([["c1", "7"]]) },
    depois: { itens: new Set(), subitens: new Map() }
  }));
});
caso("sup exclui item do catalogo com subitem", true, async () => {
  await itemCat("sup");
  return aplicarOps(como("sup"), opsExcluirItemCatalogo({ itemId: "8", subitemIds: ["c1"] }));
});
caso("ana exclui item do catalogo", false, async () => {
  await itemCat("sup");
  return aplicarOps(como("ana"), opsExcluirItemCatalogo({ itemId: "8", subitemIds: [] }));
});

const CAT_LISTA = { 7: { descricao: "PRODUTOS", temAtualizado: true, subitens: { c1: { descricao: "EAN" }, c2: { descricao: "PESO" } } } };
const lista = (nome, possui) => aplicarOps(como(nome), opsListaDoProjeto({ projetoId: "p1", ...listaDoSistema({
  catalogo: CAT_LISTA, padrao: { itens: new Set(["7"]), subitens: new Map([["c1", "7"], ["c2", "7"]]) },
  possui, itensAtuais: {}, subitensAtuais: {}
}) }));
caso("ana (responsavel) grava a lista do sistema migrado no projeto", true, () => lista("ana", 1));
caso("ana grava a lista com possui vazio (Incluir item)", true, () => lista("ana", undefined));
caso("ana grava a lista com possui VERIFICAR (Tudo e sistema Padrao)", true, () => lista("ana", 3));
caso("beto grava a lista no projeto da ana", false, () => lista("beto", 1));
caso("ana tira do projeto item que ninguem mexeu", true, async () => {
  await lista("ana", undefined);
  return aplicarOps(como("ana"), opsTirarDoProjeto({ projetoId: "p1", itemId: "7", subitemIds: ["c1", "c2"] }));
});
