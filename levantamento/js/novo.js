/* ==========================================================================
   novo.js - Novo projeto, liberar e excluir (lista de projetos)
   --------------------------------------------------------------------------
   Novo projeto: so cinco campos. Com responsavel, nasce liberado e o card
   aparece no quadro (mesmo lote). Sem responsavel (so supervisor/admin), fica
   aguardando liberacao. Liberar = escolher o responsavel (o card nasce agora).
   ========================================================================== */

import {
  db, COLECAO_CARDS, COLECAO_FINALIZADOS, COLECAO_CANCELADOS, COLECAO_ACESSOS
} from "../../js/firebase-config.js";
import { doc, collection, getDocs } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { estado, render, pronto, GESTAO } from "./lista.js";
import { pessoasDaMigracao, veTodosProjetos, entraNoLevantamento } from "./dados.js";
import { opsCriarProjeto, opsLiberar, opsExcluirCadastrado } from "./operacoes.js";
import { executarOps } from "./executar.js";
import { nomeDoEmail } from "./negocio.js";
import { confirmarCnpj } from "./resumo-dados.js";
import { RAIZ, colecao, normalizarCnpj, validarCnpj, tituloCard, caminhoProjeto } from "./modelo.js";

const $ = (id) => document.getElementById(id);
const col = { cards: COLECAO_CARDS, finalizados: COLECAO_FINALIZADOS, cancelados: COLECAO_CANCELADOS };
const SEM_RESP = "";

let pessoas = [];          // [{email, nome}] da MIGRACAO (so supervisor/admin leem)
let supervisor = false;

const novoId = (caminhoColecao) => doc(collection(db, caminhoColecao)).id;

function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

function usuarioAtual() {
  return { email: estado.logado.email, nome: nomeDoEmail(estado.logado.email) };
}

/* ---------------- Novo projeto ---------------- */

function abrirNovo() {
  ["fRazao", "fCnpj", "fInicio", "fPrevista"].forEach((id) => { $(id).value = ""; });
  $("erroNovo").textContent = "";
  if (supervisor) {
    $("fResp").style.display = "";
    $("fRespFixo").style.display = "none";
    $("fResp").innerHTML = `<option value="${SEM_RESP}">— deixar aguardando liberação —</option>` +
      pessoas.map((p) => `<option value="${escapeHtml(p.email)}">${escapeHtml(p.nome)}</option>`).join("");
    $("hintResp").textContent = "Sem responsável, o projeto fica aguardando liberação (sem card), em Configurações › Projetos.";
  } else {
    $("fResp").style.display = "none";
    $("fRespFixo").style.display = "";
    $("fRespFixo").innerHTML = `${escapeHtml(usuarioAtual().nome)} <span class="voce">você</span>`;
    $("hintResp").textContent = "Só a supervisora de MIGRACAO pode escolher outra pessoa.";
  }
  atualizarAviso();
  $("overlayNovo").classList.add("show");
  $("fRazao").focus();
}

function fecharNovo() {
  $("overlayNovo").classList.remove("show");
}

function responsavelEscolhido() {
  if (!supervisor) return usuarioAtual();
  const email = $("fResp").value;
  return email ? pessoas.find((p) => p.email === email) || null : null;
}

function atualizarAviso() {
  const razao = $("fRazao").value.trim() || "<razão social>";
  $("avisoCard").innerHTML = responsavelEscolhido()
    ? `Ao salvar, o card <b>"${escapeHtml(tituloCard(razao))}"</b> aparece no Kanban do responsável, para agendar o kick off.`
    : "Ao salvar, o projeto fica aguardando liberação. O card só é criado quando ele for liberado.";
}

async function salvarNovo() {
  const erro = $("erroNovo");
  erro.textContent = "";
  const razaoSocial = $("fRazao").value.trim();
  const cnpj = normalizarCnpj($("fCnpj").value);
  const dataInicio = $("fInicio").value;
  const dataPrevista = $("fPrevista").value;

  if (!razaoSocial) { erro.textContent = "Informe a razão social."; $("fRazao").focus(); return; }
  if (!validarCnpj(cnpj)) { erro.textContent = "CNPJ inválido."; $("fCnpj").focus(); return; }
  if (dataInicio && dataPrevista && dataPrevista < dataInicio) {
    erro.textContent = "A data prevista não pode ser antes do início."; $("fPrevista").focus(); return;
  }

  const responsavel = responsavelEscolhido();
  const btn = $("salvarNovo");
  btn.disabled = true;
  try {
    if (!(await confirmarCnpj(db, cnpj))) return;
    const ops = opsCriarProjeto({
      projetoId: novoId(`${RAIZ}/${colecao("projetos")}`),
      cardId: novoId(COLECAO_CARDS),
      auditId: novoId(`${RAIZ}/${colecao("auditoria")}`),
      dados: { razaoSocial, cnpj, dataInicio, dataPrevista },
      responsavel,
      departamento: estado.departamento,
      usuario: usuarioAtual(),
      col
    });
    await executarOps(db, ops);
    fecharNovo();
  } catch (e) {
    console.error("[levantamento] falha ao criar projeto:", e);
    erro.textContent = e.code === "permission-denied"
      ? "Você não tem permissão para criar este projeto."
      : "Erro ao salvar. Verifique a conexão e tente novamente.";
  } finally {
    btn.disabled = false;
  }
}

