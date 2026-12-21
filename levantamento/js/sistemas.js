/* ==========================================================================
   sistemas.js - Cadastro "Sistemas" do Levantamento
   --------------------------------------------------------------------------
   Sistema de origem do cliente e o padrao dele: o que costuma ter (possui)
   por item/subitem do catalogo. O projeto usa este padrao ao informar o
   sistema. Quem entra no Levantamento ve; supervisor de MIGRACAO e admin gravam.
   ========================================================================== */

import { db } from "../../js/firebase-config.js";
import { doc, collection } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { protegerPagina, montarBarraUsuario } from "../../js/auth.js";
import { montarTopo } from "../../js/topo.js";
import {
  lerSistemas, lerPadraoDoSistema, contarPadraoDoSistema, lerCatalogoCompleto, veTodosProjetos, entraNoLevantamento
} from "./dados.js";
import { opsSalvarSistema } from "./operacoes.js";
import { executarOps } from "./executar.js";
import { emLotes } from "./negocio.js";
import { RAIZ, colecao, RESPOSTAS, RESP_SIM, RESP_NAO, RESP_VERIFICAR } from "./modelo.js";

const $ = (id) => document.getElementById(id);
const est = { podeGravar: false, sistemas: [], contagens: {}, catalogo: [], editando: null, antes: null };

function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function setStatus(msg, isErro = false) {
  $("statusLine").textContent = msg;
  $("statusLine").classList.toggle("error", !!isErro);
  $("statusLine").style.display = msg ? "" : "none";
}

const novoId = (caminho) => doc(collection(db, caminho)).id;
const classePossui = (v) => (v === RESP_SIM ? "sim" : v === RESP_NAO ? "nao" : v === RESP_VERIFICAR ? "ver" : "");

/* ---------------- Lista ---------------- */

function render() {
  $("nSistemas").textContent = est.sistemas.length;
  $("dica").textContent = est.podeGravar ? "" : "Só a supervisão de MIGRACAO e o admin alteram este cadastro.";
  $("corpo").innerHTML = est.sistemas.length ? est.sistemas.map((s) => {
    const n = est.contagens[s.id] ?? "…";
    return `<tr>
      <td>${escapeHtml(s.nome)}</td>
      <td>${n}</td>
      <td class="acoes"><button class="btn-ghost btn-sm" type="button" data-abrir="${escapeHtml(s.id)}">${est.podeGravar ? "Editar" : "Ver padrão"}</button></td>
    </tr>`;
  }).join("") : `<tr><td colspan="3" class="lev-vazio">Nenhum sistema cadastrado.</td></tr>`;
}

async function carregar() {
  est.sistemas = await lerSistemas(db);
  setStatus("");
  render();
  // Na lista basta a contagem; o padrao completo so e lido ao abrir o sistema.
  await Promise.all(est.sistemas.map(async (s) => {
    est.contagens[s.id] = await contarPadraoDoSistema(db, s.id).catch(() => "—");
  }));
  render();
}

/* ---------------- Modal ---------------- */

function linha(r, attrs, rotulo, sub) {
  const travado = est.podeGravar ? "" : " disabled";
  const possui = r ? r.possui : null;
  return `<tr${sub ? ` class="sub"` : ""}><td>${escapeHtml(rotulo)}</td>
    <td><select ${attrs} data-campo="possui" class="${classePossui(possui)}"${travado}>
      <option value="">—</option>${RESPOSTAS.map((o) =>
        `<option value="${o.id}"${o.id === possui ? " selected" : ""}>${o.descricao === "NAO" ? "NÃO" : o.descricao}</option>`).join("")}
    </select></td>
    <td><input class="obs" ${attrs} data-campo="observacao" maxlength="5000" value="${escapeHtml(r ? r.observacao || "" : "")}"${travado}></td>
  </tr>`;
}

