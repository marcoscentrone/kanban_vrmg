/* ==========================================================================
   itens.js - Cadastro "Itens e Subitens" do Levantamento
   --------------------------------------------------------------------------
   Catalogo de itens que o cliente pode ter (e os subitens de cada um).
   Quem entra no Levantamento ve; so supervisor de MIGRACAO e admin gravam.
   Excluir tira do catalogo; nos projetos que ja usam, a linha fica inativa.
   ========================================================================== */

import { db } from "../../js/firebase-config.js";
import { doc, collection } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { protegerPagina, montarBarraUsuario } from "../../js/auth.js";
import { montarTopo } from "../../js/topo.js";
import { lerCatalogoPronto, lerCatalogoItemPorItem, veTodosProjetos, entraNoLevantamento } from "./dados.js";
import { opsSalvarItemCatalogo, opsExcluirItemCatalogo } from "./operacoes.js";
import { opsCatalogoPronto, comItem, semItem } from "./catalogo.js";
import { executarOps } from "./executar.js";
import { RAIZ, colecao, caminhoCatalogoItem, TIPOS_ITEM } from "./modelo.js";
import { $, escapeHtml, criarStatus } from "../../js/util.js";

const est = { podeGravar: false, itens: [], editando: null, subs: [], excluidos: [] };
const AVISO_INATIVO = "Nos projetos que já usam, ele fica inativo.";

const setStatus = criarStatus($("statusLine"), { esconderVazio: true });

const novoId = (caminho) => doc(collection(db, caminho)).id;
const tipoTexto = (id) => (TIPOS_ITEM.find((t) => t.id === id) || TIPOS_ITEM[0]).descricao;

/* ---------------- Lista ---------------- */

function render() {
  $("nItens").textContent = est.itens.length;
  $("dica").textContent = est.podeGravar ? "" : "Só a supervisão de MIGRACAO e o admin alteram este cadastro.";
  $("corpo").innerHTML = est.itens.length ? est.itens.map((it) => `<tr>
      <td>${escapeHtml(it.descricao)}</td>
      <td>${escapeHtml(tipoTexto(it.tipoItem))}</td>
      <td>${it.temAtualizado ? "Sim" : "Não se aplica"}</td>
      <td>${it.subitens.length ? escapeHtml(it.subitens.map((s) => s.descricao).join(", ")) : "—"}</td>
      <td class="acoes">${est.podeGravar ? `<button class="btn-ghost btn-sm" type="button" data-editar="${escapeHtml(it.id)}">Editar</button>` : ""}</td>
    </tr>`).join("") : `<tr><td colspan="5" class="lev-vazio">Nenhum item cadastrado.</td></tr>`;
}

// Sem o documento pronto, quem pode gravar ja o monta (as outras telas passam
// a ler 1 documento so).
async function carregar() {
  est.itens = await lerCatalogoPronto(db);
  if (!est.itens) {
    est.itens = await lerCatalogoItemPorItem(db);
    if (est.podeGravar) await executarOps(db, opsCatalogoPronto(est.itens)).catch((e) => console.error("[levantamento] catalogo pronto:", e));
  }
  setStatus("");
  render();
}

/* ---------------- Modal ---------------- */

function renderSubs() {
  $("iSubitens").innerHTML = est.subs.length ? est.subs.map((s, i) => `<div class="lev-cad-sub">
      <input type="text" data-i="${i}" data-campo="descricao" maxlength="255" value="${escapeHtml(s.descricao)}" placeholder="Descrição do subitem">
      <button type="button" class="sub-remover" data-excluir-sub="${i}" title="Excluir subitem">&times;</button>
    </div>`).join("") : `<p class="lev-vazio">Nenhum subitem.</p>`;
}

function abrir(item) {
  est.editando = item || null;
  est.subs = item ? item.subitens.map((s) => ({ id: s.id, descricao: s.descricao })) : [];
  est.excluidos = [];
  $("excluirItem").style.display = item ? "" : "none";
  $("tituloItem").textContent = item ? "Editar item" : "Novo item";
  $("iDescricao").value = item ? item.descricao : "";
  $("iTipo").innerHTML = TIPOS_ITEM.map((t) =>
    `<option value="${t.id}"${t.id === (item ? item.tipoItem : 1) ? " selected" : ""}>${escapeHtml(t.descricao)}</option>`).join("");
  $("iAtualizado").checked = item ? item.temAtualizado : true;
  $("iObs").value = item ? item.observacao : "";
  $("erroItem").textContent = "";
  renderSubs();
  $("overlayItem").classList.add("show");
  $("iDescricao").focus();
}

function fechar() {
  $("overlayItem").classList.remove("show");
}

$("iSubitens").addEventListener("input", (ev) => {
  const i = ev.target.dataset.i;
  if (i == null) return;
  est.subs[Number(i)].descricao = ev.target.value;
});

