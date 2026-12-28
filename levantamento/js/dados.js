// Levantamento: leituras no Firestore (SDK modular por CDN).
// Os nomes das colecoes vem de modelo.js (prefixados no ambiente de teste).
import {
  doc, getDoc, getDocs, getDocsFromServer, collection, onSnapshot, query, where, getCountFromServer,
  runTransaction, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { RAIZ, colecao, caminhoProjeto, caminhoCatalogoItem, caminhoSenha, caminhoSistema, caminhoObsItem, caminhoChecklist, DEPARTAMENTO } from "./modelo.js";
import { validarCadastro } from "./checklist-modelo.js";
import { nomeDoEmail, ondeProcurarCard, juntarItens, padraoDosDocs, ordenarSistemas, obsDosDocs, OBS_VAZIA, ehSistemaPadrao } from "./negocio.js";
import { CAMINHO_CATALOGO_PRONTO, ordenarCatalogo, catalogoComoMapa, lerComReserva } from "./catalogo.js";

// Projeto pelo id, ou null se nao existir. Sem permissao, o erro sobe.
export async function lerProjeto(db, id) {
  const snap = await getDoc(doc(db, caminhoProjeto(id)));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

// Itens e subitens do projeto, cada um num mapa { [id]: dados }.
// doServidor: so o servidor responde (sem conexao, falha em vez de usar o
// cache); para decisoes como finalizar e aplicar o padrao.
export async function lerItensDoProjeto(db, id, { doServidor = false } = {}) {
  const ler = doServidor ? getDocsFromServer : getDocs;
  const [snapItens, snapSubs] = await Promise.all([
    ler(collection(db, `${caminhoProjeto(id)}/${colecao("itens")}`)),
    ler(collection(db, `${caminhoProjeto(id)}/${colecao("subitens")}`))
  ]);
  const itens = {};
  const subitens = {};
  snapItens.forEach((d) => { itens[d.id] = d.data(); });
  snapSubs.forEach((d) => { subitens[d.id] = d.data(); });
  return { itens, subitens };
}

// Catalogo para a tela do projeto e a finalizacao, por descricao:
//   { [itemId]: { descricao, temAtualizado, subitens: { [subId]: { descricao } } } }
export async function lerCatalogo(db) {
  return catalogoComoMapa(await lerCatalogoCompleto(db));
}

// Ve todos os projetos: admin, ou supervisor da MIGRACAO (igual as regras).
export function veTodosProjetos(permissao) {
  return !!(permissao && (permissao.admin
    || (permissao.supervisor && (permissao.departamentos || []).includes(DEPARTAMENTO))));
}

// Entra no Levantamento: admin ou quem tem MIGRACAO nos departamentos.
export function entraNoLevantamento(permissao) {
  return !!(permissao && (permissao.admin || (permissao.departamentos || []).includes(DEPARTAMENTO)));
}

// Projetos nas situacoes pedidas. Supervisor/admin: de todos; os demais: so os
// dele (a consulta precisa espelhar a regra, senao o Firestore nega a leitura).
function consultaProjetos(db, { permissao, email }, situacoes) {
  const filtros = [where("situacao", "in", situacoes)];
  if (!veTodosProjetos(permissao)) filtros.unshift(where("responsavelEmail", "==", email));
  return query(collection(db, `${RAIZ}/${colecao("projetos")}`), ...filtros);
}
const projetosDe = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) }));

// Em tempo real: as listas escutam so os abertos (0 e 1).
export function escutarProjetos(db, quem, situacoes, aoMudar, aoFalhar) {
  return onSnapshot(consultaProjetos(db, quem, situacoes), (snap) => aoMudar(projetosDe(snap)), aoFalhar);
}

// Uma leitura (encerrados, quando o filtro pede; todos, na conferencia do dia).
export async function lerProjetos(db, quem, situacoes) {
  return projetosDe(await getDocs(consultaProjetos(db, quem, situacoes)));
}

// Cards da MIGRACAO no quadro (para mostrar a coluna de cada projeto).
// Usuario comum so pode ler os dele e os sem responsavel (regra do quadro).
export function escutarCardsMigracao(db, colCards, { permissao, email }, aoMudar, aoFalhar) {
  const ref = collection(db, colCards);
  const q = veTodosProjetos(permissao)
    ? query(ref, where("departamento", "==", DEPARTAMENTO))
    : query(ref, where("departamento", "==", DEPARTAMENTO), where("responsavelEmail", "in", [email, ""]));
  return onSnapshot(q, (snap) => {
    const mapa = {};
    snap.docs.forEach((d) => { mapa[d.id] = { id: d.id, ...d.data() }; });
    aoMudar(mapa);
  }, aoFalhar);
}

