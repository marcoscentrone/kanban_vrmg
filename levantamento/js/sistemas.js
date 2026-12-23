/* ==========================================================================
   sistemas.js - Cadastro "Sistemas" do Levantamento
   --------------------------------------------------------------------------
   Sistema de origem do cliente e o padrao dele: uma lista de marcar com os
   itens/subitens do catalogo que ele tem. O projeto traz esta lista ao
   escolher o sistema. O sistema "Padrão" e todo o cadastro de Itens e
   Subitens (sem marcas, nao se exclui) e traz tudo com o possui vazio.
   Quem e da MIGRACAO ve, cria e edita (menos o Padrao); o Padrao so a
   supervisao de MIGRACAO e o admin criam (na primeira vez).
   ========================================================================== */

import { db } from "../../js/firebase-config.js";
import { doc, collection } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { protegerPagina, montarBarraUsuario } from "../../js/auth.js";
import { montarTopo } from "../../js/topo.js";
import {
  lerSistemas, lerPadraoDoSistema, contarPadraoDoSistema, lerCatalogoCompleto, veTodosProjetos, entraNoLevantamento
} from "./dados.js";
import { opsSalvarSistema, opsCriarSistemaPadrao } from "./operacoes.js";
import { executarOps } from "./executar.js";
import { emLotes, marcarNoPadrao, nomeDeSistemaValido, ehSistemaPadrao, padraoDoCatalogo, faltaSistemaPadrao } from "./negocio.js";
import { catalogoComoMapa } from "./catalogo.js";
import { RAIZ, colecao } from "./modelo.js";
import { $, escapeHtml, criarStatus } from "../../js/util.js";

const est = { podeGravar: false, supervisao: false, sistemas: [], contagens: {}, catalogo: [], editando: null, antes: null, depois: null,
  abertos: new Set() }; // itens com os subitens a mostra no modal

const setStatus = criarStatus($("statusLine"), { esconderVazio: true });

const novoId = (caminho) => doc(collection(db, caminho)).id;

/* ---------------- Lista ---------------- */

function render() {
  $("nSistemas").textContent = est.sistemas.length;
  $("dica").textContent = est.podeGravar ? "" : "Só a supervisão de MIGRACAO e o admin alteram este cadastro.";
  $("corpo").innerHTML = est.sistemas.length ? est.sistemas.map((s) => {
    const n = est.contagens[s.id] ?? "…";
    return `<tr>
      <td>${escapeHtml(s.nome)}${ehSistemaPadrao(s.id) ? " <small>(todo o cadastro)</small>" : ""}</td>
      <td>${n}</td>
      <td class="acoes"><button class="btn-ghost btn-sm" type="button" data-abrir="${escapeHtml(s.id)}">${est.podeGravar && !ehSistemaPadrao(s.id) ? "Editar" : "Ver itens"}</button></td>
    </tr>`;
  }).join("") : `<tr><td colspan="3" class="lev-vazio">Nenhum sistema cadastrado.</td></tr>`;
}

async function carregar() {
  est.sistemas = await lerSistemas(db);
  // O Padrao sempre existe: quem pode gravar o cria na primeira vez.
  if (est.supervisao && faltaSistemaPadrao(est.sistemas)) {
    try {
      await executarOps(db, opsCriarSistemaPadrao());
      est.sistemas = await lerSistemas(db);
    } catch (e) {
      console.error("[levantamento] sistema Padrao:", e);
    }
  }
  setStatus("");
  render();
  // Na lista basta a contagem; o padrao completo so e lido ao abrir o sistema.
  // O Padrao e todo o cadastro: conta os itens do catalogo, sem leitura.
  await Promise.all(est.sistemas.map(async (s) => {
    est.contagens[s.id] = ehSistemaPadrao(s.id) ? est.catalogo.length
      : await contarPadraoDoSistema(db, s.id).catch(() => "—");
  }));
  render();
}

/* ---------------- Modal ---------------- */

// Uma caixa por item e por subitem (subitem recuado). Existir no padrao = marcado.
// seta: "" no subitem; no item, o botao de abrir os subitens (ou um espaco do mesmo tamanho).
function linha(attrs, rotulo, marcado, sub, seta = "", extra = "") {
  const travado = est.podeGravar && !est.soVer ? "" : " disabled";
  return `<tr${sub ? ` class="sub"` : ""}><td><div class="lev-marcar-linha">${seta}<label class="lev-check"><input type="checkbox" ${attrs}${marcado ? " checked" : ""}${travado}> ${escapeHtml(rotulo)}</label>${extra}</div></td></tr>`;
}