/* ---------------- Liberar e excluir (bloco amarelo) ---------------- */

function selectResponsavel(p) {
  return `<select data-resp="${escapeHtml(p.id)}"><option value="">Escolher…</option>` +
    pessoas.map((x) => `<option value="${escapeHtml(x.email)}">${escapeHtml(x.nome)}</option>`).join("") +
    `</select>`;
}

function acoesEspera(p) {
  return `<button class="btn-primary btn-sm" type="button" data-liberar="${escapeHtml(p.id)}">Liberar</button>
    <button class="link-btn" type="button" data-excluir="${escapeHtml(p.id)}">Excluir</button>`;
}

async function liberar(id, botao) {
  const p = estado.projetos.find((x) => x.id === id);
  const email = document.querySelector(`select[data-resp="${CSS.escape(id)}"]`)?.value || "";
  const responsavel = pessoas.find((x) => x.email === email);
  if (!p) return;
  if (!responsavel) { alert("Escolha o responsável antes de liberar."); return; }
  if (!confirm(`Liberar "${p.razaoSocial}" para ${responsavel.nome}?\n\nO card aparece no Kanban dele.`)) return;
  botao.disabled = true;
  try {
    await executarOps(db, opsLiberar({
      projetoId: id, projeto: p, cardId: novoId(COLECAO_CARDS), responsavel,
      departamento: estado.departamento, usuario: usuarioAtual(), col
    }));
  } catch (e) {
    console.error("[levantamento] falha ao liberar:", e);
    alert(e.code === "permission-denied" ? "Você não tem permissão para liberar este projeto." : "Erro ao liberar. Tente novamente.");
  } finally {
    botao.disabled = false;
  }
}

async function excluir(id, botao) {
  const p = estado.projetos.find((x) => x.id === id);
  if (!p) return;
  if (!confirm(`Excluir o cadastro de "${p.razaoSocial}"?\n\nEle ainda não tem card e será apagado de vez.`)) return;
  botao.disabled = true;
  try {
    // Itens/subitens que a supervisora possa ter preenchido antes de liberar.
    const [itens, subs] = await Promise.all([
      getDocs(collection(db, `${caminhoProjeto(id)}/${colecao("itens")}`)),
      getDocs(collection(db, `${caminhoProjeto(id)}/${colecao("subitens")}`))
    ]);
    await executarOps(db, opsExcluirCadastrado({
      projetoId: id, itemIds: itens.docs.map((d) => d.id), subitemIds: subs.docs.map((d) => d.id)
    }));
  } catch (e) {
    console.error("[levantamento] falha ao excluir:", e);
    alert("Erro ao excluir. Tente novamente.");
  } finally {
    botao.disabled = false;
  }
}

if (GESTAO) $("corpoEspera").addEventListener("click", (ev) => {
  const lib = ev.target.closest("[data-liberar]");
  if (lib) { liberar(lib.dataset.liberar, lib); return; }
  const exc = ev.target.closest("[data-excluir]");
  if (exc) excluir(exc.dataset.excluir, exc);
});

/* ---------------- Ligacao com a lista ---------------- */

$("novoProjetoBtn").addEventListener("click", abrirNovo);
$("cancelarNovo").addEventListener("click", fecharNovo);
$("salvarNovo").addEventListener("click", salvarNovo);
["fRazao", "fResp"].forEach((id) => $(id).addEventListener("input", atualizarAviso));
$("fResp").addEventListener("change", atualizarAviso);
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && $("overlayNovo").classList.contains("show")) fecharNovo();
});

pronto.then(async (logado) => {
  if (!logado || !entraNoLevantamento(logado.permissao)) return;
  supervisor = veTodosProjetos(logado.permissao);
  if (supervisor) {
    try {
      pessoas = await pessoasDaMigracao(db, COLECAO_ACESSOS);
    } catch (e) {
      console.error("[levantamento] pessoas da MIGRACAO:", e);
    }
    estado.responsavelEspera = selectResponsavel;
    estado.acoesEspera = acoesEspera;
    render();
  }
  $("novoProjetoBtn").style.display = "";
});
