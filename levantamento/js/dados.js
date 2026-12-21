// Levantamento: leituras no Firestore (SDK modular por CDN).
// Os nomes das colecoes vem de modelo.js (prefixados no ambiente de teste).
import {
  doc, getDoc, getDocs, collection, onSnapshot, query, where, getCountFromServer
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { RAIZ, colecao, caminhoProjeto, caminhoCatalogoItem, caminhoSenha, caminhoSistema, DEPARTAMENTO } from "./modelo.js";
import { nomeDoEmail } from "./negocio.js";
import { CAMINHO_CATALOGO_PRONTO, ordenarCatalogo, catalogoComoMapa } from "./catalogo.js";

// Projeto pelo id, ou null se nao existir. Sem permissao, o erro sobe.
export async function lerProjeto(db, id) {
  const snap = await getDoc(doc(db, caminhoProjeto(id)));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
}

// Itens e subitens do projeto, cada um num mapa { [id]: dados }.
export async function lerItensDoProjeto(db, id) {
  const [snapItens, snapSubs] = await Promise.all([
    getDocs(collection(db, `${caminhoProjeto(id)}/${colecao("itens")}`)),
    getDocs(collection(db, `${caminhoProjeto(id)}/${colecao("subitens")}`))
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

// Projetos em tempo real. Supervisor/admin: todos; os demais: so os dele
// (a consulta precisa espelhar a regra, senao o Firestore nega a leitura).
export function escutarProjetos(db, { permissao, email }, aoMudar, aoFalhar) {
  const ref = collection(db, `${RAIZ}/${colecao("projetos")}`);
  const q = veTodosProjetos(permissao) ? ref : query(ref, where("responsavelEmail", "==", email));
  return onSnapshot(q, (snap) => {
    aoMudar(snap.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: "estimate" }) })));
  }, aoFalhar);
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
// col = { cards, finalizados, cancelados }. Volta { ...dados, id, ondeEsta }.
export async function lerCardLigado(db, cardId, col) {
  if (!cardId) return null;
  for (const [onde, nome] of [["quadro", col.cards], ["finalizado", col.finalizados], ["cancelado", col.cancelados]]) {
    try {
      const snap = await getDoc(doc(db, nome, cardId));
      if (snap.exists()) return { id: snap.id, ...snap.data(), ondeEsta: onde };
    } catch (e) {
      if (e.code !== "permission-denied") throw e;
    }
  }
  return null;
}

// Itens e subitens do projeto em tempo real: aoMudar({ itens, subitens }).
export function escutarItensDoProjeto(db, id, aoMudar, aoFalhar) {
  const atual = { itens: {}, subitens: {} };
  const ouvir = (nome, chave) => onSnapshot(collection(db, `${caminhoProjeto(id)}/${colecao(nome)}`), (snap) => {
    const mapa = {};
    snap.docs.forEach((d) => { mapa[d.id] = d.data(); });
    atual[chave] = mapa;
    aoMudar({ ...atual });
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

// Sistemas cadastrados: [{ id, nome }].
export async function lerSistemas(db) {
  const snap = await getDocs(collection(db, `${RAIZ}/${colecao("sistemas")}`));
  return snap.docs.map((d) => ({ id: d.id, nome: d.data().nome || "" }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

// Padrao de um sistema: { itens: {[itemId]: {possui, observacao}}, subitens: {[subId]: {itemId, possui, observacao}} }.
export async function lerPadraoDoSistema(db, sistemaId) {
  if (!sistemaId) return { itens: {}, subitens: {} };
  const [it, sub] = await Promise.all([
    getDocs(collection(db, `${caminhoSistema(sistemaId)}/${colecao("padraoItens")}`)),
    getDocs(collection(db, `${caminhoSistema(sistemaId)}/${colecao("padraoSubitens")}`))
  ]);
  const itens = {};
  const subitens = {};
  it.forEach((d) => { itens[d.id] = d.data(); });
  sub.forEach((d) => { subitens[d.id] = d.data(); });
  return { itens, subitens };
}

// Quantos itens tem o padrao de um sistema (1 leitura, sem trazer os itens).
export async function contarPadraoDoSistema(db, sistemaId) {
  const snap = await getCountFromServer(collection(db, `${caminhoSistema(sistemaId)}/${colecao("padraoItens")}`));
  return snap.data().count;
}

// Catalogo com todos os campos, por descricao:
//   [{ id, descricao, tipoItem, temAtualizado, observacao, subitens: [{ id, descricao, perguntar }] }]
// Vem do documento pronto (1 leitura); sem ele, item por item.
export async function lerCatalogoCompleto(db) {
  return (await lerCatalogoPronto(db)) || lerCatalogoItemPorItem(db);
}

// O documento pronto, ou null se ainda nao existe.
export async function lerCatalogoPronto(db) {
  const snap = await getDoc(doc(db, CAMINHO_CATALOGO_PRONTO));
  const itens = snap.exists() ? snap.data().itens : null;
  return Array.isArray(itens) ? itens : null;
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
      subitens: subs.docs.map((s) => ({ id: s.id, descricao: s.data().descricao || "", perguntar: !!s.data().perguntar }))
    };
  }));
  return ordenarCatalogo(lista);
}