function renderPadrao() {
  const p = est.depois;
  $("sPadrao").innerHTML = est.catalogo.length ? est.catalogo.map((it) => {
    const aberto = est.abertos.has(it.id);
    const seta = it.subitens.length
      ? `<button type="button" class="lev-seta" data-abrir-item="${escapeHtml(it.id)}" title="Subitens">${aberto ? "▾" : "▸"}</button>`
      : `<span class="lev-seta-vazia"></span>`;
    const marcados = it.subitens.filter((s) => p.subitens.has(s.id)).length;
    const conta = it.subitens.length ? `<small class="lev-conta">${marcados} de ${it.subitens.length} subitens</small>` : "";
    return linha(`data-item="${escapeHtml(it.id)}"`, it.descricao, p.itens.has(it.id), false, seta, conta) +
      (aberto ? it.subitens.map((s) => linha(`data-item="${escapeHtml(it.id)}" data-sub="${escapeHtml(s.id)}"`,
        s.descricao, p.subitens.has(s.id), true)).join("") : "");
  }).join("") : `<tr><td class="lev-vazio">Cadastre os itens em "Itens e Subitens" primeiro.</td></tr>`;
}

async function abrir(sistema) {
  est.editando = sistema || null;
  const ehPadrao = !!sistema && ehSistemaPadrao(sistema.id);
  est.soVer = !est.podeGravar || ehPadrao; // o Padrao nao se edita: e o cadastro
  $("erroSistema").textContent = "";
  $("tituloSistema").textContent = sistema ? (est.soVer ? sistema.nome : "Editar sistema") : "Novo sistema";
  $("sNome").value = sistema ? sistema.nome : "";
  $("sNome").disabled = est.soVer;
  $("sAviso").textContent = ehPadrao
    ? "O Padrão tem tudo o que está em Itens e Subitens; o que for cadastrado lá entra nele sozinho. Num projeto, os itens entram com o \"Possui\" em branco, para responder."
    : "Ao escolher o sistema num projeto, os itens marcados que ainda não estão na lista do projeto entram nela.";
  $("salvarSistema").style.display = est.soVer ? "none" : "";
  try {
    est.antes = ehPadrao ? padraoDoCatalogo(catalogoComoMapa(est.catalogo))
      : await lerPadraoDoSistema(db, sistema ? sistema.id : null);
  } catch (e) {
    console.error("[levantamento] padrao:", e);
    alert("Não foi possível ler o padrão deste sistema.");
    return;
  }
  est.depois = { itens: new Set(est.antes.itens), subitens: new Map(est.antes.subitens) };
  est.abertos = new Set();
  renderPadrao();
  $("overlaySistema").classList.add("show");
  if (!est.soVer) $("sNome").focus();
}

function fechar() {
  $("overlaySistema").classList.remove("show");
}

$("sPadrao").addEventListener("click", (ev) => {
  const b = ev.target.closest("[data-abrir-item]");
  if (!b) return;
  const id = b.dataset.abrirItem;
  if (est.abertos.has(id)) est.abertos.delete(id); else est.abertos.add(id);
  renderPadrao();
});

$("sPadrao").addEventListener("change", (ev) => {
  const c = ev.target;
  if (!c.dataset.item) return;
  est.depois = marcarNoPadrao(est.depois, { itemId: c.dataset.item, subId: c.dataset.sub, marcado: c.checked });
  renderPadrao();
});

async function salvar() {
  const erro = $("erroSistema");
  erro.textContent = "";
  const nome = $("sNome").value.trim();
  const outros = est.sistemas.filter((x) => !est.editando || x.id !== est.editando.id);
  const msg = nomeDeSistemaValido(nome, outros);
  if (msg) { erro.textContent = msg; $("sNome").focus(); return; }

  const sistemaId = est.editando ? est.editando.id : novoId(`${RAIZ}/${colecao("sistemas")}`);
  const padrao = false; // so o sistema Padrao leva a marca (regra)
  const ops = opsSalvarSistema({ sistemaId, nome, padrao, antes: est.antes, depois: est.depois });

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
    if (!est.editando) est.editando = { id: sistemaId, nome, padrao };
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
  est.podeGravar = true; // quem e da MIGRACAO cria e edita (regra de 23/12/2026)
  est.supervisao = veTodosProjetos(logado.permissao);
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
