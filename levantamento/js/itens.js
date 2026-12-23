/* ==========================================================================
   itens.js - Cadastro "Itens e Subitens" do Levantamento
   --------------------------------------------------------------------------
   Catalogo de itens que o cliente pode ter (e os subitens de cada um).
   Quem e da MIGRACAO ve, cria e edita; excluir item ou subitem ja gravado e so
   da supervisao de MIGRACAO e do admin. Excluir tira do catalogo; nos projetos que ja usam, a linha fica inativa.
   ========================================================================== */

import { db } from "../../js/firebase-config.js";
import { doc, collection } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { protegerPagina, montarBarraUsuario } from "../../js/auth.js";
import { montarTopo } from "../../js/topo.js";
import { lerCatalogoPronto, lerCatalogoItemPorItem, veTodosProjetos, entraNoLevantamento } from "./dados.js";
import { opsSalvarItemCatalogo, opsExcluirItemCatalogo } from "./operacoes.js";
import { opsCatalogoPronto, comItem, semItem, moverItem, opsOrdemCatalogo, ordemDoItem } from "./catalogo.js";
import { executarOps } from "./executar.js";
import { RAIZ, colecao, caminhoCatalogoItem, TIPOS_ITEM } from "./modelo.js";
import { $, escapeHtml, criarStatus } from "../../js/util.js";

const est = { podeGravar: false, podeExcluir: false, itens: [], editando: null, subs: [], excluidos: [], arrastando: null, gravandoOrdem: false };
const AVISO_INATIVO = "Nos projetos que já usam, ele fica inativo.";

const setStatus = criarStatus($("statusLine"), { esconderVazio: true });

const novoId = (caminho) => doc(collection(db, caminho)).id;
const GRUPOS = [{ tipo: 1, titulo: "Migração padrão" }, { tipo: 2, titulo: "Personalizada" }];
const doTipo = (tipo) => est.itens.filter((i) => (i.tipoItem || 1) === tipo);

/* ---------------- Lista ---------------- */

// Um bloco por tipo, Padrao em cima. Na ordem da lista: e a que os projetos seguem.
function render() {
  const arrasta = est.podeGravar;
  $("nItens").textContent = est.itens.length;
  $("dica").textContent = arrasta
    ? "Arraste as linhas para mudar a ordem. Os projetos seguem esta ordem."
    : "Só a supervisão de MIGRACAO e o admin alteram este cadastro.";
  $("grupos").innerHTML = GRUPOS.map((g) => {
    const itens = doTipo(g.tipo);
    return `<h4 class="lev-sec">${g.titulo} <span class="lev-conta">${itens.length}</span></h4>
    <table class="lev-tabela lev-cad-itens">
      <thead><tr>${arrasta ? "<th></th>" : ""}<th class="lev-cad-nome">Item</th><th class="lev-cad-atu">Atualiza</th><th>Subitens</th><th></th></tr></thead>
      <tbody>${itens.length ? itens.map((it) => `<tr data-id="${escapeHtml(it.id)}" data-tipo="${g.tipo}"${arrasta ? ' draggable="true"' : ""}>
        ${arrasta ? '<td class="lev-pegador" title="Arraste para mudar a ordem">⋮⋮</td>' : ""}
        <td class="lev-cad-nome">${escapeHtml(it.descricao)}</td>
        <td class="lev-cad-atu">${it.temAtualizado ? "Sim" : "Não se aplica"}</td>
        <td class="lev-cad-subs">${it.subitens.length ? escapeHtml(it.subitens.map((s) => s.descricao).join(", ")) : "—"}</td>
        <td class="acoes">${arrasta ? `<button class="btn-ghost btn-sm" type="button" data-editar="${escapeHtml(it.id)}">Editar</button>` : ""}</td>
      </tr>`).join("") : `<tr><td colspan="${arrasta ? 5 : 4}" class="lev-vazio">Nenhum item.</td></tr>`}</tbody>
    </table>`;
  }).join("");
}

