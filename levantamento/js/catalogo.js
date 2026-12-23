// Catalogo de itens num documento so (catalogoPronto/atual): as telas leem 1
// documento em vez de um por item e um por subitem. Quem salva um item regrava
// o documento no mesmo lote. Modulo puro (sem Firebase).
import { RAIZ, colecao, caminhoCatalogoItem } from "./modelo.js";
import { AGORA } from "./operacoes.js";

export const CAMINHO_CATALOGO_PRONTO = `${RAIZ}/${colecao("catalogoPronto")}/atual`;

const porNome = (a, b) => a.descricao.localeCompare(b.descricao, "pt-BR");
const posicao = (i) => (Number.isInteger(i.ordem) ? i.ordem : Infinity);
// Padrao (1) antes de Personalizada (2); dentro do tipo, a posicao escolhida
// arrastando; quem ainda nao tem posicao vai para o fim, por nome.
const porPosicao = (a, b) => (posicao(a) === posicao(b) ? 0 : posicao(a) < posicao(b) ? -1 : 1) || porNome(a, b);
const porTipoEPosicao = (a, b) => ((a.tipoItem || 1) - (b.tipoItem || 1)) || porPosicao(a, b);

// [{ id, descricao, tipoItem, temAtualizado, observacao, ordem?, subitens: [{ id, descricao, ordem? }] }]
// Subitens: a posicao escolhida arrastando; sem posicao, no fim por nome.
export function ordenarCatalogo(lista) {
  return lista.map((i) => ({ ...i, subitens: [...i.subitens].sort(porPosicao) })).sort(porTipoEPosicao);
}

// Arrastar: a lista de ids com "de" posto antes (ou depois) de "para".
export function moverItem(ids, de, para, depois) {
  if (de === para) return [...ids];
  const resto = ids.filter((id) => id !== de);
  const i = resto.indexOf(para);
  if (i < 0) return [...ids];
  resto.splice(depois ? i + 1 : i, 0, de);
  return resto;
}

// Grava a nova ordem de um grupo: so o campo ordem de cada item (o que saiu
// do catalogo fica de fora) e, por ultimo, o documento pronto.
export function opsOrdemCatalogo(atual, idsEmOrdem) {
  const existe = new Set(atual.map((i) => i.id));
  const ids = idsEmOrdem.filter((id) => existe.has(id));
  const nova = new Map(ids.map((id, n) => [id, n]));
  return [
    ...ids.map((id, n) => ({ tipo: "update", caminho: caminhoCatalogoItem(id), dados: { ordem: n } })),
    ...opsCatalogoPronto(atual.map((i) => (nova.has(i.id) ? { ...i, ordem: nova.get(i.id) } : i)))
  ];
}

// Posicao ao salvar: editar sem trocar de tipo mantem; item novo ou que trocou
// de tipo vai para o fim do grupo. Grupo sem nenhuma posicao: fica sem.
export function ordemDoItem(lista, item, tipoItem) {
  if (item && item.tipoItem === tipoItem) return item.ordem;
  const ordens = lista.filter((i) => i.tipoItem === tipoItem && (!item || i.id !== item.id) && Number.isInteger(i.ordem))
    .map((i) => i.ordem);
  return ordens.length ? Math.max(...ordens) + 1 : undefined;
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
