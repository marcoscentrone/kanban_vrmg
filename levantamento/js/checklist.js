/* ==========================================================================
   checklist.js - Cadastro "Checklist" do Levantamento (Configuracoes)
   --------------------------------------------------------------------------
   Etapas e tarefas que todo projeto mostra na aba Checklist. Quem e da MIGRACAO
   e o admin criam, renomeiam, excluem e mudam a ordem (regra de 28/12/2026).
   Tarefa excluida continua a mostra, inativa, nos projetos que ja a marcaram.
   ========================================================================== */

import { db } from "../../js/firebase-config.js";
import { doc, collection } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { protegerPagina, montarBarraUsuario } from "../../js/auth.js";
import { montarTopo } from "../../js/topo.js";
import { lerChecklist, gravarChecklist, entraNoLevantamento } from "./dados.js";
import {
  MAX_TEXTO, comEtapa, renomearEtapa, semEtapa, comTarefa, renomearTarefa, semTarefa,
  moverEtapa, moverTarefa, digitandoEm, detalharTarefa
} from "./checklist-modelo.js";
import { CHECKLIST_INICIAL } from "./checklist-padrao.js";
import { RAIZ, colecao } from "./modelo.js";
import { $, escapeHtml, criarStatus } from "../../js/util.js";

const est = { cad: null, podeGravar: false, gravando: false, arrastando: null, adiado: false, detalhe: null }; // gravando: so para nao arrastar no meio
const AVISO_INATIVO = "Nos projetos que já marcaram, a tarefa fica inativa.";
const setStatus = criarStatus($("statusLine"), { esconderVazio: true });
const novoId = () => doc(collection(db, `${RAIZ}/${colecao("checklist")}`)).id;

/* ---------------- Lista ---------------- */

const campo = (chave, valor, classe) =>
  `<input class="${classe}" data-chave="${escapeHtml(chave)}" value="${escapeHtml(valor)}" maxlength="${MAX_TEXTO}"${est.podeGravar ? "" : " disabled"}>`;

function htmlEtapa(e) {
  const pode = est.podeGravar;
  return `<section class="lev-chk-bloco" data-etapa="${escapeHtml(e.id)}">
    <div class="lev-chk-cab">
      ${pode ? '<span class="lev-pegador" draggable="true" data-arrasta="etapa" title="Arraste para mudar a ordem das etapas">⋮⋮</span>' : ""}
      ${campo("e:" + e.id, e.nome, "lev-chk-nome")}
      <span class="lev-conta">${e.tarefas.length}</span>
      ${pode ? `<button class="link-btn" type="button" data-excluir-etapa="${escapeHtml(e.id)}">Excluir etapa</button>` : ""}
    </div>
    <table class="lev-tabela lev-chk-cad"><tbody>${e.tarefas.length ? e.tarefas.map((t) => `
      <tr data-tarefa="${escapeHtml(t.id)}" data-etapa="${escapeHtml(e.id)}">
        ${pode ? '<td class="lev-pegador" draggable="true" data-arrasta="tarefa" title="Arraste para mudar a ordem">⋮⋮</td>' : ""}
        <td>${campo("t:" + e.id + ":" + t.id, t.descricao, "lev-chk-tarefa")}</td>
        <td class="acoes">${pode ? `<button class="btn-ghost btn-sm${t.sql || t.mensagem ? " lev-chk-tem" : ""}" type="button" data-detalhe="${escapeHtml(t.id)}" title="SQL, mensagem e nome do relatório">SQL e mensagem${t.sql || t.mensagem ? " ●" : ""}</button>
          <button type="button" class="sub-remover" data-excluir-tarefa="${escapeHtml(t.id)}" title="Excluir tarefa">&times;</button>` : ""}</td>
      </tr>`).join("") : '<tr><td class="lev-vazio">Nenhuma tarefa.</td></tr>'}
    </tbody></table>
    ${pode ? `<button class="link-btn" type="button" data-nova-tarefa="${escapeHtml(e.id)}">+ Nova tarefa</button>` : ""}
  </section>`;
}

// Nao redesenha com a pessoa digitando num campo: espera ela sair (focusout).
function render() {
  if (digitandoEm($("etapas"), document.activeElement)) { est.adiado = true; return; }
  est.adiado = false;
  const etapas = est.cad ? est.cad.etapas : [];
  $("semCadastro").style.display = est.cad ? "none" : "";
  $("semearBtn").style.display = est.podeGravar ? "" : "none";
  $("novaEtapaBtn").style.display = est.cad && est.podeGravar ? "" : "none";
  $("nTarefas").textContent = etapas.reduce((n, e) => n + e.tarefas.length, 0);
  $("etapas").innerHTML = etapas.map(htmlEtapa).join("");
}