/* ---------------- Ordem (arrastar) ---------------- */

const linhaDe = (ev) => ev.target.closest && ev.target.closest("tr[data-id]");
const limparMarcas = () => document.querySelectorAll(".lev-alvo-antes, .lev-alvo-depois, .lev-arrastando")
  .forEach((tr) => tr.classList.remove("lev-alvo-antes", "lev-alvo-depois", "lev-arrastando"));
const depoisDe = (ev, tr) => { const r = tr.getBoundingClientRect(); return ev.clientY > r.top + r.height / 2; };

$("grupos").addEventListener("dragstart", (ev) => {
  const tr = linhaDe(ev);
  if (!tr || !est.podeGravar || est.gravandoOrdem) { ev.preventDefault(); return; }
  est.arrastando = { id: tr.dataset.id, tipo: Number(tr.dataset.tipo) };
  ev.dataTransfer.effectAllowed = "move";
  ev.dataTransfer.setData("text/plain", tr.dataset.id);
  tr.classList.add("lev-arrastando");
});

// So solta dentro do mesmo bloco: trocar de tipo e no Editar.
$("grupos").addEventListener("dragover", (ev) => {
  const tr = linhaDe(ev);
  if (!tr || !est.arrastando || Number(tr.dataset.tipo) !== est.arrastando.tipo) return;
  ev.preventDefault();
  const depois = depoisDe(ev, tr);
  document.querySelectorAll(".lev-alvo-antes, .lev-alvo-depois").forEach((x) => x.classList.remove("lev-alvo-antes", "lev-alvo-depois"));
  if (tr.dataset.id !== est.arrastando.id) tr.classList.add(depois ? "lev-alvo-depois" : "lev-alvo-antes");
});

$("grupos").addEventListener("drop", (ev) => {
  const tr = linhaDe(ev);
  const de = est.arrastando;
  if (!tr || !de || Number(tr.dataset.tipo) !== de.tipo) return;
  ev.preventDefault();
  const ids = doTipo(de.tipo).map((i) => i.id);
  const novo = moverItem(ids, de.id, tr.dataset.id, depoisDe(ev, tr));
  limparMarcas();
  est.arrastando = null;
  if (novo.join() !== ids.join()) gravarOrdem(de.tipo, novo);
});

$("grupos").addEventListener("dragend", () => { limparMarcas(); est.arrastando = null; });

// A tela ja mostra a nova ordem; grava sobre o catalogo como esta no servidor.
async function gravarOrdem(tipo, ids) {
  const pos = new Map(ids.map((id, n) => [id, n]));
  est.itens = [...est.itens.filter((i) => (i.tipoItem || 1) < tipo),
    ...doTipo(tipo).sort((a, b) => pos.get(a.id) - pos.get(b.id)),
    ...est.itens.filter((i) => (i.tipoItem || 1) > tipo)];
  render();
  est.gravandoOrdem = true;
  setStatus("Gravando a ordem…");
  try {
    const atual = await lerCatalogoItemPorItem(db);
    await executarOps(db, opsOrdemCatalogo(atual, ids)); // um lote: posicoes e o documento pronto
    await carregar();
  } catch (e) {
    console.error("[levantamento] falha ao gravar a ordem:", e);
    const msg = e.code === "permission-denied"
      ? "Você não tem permissão para alterar o cadastro."
      : "Não foi possível gravar a ordem. Verifique a conexão e tente novamente.";
    await carregar().catch(() => {}); // volta a ordem que esta gravada
    setStatus(msg, true);
  } finally {
    est.gravandoOrdem = false;
  }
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
  $("iSubitens").innerHTML = est.subs.length ? est.subs.map((s, i) => `<div class="lev-cad-sub" data-pos="${i}">
      <span class="lev-pegador" draggable="true" title="Arraste para mudar a ordem">⋮⋮</span>
      <input type="text" data-i="${i}" data-campo="descricao" maxlength="255" value="${escapeHtml(s.descricao)}" placeholder="Descrição do subitem">
      ${est.podeExcluir || !s.id ? `<button type="button" class="sub-remover" data-excluir-sub="${i}" title="Excluir subitem">&times;</button>` : ""}
    </div>`).join("") : `<p class="lev-vazio">Nenhum subitem.</p>`;
}