// Documento do departamento MIGRACAO (colunas e subtarefas-padrao).
export async function lerDepartamentoMigracao(db, colDepartamentos) {
  const snap = await getDocs(query(collection(db, colDepartamentos), where("nome", "==", DEPARTAMENTO)));
  const d = snap.docs[0];
  return d ? { id: d.id, ...d.data() } : { nome: DEPARTAMENTO };
}

// Pessoas da MIGRACAO (so admin e supervisor conseguem ler o cadastro).
export async function pessoasDaMigracao(db, colAcessos) {
  const snap = await getDocs(query(collection(db, colAcessos), where("departamentos", "array-contains", DEPARTAMENTO)));
  return snap.docs
    .map((d) => {
      const email = (d.data().email || d.id || "").toLowerCase();
      return { email, nome: nomeDoEmail(email) };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

// Um projeto em tempo real (null se nao existir).
export function escutarProjeto(db, id, aoMudar, aoFalhar) {
  return onSnapshot(doc(db, caminhoProjeto(id)), (snap) => {
    aoMudar(snap.exists() ? { id: snap.id, ...snap.data({ serverTimestamps: "estimate" }) } : null);
  }, aoFalhar);
}

// Card ligado: no quadro, ou no arquivo (finalizados/cancelados). null se sumiu.
// Procura primeiro onde a situacao do projeto diz. col = { cards, finalizados,
// cancelados }. Volta { ...dados, id, ondeEsta }.
export async function lerCardLigado(db, cardId, col, situacao) {
  if (!cardId) return null;
  const nomes = { quadro: col.cards, finalizado: col.finalizados, cancelado: col.cancelados };
  for (const onde of ondeProcurarCard(situacao)) {
    const nome = nomes[onde];
    try {
      const snap = await getDoc(doc(db, nome, cardId));
      if (snap.exists()) return { id: snap.id, ...snap.data(), ondeEsta: onde };
    } catch (e) {
      if (e.code !== "permission-denied") throw e;
    }
  }
  return null;
}

// Itens e subitens do projeto em tempo real: aoMudar({ itens, subitens }),
// so depois que as duas escutas chegaram.
export function escutarItensDoProjeto(db, id, aoMudar, aoFalhar) {
  const chegar = juntarItens();
  const ouvir = (nome, chave) => onSnapshot(collection(db, `${caminhoProjeto(id)}/${colecao(nome)}`), (snap) => {
    const mapa = {};
    snap.docs.forEach((d) => { mapa[d.id] = d.data(); });
    const juntos = chegar(chave, mapa);
    if (juntos) aoMudar(juntos);
  }, aoFalhar);
  const a = ouvir("itens", "itens");
  const b = ouvir("subitens", "subitens");
  return () => { a(); b(); };
}

// Anotacao da senha do banco do cliente ("" se nao houver).
export async function lerSenha(db, id) {
  const snap = await getDoc(doc(db, caminhoSenha(id)));
  return snap.exists() ? (snap.data().valor || "") : "";
}

// Sistemas cadastrados: [{ id, nome }], o Padrao primeiro.
export async function lerSistemas(db) {
  const snap = await getDocs(collection(db, `${RAIZ}/${colecao("sistemas")}`));
  return ordenarSistemas(snap.docs.map((d) => ({ id: d.id, nome: d.data().nome || "" })));
}

// Padrao de um sistema: { itens: {[itemId]: {possui, observacao}}, subitens: {[subId]: {itemId, possui, observacao}} }.
export async function lerPadraoDoSistema(db, sistemaId) {
  if (!sistemaId) return padraoDosDocs([], []);
  const [it, sub] = await Promise.all([
    getDocs(collection(db, `${caminhoSistema(sistemaId)}/${colecao("padraoItens")}`)),
    getDocs(collection(db, `${caminhoSistema(sistemaId)}/${colecao("padraoSubitens")}`))
  ]);
  return padraoDosDocs(it.docs.map((d) => ({ id: d.id })), sub.docs.map((d) => ({ id: d.id, itemId: d.data().itemId })));
}

// Observacao por sistema (Obs). Sistema vazio ou Padrao: sem leitura.
export async function lerObsDoSistema(db, sistemaId) {
  if (!sistemaId || ehSistemaPadrao(sistemaId)) return OBS_VAZIA();
  const [it, sub] = await Promise.all([
    getDocs(collection(db, `${caminhoSistema(sistemaId)}/${colecao("obsItens")}`)),
    getDocs(collection(db, `${caminhoSistema(sistemaId)}/${colecao("obsSubitens")}`))
  ]);
  return obsDosDocs(it.docs.map((d) => ({ id: d.id, ...d.data() })), sub.docs.map((d) => ({ id: d.id, ...d.data() })));
}

// So a observacao de um item e dos subitens dele ("Incluir item").
export async function lerObsDoItem(db, sistemaId, itemId) {
  if (!sistemaId || ehSistemaPadrao(sistemaId)) return OBS_VAZIA();
  const [it, sub] = await Promise.all([
    getDoc(doc(db, caminhoObsItem(sistemaId, itemId))),
    getDocs(query(collection(db, `${caminhoSistema(sistemaId)}/${colecao("obsSubitens")}`), where("itemId", "==", itemId)))
  ]);
  return obsDosDocs(it.exists() ? [{ id: it.id, ...it.data() }] : [], sub.docs.map((d) => ({ id: d.id, ...d.data() })));
}

// Subitens de um item marcados no padrao de um sistema (so os desse item).
export async function lerPadraoSubitensDoItem(db, sistemaId, itemId) {
  const snap = await getDocs(query(collection(db, `${caminhoSistema(sistemaId)}/${colecao("padraoSubitens")}`), where("itemId", "==", itemId)));
  return new Set(snap.docs.map((d) => d.id));
}

// Quantos itens tem o padrao de um sistema (1 leitura, sem trazer os itens).
export async function contarPadraoDoSistema(db, sistemaId) {
  const snap = await getCountFromServer(collection(db, `${caminhoSistema(sistemaId)}/${colecao("padraoItens")}`));
  return snap.data().count;
}

// Catalogo com todos os campos, na ordem do cadastro (Padrao, Personalizada; posicao):
//   [{ id, descricao, tipoItem, temAtualizado, observacao, ordem?, subitens: [{ id, descricao }] }]
// Vem do documento pronto (1 leitura); sem ele, item por item.
export async function lerCatalogoCompleto(db) {
  return lerComReserva(() => lerCatalogoPronto(db), () => lerCatalogoItemPorItem(db));
}

// O documento pronto, ou null se ainda nao existe.
export async function lerCatalogoPronto(db) {
  const snap = await getDoc(doc(db, CAMINHO_CATALOGO_PRONTO));
  const itens = snap.exists() ? snap.data().itens : null;
  return Array.isArray(itens) ? ordenarCatalogo(itens) : null; // documento gravado antes da ordem tambem sai certo
}

// Leitura antiga: um documento por item e uma consulta de subitens por item.
// So para montar o documento pronto (ou quando ele falta).
export async function lerCatalogoItemPorItem(db) {
  const snap = await getDocs(collection(db, `${RAIZ}/${colecao("catalogoItens")}`));
  const lista = await Promise.all(snap.docs.map(async (d) => {
    const x = d.data();
    const subs = await getDocs(collection(db, `${caminhoCatalogoItem(d.id)}/${colecao("catalogoSubitens")}`));
    return {
      id: d.id,
      descricao: x.descricao || "",
      tipoItem: x.tipoItem || 1,
      temAtualizado: x.temAtualizado !== false,
      observacao: x.observacao || "",
      ...(Number.isInteger(x.ordem) ? { ordem: x.ordem } : {}),
      subitens: subs.docs.map((s) => ({ id: s.id, descricao: s.data().descricao || "",
        ...(Number.isInteger(s.data().ordem) ? { ordem: s.data().ordem } : {}) }))
    };
  }));
  return ordenarCatalogo(lista);
}

/* ---- Checklist da migracao ---- */

// Cadastro { etapas } ou null se ainda nao foi cadastrado.
export async function lerChecklist(db) {
  const snap = await getDoc(doc(db, caminhoChecklist()));
  return snap.exists() ? { etapas: snap.data().etapas || [] } : null;
}

// Le o cadastro de novo dentro de uma transacao, aplica a mudanca e grava: assim
// duas pessoas editando ao mesmo tempo nao apagam a mudanca uma da outra.
// mudar(cadastro) devolve o cadastro novo. Devolve o que foi gravado.
export async function gravarChecklist(db, mudar) {
  const ref = doc(db, caminhoChecklist());
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    const novo = mudar(snap.exists() ? { etapas: snap.data().etapas || [] } : { etapas: [] });
    const erros = validarCadastro(novo);
    if (erros.length) throw Object.assign(new Error(erros[0]), { code: "invalido" });
    tx.set(ref, { etapas: novo.etapas, atualizadoEm: serverTimestamp() });
    return { etapas: novo.etapas };
  });
}

// Respostas ja gravadas do checklist de um projeto: { [tarefaId]: dados }.
export async function lerRespostasChecklist(db, projetoId) {
  const snap = await getDocs(collection(db, `${caminhoProjeto(projetoId)}/${colecao("checklist")}`));
  return Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
}