// Saiu de um campo: redesenha o que ficou esperando (depois do "change" e de o
// foco chegar ao proximo campo).
$("etapas").addEventListener("focusout", () => setTimeout(() => { if (est.adiado) render(); }, 0));

async function carregar() {
  est.cad = await lerChecklist(db);
  setStatus("");
  render();
}

/* ---------------- Gravar ---------------- */

// Uma gravacao por vez, na ordem: cada uma rele o cadastro na transacao.
let fila = Promise.resolve();
const gravar = (mudar) => (fila = fila.then(() => gravarAgora(mudar)));

async function gravarAgora(mudar) {
  est.gravando = true;
  setStatus("Salvando…");
  try {
    est.cad = await gravarChecklist(db, mudar);
    setStatus("");
    return true;
  } catch (e) {
    console.error("[levantamento] checklist:", e);
    setStatus(e.code === "permission-denied" ? "Você não tem permissão para alterar o checklist."
      : e.code === "invalido" ? e.message
      : "Erro ao salvar. Verifique a conexão e tente novamente.", true);
    return false;
  } finally {
    est.gravando = false;
    render();
  }
}

const pedirTexto = (pergunta, atual = "") => {
  const t = prompt(pergunta, atual);
  if (t === null) return null;
  if (!t.trim()) return null;
  return t.trim().slice(0, MAX_TEXTO);
};

$("semearBtn").addEventListener("click", () => {
  gravar((cad) => (cad.etapas.length ? cad : structuredClone(CHECKLIST_INICIAL)));
});

$("novaEtapaBtn").addEventListener("click", () => {
  const nome = pedirTexto("Nome da nova etapa:");
  if (nome) gravar((cad) => comEtapa(cad, novoId(), nome));
});

// Renomear: grava ao sair do campo. Vazio volta ao nome que estava.
$("etapas").addEventListener("change", (ev) => {
  const el = ev.target;
  const chave = el.dataset && el.dataset.chave;
  if (!chave) return;
  const texto = el.value.trim();
  if (!texto) {
    setStatus("O nome não pode ficar vazio.", true);
    el.value = el.defaultValue;
    return;
  }
  const [tipo, etapaId, tarefaId] = chave.split(":");
  if (tipo === "e") gravar((cad) => renomearEtapa(cad, etapaId, texto));
  else gravar((cad) => renomearTarefa(cad, etapaId, tarefaId, texto));
});

/* ---------------- SQL, mensagem e relatorio ---------------- */

function abrirDetalhe(etapaId, tarefaId) {
  const e = est.cad.etapas.find((x) => x.id === etapaId);
  const t = e && e.tarefas.find((x) => x.id === tarefaId);
  if (!t) return;
  est.detalhe = { etapaId, tarefaId };
  $("dTarefa").textContent = t.descricao;
  $("dSql").value = t.sql || "";
  $("dMensagem").value = t.mensagem || "";
  $("dRelatorio").value = t.nomeRelatorio || "";
  $("erroDet").textContent = "";
  $("overlayDet").classList.add("show");
  $("dSql").focus();
}

function fecharDetalhe() {
  $("overlayDet").classList.remove("show");
  est.detalhe = null;
}

async function salvarDetalhe() {
  if (!est.detalhe) return;
  const { etapaId, tarefaId } = est.detalhe;
  const detalhes = { sql: $("dSql").value, mensagem: $("dMensagem").value, nomeRelatorio: $("dRelatorio").value };
  const btn = $("salvarDet");
  btn.disabled = true;
  try {
    if (await gravar((cad) => detalharTarefa(cad, etapaId, tarefaId, detalhes))) fecharDetalhe();
    else $("erroDet").textContent = $("statusLine").textContent || "Não foi possível salvar.";
  } finally {
    btn.disabled = false;
  }
}

$("fecharDet").addEventListener("click", fecharDetalhe);
$("salvarDet").addEventListener("click", salvarDetalhe);
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && $("overlayDet").classList.contains("show")) fecharDetalhe();
});