function abrir(item) {
  est.editando = item || null;
  est.subs = item ? item.subitens.map((s) => ({ id: s.id, descricao: s.descricao })) : [];
  est.excluidos = [];
  $("excluirItem").style.display = item && est.podeExcluir ? "" : "none";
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

// Arrastar subitem pelo pegador: a ordem da lista e a que fica gravada ao salvar.
let subArrastado = null;
const linhaSub = (ev) => ev.target.closest && ev.target.closest(".lev-cad-sub[data-pos]");
const limparSub = () => $("iSubitens").querySelectorAll(".lev-alvo-antes, .lev-alvo-depois, .lev-arrastando")
  .forEach((x) => x.classList.remove("lev-alvo-antes", "lev-alvo-depois", "lev-arrastando"));
$("iSubitens").addEventListener("dragstart", (ev) => {
  const linha = linhaSub(ev);
  if (!linha || !ev.target.classList.contains("lev-pegador")) return;
  subArrastado = Number(linha.dataset.pos);
  ev.dataTransfer.effectAllowed = "move";
  ev.dataTransfer.setData("text/plain", String(subArrastado));
  ev.dataTransfer.setDragImage(linha, 10, 10);
  linha.classList.add("lev-arrastando");
});
$("iSubitens").addEventListener("dragover", (ev) => {
  const linha = linhaSub(ev);
  if (!linha || subArrastado == null) return;
  ev.preventDefault();
  limparSub();
  if (Number(linha.dataset.pos) !== subArrastado) linha.classList.add(depoisDe(ev, linha) ? "lev-alvo-depois" : "lev-alvo-antes");
});
$("iSubitens").addEventListener("drop", (ev) => {
  const linha = linhaSub(ev);
  if (!linha || subArrastado == null) return;
  ev.preventDefault();
  const pos = est.subs.map((_, i) => i);
  const nova = moverItem(pos, subArrastado, Number(linha.dataset.pos), depoisDe(ev, linha));
  est.subs = nova.map((i) => est.subs[i]);
  subArrastado = null;
  renderSubs();
});
$("iSubitens").addEventListener("dragend", () => { subArrastado = null; limparSub(); });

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
  const subitens = subs.map((s, ordem) => ({
    ...s, ordem, id: s.id || novoId(`${caminhoCatalogoItem(itemId)}/${colecao("catalogoSubitens")}`)
  }));
  const tipoItem = Number($("iTipo").value);
  const dados = { descricao, tipoItem, temAtualizado: $("iAtualizado").checked, observacao: $("iObs").value.trim() };

  const btn = $("salvarItem");
  btn.disabled = true;
  try {
    // O documento pronto sai do catalogo como esta agora no servidor (outra
    // pessoa pode ter salvo um item depois que esta tela abriu).
    const atual = await lerCatalogoItemPorItem(db);
    // Item novo, ou que trocou de tipo, vai para o fim do bloco.
    const ordem = ordemDoItem(atual, atual.find((x) => x.id === itemId) || null, tipoItem);
    if (ordem !== undefined) dados.ordem = ordem;
    const item = { id: itemId, ...dados, subitens: subitens.map((s) => ({ id: s.id, descricao: s.descricao, ordem: s.ordem })) };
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

$("grupos").addEventListener("click", (ev) => {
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
  est.podeGravar = true; // quem e da MIGRACAO cria e edita (regra de 23/12/2026)
  est.podeExcluir = veTodosProjetos(logado.permissao);
  if (est.podeGravar) $("novoBtn").style.display = "";
  $("conteudo").style.display = "";
  try {
    await carregar();
  } catch (e) {
    console.error("[levantamento] catalogo:", e);
    setStatus(`Não foi possível ler os itens (${e.code || e.message}).`, true);
  }
});
