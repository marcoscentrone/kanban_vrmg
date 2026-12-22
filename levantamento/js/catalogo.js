// Catalogo de itens num documento so (catalogoPronto/atual): as telas leem 1
// documento em vez de um por item e um por subitem. Quem salva um item regrava
// o documento no mesmo lote. Modulo puro (sem Firebase).
import { RAIZ, colecao } from "./modelo.js";
import { AGORA } from "./operacoes.js";

export const CAMINHO_CATALOGO_PRONTO = `${RAIZ}/${colecao("catalogoPronto")}/atual`;

const porNome = (a, b) => a.descricao.localeCompare(b.descricao, "pt-BR");

// [{ id, descricao, tipoItem, temAtualizado, observacao, subitens: [{ id, descricao }] }]
export function ordenarCatalogo(lista) {
  return lista.map((i) => ({ ...i, subitens: [...i.subitens].sort(porNome) })).sort(porNome);
}

// Formato da tela do projeto e da finalizacao:
//   { [itemId]: { descricao, temAtualizado, subitens: { [subId]: { descricao } } } }
export function catalogoComoMapa(lista) {
  return Object.fromEntries(lista.map((i) => [i.id, {
    descricao: i.descricao,
    temAtualizado: i.temAtualizado,
    subitens: Object.fromEntries(i.subitens.map((s) => [s.id, { descricao: s.descricao }]))
  }]));
}

export function opsCatalogoPronto(lista) {
  return [{ tipo: "set", caminho: CAMINHO_CATALOGO_PRONTO, dados: { itens: ordenarCatalogo(lista), atualizadoEm: AGORA } }];
}

// Catalogo com o item salvo: troca o de mesmo id ou acrescenta no fim.
export function comItem(lista, item) {
  return lista.some((i) => i.id === item.id) ? lista.map((i) => (i.id === item.id ? item : i)) : [...lista, item];
}

// Catalogo sem o item excluido.
export function semItem(lista, itemId) {
  return lista.filter((i) => i.id !== itemId);
}

// Le o documento pronto; sem ele (null) ou sem permissao (regra R1 ainda nao
// publicada), le item por item. Outros erros (ex.: sem conexao) seguem adiante.
export async function lerComReserva(lerPronto, lerItemPorItem) {
  try {
    const pronto = await lerPronto();
    if (pronto) return pronto;
  } catch (e) {
    if (!e || e.code !== "permission-denied") throw e;
  }
  return lerItemPorItem();
}