$("etapas").addEventListener("click", (ev) => {
  const det = ev.target.closest("[data-detalhe]");
  if (det) {
    const tr = det.closest("tr");
    abrirDetalhe(tr.dataset.etapa, tr.dataset.tarefa);
    return;
  }
  const nova = ev.target.closest("[data-nova-tarefa]");
  if (nova) {
    const descricao = pedirTexto("Descrição da nova tarefa:");
    if (descricao) gravar((cad) => comTarefa(cad, nova.dataset.novaTarefa, novoId(), descricao));
    return;
  }
  const exEtapa = ev.target.closest("[data-excluir-etapa]");
  if (exEtapa) {
    const e = est.cad.etapas.find((x) => x.id === exEtapa.dataset.excluirEtapa);
    if (!e) return;
    const n = e.tarefas.length;
    if (!confirm(`Excluir a etapa "${e.nome}"${n ? ` e as ${n} tarefa(s) dela` : ""}?\n\n${AVISO_INATIVO}`)) return;
    gravar((cad) => semEtapa(cad, e.id));
    return;
  }
  const exTarefa = ev.target.closest("[data-excluir-tarefa]");
  if (exTarefa) {
    const tr = exTarefa.closest("tr");
    const etapaId = tr.dataset.etapa;
    const t = (est.cad.etapas.find((x) => x.id === etapaId) || { tarefas: [] }).tarefas.find((x) => x.id === tr.dataset.tarefa);
    if (!t || !confirm(`Excluir a tarefa "${t.descricao}"?\n\n${AVISO_INATIVO}`)) return;
    gravar((cad) => semTarefa(cad, etapaId, t.id));
  }
});

/* ---------------- Ordem (arrastar) ---------------- */

const limparMarcas = () => document.querySelectorAll(".lev-alvo-antes, .lev-alvo-depois, .lev-arrastando")
  .forEach((x) => x.classList.remove("lev-alvo-antes", "lev-alvo-depois", "lev-arrastando"));
const depoisDe = (ev, el) => { const r = el.getBoundingClientRect(); return ev.clientY > r.top + r.height / 2; };
// Alvo do arraste: outra tarefa da mesma etapa, ou outra etapa.
function alvoDe(ev) {
  const a = est.arrastando;
  if (!a) return null;
  if (a.tipo === "tarefa") {
    const tr = ev.target.closest && ev.target.closest("tr[data-tarefa]");
    return tr && tr.dataset.etapa === a.etapaId ? { el: tr, id: tr.dataset.tarefa } : null;
  }
  const sec = ev.target.closest && ev.target.closest("section[data-etapa]");
  return sec ? { el: sec, id: sec.dataset.etapa } : null;
}

$("etapas").addEventListener("dragstart", (ev) => {
  const pegador = ev.target.closest && ev.target.closest("[data-arrasta]");
  if (!pegador || !est.podeGravar || est.gravando) { ev.preventDefault(); return; }
  if (pegador.dataset.arrasta === "tarefa") {
    const tr = pegador.closest("tr");
    est.arrastando = { tipo: "tarefa", etapaId: tr.dataset.etapa, id: tr.dataset.tarefa, el: tr };
  } else {
    const sec = pegador.closest("section");
    est.arrastando = { tipo: "etapa", id: sec.dataset.etapa, el: sec };
  }
  ev.dataTransfer.effectAllowed = "move";
  ev.dataTransfer.setData("text/plain", est.arrastando.id);
  est.arrastando.el.classList.add("lev-arrastando");
});

$("etapas").addEventListener("dragover", (ev) => {
  const alvo = alvoDe(ev);
  if (!alvo) return;
  ev.preventDefault();
  document.querySelectorAll(".lev-alvo-antes, .lev-alvo-depois").forEach((x) => x.classList.remove("lev-alvo-antes", "lev-alvo-depois"));
  if (alvo.id !== est.arrastando.id) alvo.el.classList.add(depoisDe(ev, alvo.el) ? "lev-alvo-depois" : "lev-alvo-antes");
});

$("etapas").addEventListener("drop", (ev) => {
  const alvo = alvoDe(ev);
  const a = est.arrastando;
  if (!alvo || !a) return;
  ev.preventDefault();
  const depois = depoisDe(ev, alvo.el);
  limparMarcas();
  est.arrastando = null;
  if (alvo.id === a.id) return;
  if (a.tipo === "tarefa") gravar((cad) => moverTarefa(cad, a.etapaId, a.id, alvo.id, depois));
  else gravar((cad) => moverEtapa(cad, a.id, alvo.id, depois));
});

$("etapas").addEventListener("dragend", () => { limparMarcas(); est.arrastando = null; });

/* ---------------- Carga ---------------- */

protegerPagina().then(async (logado) => {
  montarBarraUsuario($("barraUsuario"), logado);
  montarTopo(logado.permissao, { raiz: "../" });
  if (!entraNoLevantamento(logado.permissao)) {
    setStatus("Você não tem acesso ao Levantamento. Ele é do departamento MIGRACAO.", true);
    return;
  }
  est.podeGravar = true; // quem e da MIGRACAO cria e edita (regra de 28/12/2026)
  $("conteudo").style.display = "";
  try {
    await carregar();
  } catch (e) {
    console.error("[levantamento] checklist:", e);
    setStatus(`Não foi possível ler o checklist (${e.code || e.message}).`, true);
  }
});