async function abrir(sistema) {
  est.editando = sistema || null;
  $("erroSistema").textContent = "";
  $("tituloSistema").textContent = sistema ? (est.podeGravar ? "Editar sistema" : sistema.nome) : "Novo sistema";
  $("sNome").value = sistema ? sistema.nome : "";
  $("sNome").disabled = !est.podeGravar;
  $("salvarSistema").style.display = est.podeGravar ? "" : "none";
  try {
    est.antes = sistema ? await lerPadraoDoSistema(db, sistema.id) : { itens: {}, subitens: {} };
  } catch (e) {
    console.error("[levantamento] padrao:", e);
    alert("Não foi possível ler o padrão deste sistema.");
    return;
  }
  $("sPadrao").innerHTML = est.catalogo.length ? est.catalogo.map((it) =>
    linha(est.antes.itens[it.id], `data-id="${escapeHtml(it.id)}"`, it.descricao, false) +
    it.subitens.map((s) => linha(est.antes.subitens[s.id],
      `data-id="${escapeHtml(s.id)}" data-item="${escapeHtml(it.id)}"`, s.descricao, true)).join("")
  ).join("") : `<tr><td colspan="3" class="lev-vazio">Cadastre os itens em "Itens e Subitens" primeiro.</td></tr>`;
  $("overlaySistema").classList.add("show");
  if (est.podeGravar) $("sNome").focus();
}

function fechar() {
  $("overlaySistema").classList.remove("show");
}

$("sPadrao").addEventListener("change", (ev) => {
  if (ev.target.dataset.campo === "possui") ev.target.className = classePossui(Number(ev.target.value));
});

// O padrao como esta no modal: { itens, subitens } no formato de opsSalvarSistema.
function lerPadraoDoModal() {
  const depois = { itens: {}, subitens: {} };
  $("sPadrao").querySelectorAll("select[data-campo=possui]").forEach((sel) => {
    const linhaEl = sel.closest("tr");
    const obs = linhaEl.querySelector("input[data-campo=observacao]").value.trim();
    const r = { possui: sel.value ? Number(sel.value) : null, observacao: obs };
    if (sel.dataset.item) depois.subitens[sel.dataset.id] = { ...r, itemId: sel.dataset.item };
    else depois.itens[sel.dataset.id] = r;
  });
  return depois;
}

async function salvar() {
  const erro = $("erroSistema");
  erro.textContent = "";
  const nome = $("sNome").value.trim();
  if (!nome) { erro.textContent = "Informe o nome do sistema."; $("sNome").focus(); return; }
  const repetido = est.sistemas.some((x) => x.nome.toLowerCase() === nome.toLowerCase()
    && (!est.editando || x.id !== est.editando.id));
  if (repetido) { erro.textContent = "Já existe um sistema com este nome."; return; }

  const sistemaId = est.editando ? est.editando.id : novoId(`${RAIZ}/${colecao("sistemas")}`);
  const ops = opsSalvarSistema({ sistemaId, nome, antes: est.antes, depois: lerPadraoDoModal() });

  const btn = $("salvarSistema");
  btn.disabled = true;
  try {
    // Lotes de 6: o primeiro leva o nome do sistema.
    for (const lote of emLotes(ops, 6)) await executarOps(db, lote);
    fechar();
    await carregar();
  } catch (e) {
    console.error("[levantamento] falha ao salvar sistema:", e);
    erro.textContent = e.code === "permission-denied"
      ? "Você não tem permissão para alterar o cadastro."
      : "Erro ao salvar (parte do padrão pode não ter sido gravada). Tente salvar de novo.";
    if (!est.editando) est.editando = { id: sistemaId, nome };
    est.antes = await lerPadraoDoSistema(db, sistemaId).catch(() => est.antes);
  } finally {
    btn.disabled = false;
  }
}

$("corpo").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-abrir]");
  if (b) abrir(est.sistemas.find((x) => x.id === b.dataset.abrir));
});
$("novoBtn").addEventListener("click", () => abrir(null));
$("fecharSistema").addEventListener("click", fechar);
$("salvarSistema").addEventListener("click", salvar);
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && $("overlaySistema").classList.contains("show")) fechar();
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
    est.catalogo = await lerCatalogoCompleto(db);
    await carregar();
  } catch (e) {
    console.error("[levantamento] sistemas:", e);
    setStatus(`Não foi possível ler os sistemas (${e.code || e.message}).`, true);
  }
});
