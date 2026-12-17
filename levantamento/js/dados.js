// Levantamento: leituras no Firestore (SDK modular por CDN).
// Os nomes das colecoes vem de modelo.js (prefixados no ambiente de teste).
import {
  doc, getDoc, getDocs, collection
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { RAIZ, colecao, caminhoProjeto, caminhoCatalogoItem } from "./modelo.js";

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

// Catalogo de itens com os subitens de cada um:
//   { [itemId]: { descricao, temAtualizado, subitens: { [subId]: { descricao } } } }
export async function lerCatalogo(db) {
  const snap = await getDocs(collection(db, `${RAIZ}/${colecao("catalogoItens")}`));
  const catalogo = {};
  await Promise.all(snap.docs.map(async (d) => {
    const dados = d.data();
    const subs = await getDocs(collection(db, `${caminhoCatalogoItem(d.id)}/${colecao("catalogoSubitens")}`));
    const subitens = {};
    subs.forEach((s) => { subitens[s.id] = { descricao: s.data().descricao || "" }; });
    catalogo[d.id] = {
      descricao: dados.descricao || "",
      temAtualizado: dados.temAtualizado !== false,
      subitens
    };
  }));
  return catalogo;
}