// Subitem salvo pede confirmacao e so sai do catalogo ao salvar; novo so sai da lista.
$("iSubitens").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-excluir-sub]");
  if (!b) return;
  const s = est.subs[Number(b.dataset.excluirSub)];
  if (s.id) {
    if (!confirm(`Excluir o subitem "${s.descricao}"? ${AVISO_INATIVO}`)) return;
    est.excluidos.push(s.id);
  }
  est.subs.splice(Number(b.dataset.excluirSub), 1);
  renderSubs();
});

$("addSub").addEventListener("click", () => {
  est.subs.push({ id: null, descricao: "" });
  renderSubs();
  const campos = $("iSubitens").querySelectorAll("input[type=text]");
  campos[campos.length - 1].focus();
});

async function salvar() {
  const erro = $("erroItem");
  erro.textContent = "";
  const descricao = $("iDescricao").value.trim();
  if (!descricao) { erro.textContent = "Informe a descrição."; $("iDescricao").focus(); return; }
  const repetido = est.itens.some((x) => x.descricao.toLowerCase() === descricao.toLowerCase()
    && (!est.editando || x.id !== est.editando.id));
  if (repetido) { erro.textContent = "Já existe um item com esta descrição."; return; }

  // Subitem novo sem descricao e descartado; um que ja existe nao pode ficar vazio.
  const subs = [];
  for (const s of est.subs) {
    const d = s.descricao.trim();
    if (!d) {
      if (s.id) { erro.textContent = "Um subitem cadastrado não pode ficar sem descrição."; return; }
      continue;
    }
    subs.push({ ...s, descricao: d });
  }

  const itemId = est.editando ? est.editando.id : novoId(`${RAIZ}/${colecao("catalogoItens")}`);
  const subitens = subs.map((s) => ({
    ...s, id: s.id || novoId(`${caminhoCatalogoItem(itemId)}/${colecao("catalogoSubitens")}`)
  }));
  const dados = {
    descricao, tipoItem: Number($("iTipo").value), temAtualizado: $("iAtualizado").checked,
    observacao: $("iObs").value.trim()
  };

  const btn = $("salvarItem");
  btn.disabled = true;
  try {
    // O documento pronto sai do catalogo como esta agora no servidor (outra
    // pessoa pode ter salvo um item depois que esta tela abriu).
    const atual = await lerCatalogoItemPorItem(db);
    const item = { id: itemId, ...dados, subitens: subitens.map((s) => ({ id: s.id, descricao: s.descricao })) };
    await executarOps(db, [ // um lote: item, subitens e o documento pronto juntos
      ...opsSalvarItemCatalogo({ itemId, dados, subitens, excluidos: est.excluidos }),
      ...opsCatalogoPronto(comItem(atual, item))
    ]);
    fechar();
    await carregar();
  } catch (e) {
    console.error("[levantamento] falha ao salvar item:", e);
    erro.textContent = e.code === "permission-denied"
      ? "Você não tem permissão para alterar o cadastro."
      : "Erro ao salvar. Verifique a conexão e tente novamente.";
  } finally {
    btn.disabled = false;
  }
}

async function excluirItem() {
  const item = est.editando;
  if (!item || !confirm(`Excluir o item "${item.descricao}"? ${AVISO_INATIVO}`)) return;
  const erro = $("erroItem");
  erro.textContent = "";
  const btn = $("excluirItem");
  btn.disabled = true;
  try {
    const atual = await lerCatalogoItemPorItem(db);
    const doServidor = atual.find((x) => x.id === item.id);
    const subitemIds = (doServidor || item).subitens.map((s) => s.id);
    await executarOps(db, [ // um lote: subitens, item e o documento pronto juntos
      ...opsExcluirItemCatalogo({ itemId: item.id, subitemIds }),
      ...opsCatalogoPronto(semItem(atual, item.id))
    ]);
    fechar();
    await carregar();
  } catch (e) {
    console.error("[levantamento] falha ao excluir item:", e);
    erro.textContent = e.code === "permission-denied"
      ? "Você não tem permissão para alterar o cadastro."
      : "Erro ao excluir. Verifique a conexão e tente novamente.";
  } finally {
    btn.disabled = false;
  }
}

$("corpo").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-editar]");
  if (b) abrir(est.itens.find((x) => x.id === b.dataset.editar));
});
$("novoBtn").addEventListener("click", () => abrir(null));
$("fecharItem").addEventListener("click", fechar);
$("salvarItem").addEventListener("click", salvar);
$("excluirItem").addEventListener("click", excluirItem);
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && $("overlayItem").classList.contains("show")) fechar();
});

protegerPagina().then(async (logado) => {
  montarBarraUsuario($("barraUsuario"), logado);
  montarTopo(logado.permissao, { raiz: "../" });
  if (!entraNoLevantamento(logado.permissao)) {
    setStatus("Você não tem acesso ao Levantamento. Ele é do departamento MIGRACAO.", true);
    return;
  }
  est.podeGravar = veTodosProjetos(logado.permissao);
  if (est.podeGravar) $("novoBtn").style.display = "";
  $("conteudo").style.display = "";
  try {
    await carregar();
  } catch (e) {
    console.error("[levantamento] catalogo:", e);
    setStatus(`Não foi possível ler os itens (${e.code || e.message}).`, true);
  }
});
