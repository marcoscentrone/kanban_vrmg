/* ==========================================================================
   projeto.js - Tela de um projeto do Levantamento
   --------------------------------------------------------------------------
   Cabecalho, dados do levantamento (editar), aba Atividades (subtarefas do
   card, so leitura) e aba Itens do sistema. Finalizar/cancelar fecham o
   projeto e o card juntos, num lote. Concluido/cancelado: so leitura.
   ========================================================================== */

import {
  db, COLECAO_CARDS, COLECAO_FINALIZADOS, COLECAO_CANCELADOS, COLECAO_DEPARTAMENTOS, COLECAO_ACESSOS
} from "../../js/firebase-config.js";
import { doc, collection, onSnapshot } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { protegerPagina, montarBarraUsuario } from "../../js/auth.js";
import { montarTopo } from "../../js/topo.js";
import { ESTADO_INFO, lerSubtarefas } from "../../js/subtarefas.js";
import { colunasDe, idColunaFinal } from "../../js/colunas.js";
import { registrarFinalizacao, registrarCancelamento } from "../../js/auditoria.js";
import { linkDoQuadro } from "../../js/filtros-url.js";
import { iniciarTransferencias, renderTransferencia, comPedidoNaEdicao, comPedidoAoFechar } from "./projeto-transf.js";
import {
  escutarProjeto, lerCardLigado, escutarItensDoProjeto, lerItensDoProjeto, lerSenha, lerSistemas, lerPadraoDoSistema,
  lerCatalogo, lerDepartamentoMigracao, pessoasDaMigracao, veTodosProjetos, entraNoLevantamento
} from "./dados.js";
import {
  AGORA, opsEditarProjeto, opsFinalizar, opsCancelar, opsItensDoPadrao, opsMarcarItem
} from "./operacoes.js";
import { executarOps } from "./executar.js";
import { confirmarCnpj } from "./resumo-dados.js";
import {
  pendenciasFinalizacao, aplicarPadraoSistema, emLotes, nomeDoEmail, formatarCnpj, dataBr, situacaoNaLista
} from "./negocio.js";
import {
  RAIZ, colecao, caminhoSenha, DEPARTAMENTO, normalizarCnpj, validarCnpj,
  SIT_CADASTRADO, SIT_LIBERADO, RESP_SIM, RESP_NAO, RESP_VERIFICAR,
  RESPOSTAS, MODELOS_BANCO, PERIODOS, REGIMES
} from "./modelo.js";
import { $, escapeHtml, criarStatus } from "../../js/util.js";

const col = { cards: COLECAO_CARDS, finalizados: COLECAO_FINALIZADOS, cancelados: COLECAO_CANCELADOS };
const projetoId = new URLSearchParams(location.search).get("id") || "";
// Aberto pela gestao (Configurações): o "← Projetos" volta para la.
if (new URLSearchParams(location.search).get("de") === "gestao") $("voltarProjetos").href = "gestao.html";

const est = {
  logado: null,
  supervisor: false,
  projeto: null,
  card: null,              // { ...dados, id, ondeEsta } ou null
  dep: { nome: "MIGRACAO" },
  catalogo: {},
  itens: {},
  subitens: {},
  sistemas: [],
  senha: "",
  pessoas: [],
  abertos: new Set(),      // itens com os subitens a mostra
  marcarPend: false,       // depois de tentar finalizar, destaca as linhas pendentes
  itensAdiados: false
};

let pararCard = null;

/* ---------------- Utilitarios ---------------- */

const setStatus = criarStatus($("statusLine"), { esconderVazio: true });

const novoId = (caminhoColecao) => doc(collection(db, caminhoColecao)).id;
const usuarioAtual = () => ({ email: est.logado.email, nome: nomeDoEmail(est.logado.email) });
const descricaoDe = (lista, id) => (lista.find((x) => x.id === id) || {}).descricao || "—";
const editavel = () => !!est.projeto && (est.projeto.situacao === SIT_CADASTRADO || est.projeto.situacao === SIT_LIBERADO);
// Quadro ja filtrado no departamento e no responsavel do projeto, com o card destacado.
const linkCard = () => linkDoQuadro({
  departamento: DEPARTAMENTO, responsavelEmail: est.projeto.responsavelEmail, cardId: est.card ? est.card.id : ""
});
const cardNoQuadro = () => (est.card && est.card.ondeEsta === "quadro" ? est.card : null);

function opcoes(lista, atual, vazio = "—") {
  return `<option value="">${vazio}</option>` + lista.map((o) =>
    `<option value="${o.id}"${o.id === atual ? " selected" : ""}>${escapeHtml(o.descricao)}</option>`).join("");
}

/* ---------------- Cabecalho e dados ---------------- */

function textoSituacao() {
  return situacaoNaLista(est.projeto, cardNoQuadro(), est.dep);
}

function classeSituacao(texto) {
  if (texto === "Cadastrado") return "lev-sit cad";
  if (texto === "Finalizado") return "lev-sit fim";
  if (texto === "Cancelado") return "lev-sit can";
  return "lev-sit";
}

function renderCabecalho() {
  const p = est.projeto;
  const sit = textoSituacao();
  document.title = `Levantamento — ${p.razaoSocial || "Projeto"}`;
  $("pRazao").textContent = p.razaoSocial || "";
  $("pSub").innerHTML = [
    `CNPJ ${escapeHtml(formatarCnpj(p.cnpj))}`,
    `Responsável: ${escapeHtml(p.responsavelNome || p.responsavelEmail || "—")}`,
    `<span class="${classeSituacao(sit)}">${escapeHtml(sit)}</span>`,
    cardNoQuadro() ? `<a href="${escapeHtml(linkCard())}">Ver card no Kanban →</a>` : ""
  ].filter(Boolean).join(" · ");

  const pode = editavel();
  $("editarBtn").style.display = pode ? "" : "none";
  $("finalizarBtn").style.display = p.situacao === SIT_LIBERADO ? "" : "none";
  $("cancelarBtn").style.display = p.situacao === SIT_LIBERADO ? "" : "none";
}

function renderDados() {
  const p = est.projeto;
  const sistema = (est.sistemas.find((s) => s.id === p.sistemaId) || {}).nome || "—";
  const campos = [
    ["Data de início", dataBr(p.dataInicio)],
    ["Data prevista", dataBr(p.dataPrevista)],
    ["Sistema atual", sistema],
    ["Quantidade de lojas", p.quantidadeLoja == null ? "—" : String(p.quantidadeLoja)],
    ["Regime tributário", descricaoDe(REGIMES, p.regimeTributario)],
    ["Modelo do banco", descricaoDe(MODELOS_BANCO, p.modeloBancoDados)],
    ["Banco unificado", descricaoDe(RESPOSTAS, p.bancoUnificado)],
    ["Tem backup", descricaoDe(RESPOSTAS, p.temBackup)],
    ["Gera planilhas", descricaoDe(RESPOSTAS, p.temPlanilha)],
    ["Softhouse sabe da troca", descricaoDe(RESPOSTAS, p.cienciaSofthouse)],
    ["Tem profissional de T.I.", descricaoDe(RESPOSTAS, p.temProfissionalTi)],
    ["Disponibilidade", descricaoDe(PERIODOS, p.periodoDisponibilidade)],
    ["Usuário do banco", p.usuarioBanco || "—"],
    ["Senha do banco", est.senha || "—"],
    ["Quem vai validar", p.responsavelValidacao || "—"],
    ["Observações", p.observacao || "—"]
  ];
  $("pDados").innerHTML = campos.map(([rotulo, valor]) =>
    `<div><span>${escapeHtml(rotulo)}</span><b>${escapeHtml(valor)}</b></div>`).join("");
}

/* ---------------- Aba Atividades ---------------- */

function renderAtividades() {
  const alvo = $("abaAtividades");
  if (est.projeto.situacao === SIT_CADASTRADO) {
    alvo.innerHTML = `<p class="lev-vazio">Projeto aguardando liberação: o card ainda não existe.</p>`;
    return;
  }
  if (!est.card) {
    alvo.innerHTML = `<p class="lev-vazio">Card não encontrado no Kanban.</p>`;
    return;
  }
  const subs = lerSubtarefas(est.card);
  const feitas = subs.filter((s) => s.estado === "feito").length;
  const onde = est.card.ondeEsta === "quadro" ? `<a href="${escapeHtml(linkCard())}">Abrir o card no Kanban →</a>`
    : `<span>Card ${est.card.ondeEsta === "finalizado" ? "finalizado" : "cancelado"} (no arquivo)</span>`;
  alvo.innerHTML = `<div class="lev-resumo"><span>Feitas: <b>${feitas}</b> de ${subs.length}</span>${onde}</div>` +
    (subs.length ? subs.map((s) => {
      const info = ESTADO_INFO[s.estado];
      return `<div class="lev-ativ ${s.estado}">
        <b>${escapeHtml(s.nome)}</b>
        <span class="lev-tag ${s.estado}">${info.icone} ${escapeHtml(info.rotulo)}</span>
        ${s.comentario ? `<div class="coment">${escapeHtml(s.comentario)}</div>` : ""}
      </div>`;
    }).join("") : `<p class="lev-vazio">O card não tem subtarefas.</p>`);
}

/* ---------------- Aba Itens ---------------- */

function classePossui(v) {
  return v === RESP_SIM ? "sim" : v === RESP_NAO ? "nao" : v === RESP_VERIFICAR ? "ver" : "";
}

function pendente(r, cobraAtualizado) {
  if (!r) return false;
  if (r.possui === RESP_VERIFICAR) return true;
  return r.possui === RESP_SIM && (!r.migrado || !r.validado || (cobraAtualizado && !r.atualizado));
}

function celulas(r, { id, sub, itemId, temAtualizado }) {
  const pode = editavel();
  const attrs = `data-id="${escapeHtml(id)}"${sub ? ` data-sub="1" data-item="${escapeHtml(itemId)}"` : ""}`;
  const travado = !pode || !r ? " disabled" : "";
  const caixa = (campo) =>
    `<td><input type="checkbox" data-campo="${campo}" ${attrs}${r && r[campo] ? " checked" : ""}${travado}></td>`;
  const possui = r ? r.possui : null;
  const sel = `<select data-campo="possui" ${attrs} class="${classePossui(possui)}"${pode ? "" : " disabled"}>` +
    (r ? "" : `<option value="">—</option>`) +
    RESPOSTAS.map((o) => `<option value="${o.id}"${o.id === possui ? " selected" : ""}>${o.descricao === "NAO" ? "NÃO" : o.descricao}</option>`).join("") +
    `</select>`;
  return `<td>${sel}</td>${caixa("migrado")}${caixa("validado")}` +
    (sub ? `<td></td>` : temAtualizado ? caixa("atualizado") : `<td class="na">não se aplica</td>`) +
    `<td><input class="obs" data-campo="observacao" ${attrs} maxlength="5000" value="${escapeHtml(r ? r.observacao || "" : "")}"${travado}></td>`;
}

function renderItens() {
  const alvo = $("abaItens");
  if (alvo.contains(document.activeElement) && document.activeElement.classList.contains("obs")) {
    est.itensAdiados = true; // nao apaga o que esta sendo digitado
    return;
  }
  est.itensAdiados = false;
  const entradas = Object.entries(est.catalogo);
  if (!entradas.length) {
    alvo.innerHTML = `<p class="lev-vazio">Nenhum item cadastrado em "Itens e Subitens".</p>`;
    return;
  }
  const subsPorItem = {};
  const botaoPadrao = editavel() && est.projeto.sistemaId
    ? `<button class="btn-ghost btn-sm" type="button" id="aplicarPadraoBtn">Aplicar padrão do sistema</button>` : "";
  const linhas = entradas.map(([itemId, cat]) => {
    const r = est.itens[itemId];
    const subs = Object.entries(cat.subitens || {});
    subsPorItem[itemId] = subs;
    const aberto = est.abertos.has(itemId);
    const seta = subs.length
      ? `<button type="button" class="lev-seta" data-abrir="${escapeHtml(itemId)}" title="Subitens">${aberto ? "▾" : "▸"}</button>` : "";
    const pend = est.marcarPend && pendente(r, cat.temAtualizado !== false);
    let html = `<tr class="${pend ? "pend" : ""}"><td>${seta}${escapeHtml(cat.descricao)}</td>` +
      celulas(r, { id: itemId, temAtualizado: cat.temAtualizado !== false }) + `</tr>`;
    if (aberto && (!r || r.possui !== RESP_NAO) && subs.length) {
      html += `<tr class="lev-subcab"><th>Subitem</th><th>Possui</th><th>Migrado</th><th>Validado</th><th></th><th>Observação</th></tr>`;
      html += subs.map(([subId, s]) => {
        const rs = est.subitens[subId];
        const pendSub = est.marcarPend && r && r.possui === RESP_SIM && pendente(rs, false);
        return `<tr class="lev-subitem${pendSub ? " pend" : ""}"><td>${escapeHtml(s.descricao)}</td>` +
          celulas(rs, { id: subId, sub: true, itemId }) + `</tr>`;
      }).join("");
    }
    return html;
  }).join("");
  alvo.innerHTML = `<div class="lev-resumo"><span>Marque o que o cliente possui e o andamento de cada item.</span>${botaoPadrao}</div>
    <table class="lev-tabela"><thead><tr>
      <th>Item</th><th>Possui</th><th>Migrado</th><th>Validado</th><th>Atualizado</th><th>Observação</th>
    </tr></thead><tbody>${linhas}</tbody></table>`;
}

async function marcar(el) {
  const sub = el.dataset.sub === "1";
  const id = el.dataset.id;
  const campo = el.dataset.campo;
  let valor;
  if (campo === "possui") valor = Number(el.value);
  else if (el.type === "checkbox") valor = el.checked;
  else valor = el.value.trim();
  if (campo === "possui" && !valor) return;
  const atual = (sub ? est.subitens : est.itens)[id];
  if (atual && atual[campo] === valor) return;
  el.disabled = true;
  try {
    await executarOps(db, opsMarcarItem({ projetoId, subitem: sub, id, itemId: el.dataset.item, atual, campo, valor }));
  } catch (e) {
    console.error("[levantamento] falha ao marcar item:", e);
    alert(e.code === "permission-denied" ? "Você não tem permissão para editar este projeto." : "Erro ao salvar o item. Tente novamente.");
    renderItens();
  } finally {
    el.disabled = false;
  }
}

$("abaItens").addEventListener("change", (ev) => {
  if (ev.target.dataset && ev.target.dataset.campo) marcar(ev.target);
});
$("abaItens").addEventListener("click", (ev) => {
  const seta = ev.target.closest("[data-abrir]");
  if (seta) {
    const id = seta.dataset.abrir;
    if (est.abertos.has(id)) est.abertos.delete(id); else est.abertos.add(id);
    renderItens();
    return;
  }
  if (ev.target.id === "aplicarPadraoBtn") aplicarPadraoManual(ev.target);
});
$("abaItens").addEventListener("focusout", () => {
  setTimeout(() => { if (est.itensAdiados) renderItens(); }, 0);
});

/* ---------------- Padrao do sistema ---------------- */

// Grava os itens/subitens do padrao novo que ainda nao foram preenchidos.
// Lotes de 6 (limite de acessos por lote nas regras).
async function aplicarPadrao(sistemaAnterior, sistemaNovo) {
  await itensParaDecidir(); // nao sobrescreve o que ja foi preenchido
  const vazio = { itens: {}, subitens: {} };
  const [anterior, novo] = await Promise.all([
    sistemaAnterior ? lerPadraoDoSistema(db, sistemaAnterior) : vazio,
    lerPadraoDoSistema(db, sistemaNovo)
  ]);
  const itens = aplicarPadraoSistema({ itensAtuais: est.itens, padraoAnterior: anterior.itens, padraoNovo: novo.itens });
  const subsBrutos = aplicarPadraoSistema({ itensAtuais: est.subitens, padraoAnterior: anterior.subitens, padraoNovo: novo.subitens });
  const subitens = {};
  for (const [id, r] of Object.entries(subsBrutos)) {
    const itemId = novo.subitens[id] && novo.subitens[id].itemId;
    if (itemId) subitens[id] = { ...r, itemId };
  }
  for (const lote of emLotes(opsItensDoPadrao({ projetoId, itens, subitens }), 6)) {
    await executarOps(db, lote);
  }
}

async function aplicarPadraoManual(botao) {
  if (!confirm("Aplicar o padrão do sistema aos itens ainda não preenchidos?")) return;
  botao.disabled = true;
  try {
    await aplicarPadrao(est.projeto.sistemaId, est.projeto.sistemaId);
  } catch (e) {
    console.error("[levantamento] falha ao aplicar o padrão:", e);
    alert("Erro ao aplicar o padrão do sistema. Tente novamente.");
  } finally {
    botao.disabled = false;
  }
}

/* ---------------- Editar ---------------- */

const RESPOSTA_CAMPOS = [
  ["eUnificado", "bancoUnificado"], ["eBackup", "temBackup"], ["ePlanilha", "temPlanilha"],
  ["eSofthouse", "cienciaSofthouse"], ["eTi", "temProfissionalTi"]
];
const CODIGO_CAMPOS = [
  ["eRegime", "regimeTributario", REGIMES], ["eModelo", "modeloBancoDados", MODELOS_BANCO],
  ["ePeriodo", "periodoDisponibilidade", PERIODOS]
];
const TEXTO_CAMPOS = [
  ["eUsuario", "usuarioBanco"], ["eValidacao", "responsavelValidacao"], ["eObs", "observacao"]
];

function podeTrocarResponsavel() {
  return est.supervisor && est.projeto.situacao === SIT_LIBERADO;
}

function abrirEditar() {
  const p = est.projeto;
  $("erroEditar").textContent = "";
  $("eRazao").value = p.razaoSocial || "";
  $("eCnpj").value = formatarCnpj(p.cnpj);
  $("eInicio").value = p.dataInicio || "";
  $("ePrevista").value = p.dataPrevista || "";
  $("eSistema").innerHTML = `<option value="">—</option>` + est.sistemas.map((s) =>
    `<option value="${escapeHtml(s.id)}"${s.id === p.sistemaId ? " selected" : ""}>${escapeHtml(s.nome)}</option>`).join("");
  $("eLojas").value = p.quantidadeLoja == null ? "" : p.quantidadeLoja;
  for (const [id, campo, lista] of CODIGO_CAMPOS) $(id).innerHTML = opcoes(lista, p[campo]);
  for (const [id, campo] of RESPOSTA_CAMPOS) $(id).innerHTML = opcoes(RESPOSTAS, p[campo]);
  for (const [id, campo] of TEXTO_CAMPOS) $(id).value = p[campo] || "";
  $("eSenha").value = est.senha;

  const campoResp = $("eResp").closest(".field");
  if (podeTrocarResponsavel()) {
    const lista = est.pessoas.some((x) => x.email === p.responsavelEmail) || !p.responsavelEmail
      ? est.pessoas : [{ email: p.responsavelEmail, nome: p.responsavelNome || p.responsavelEmail }, ...est.pessoas];
    $("eResp").innerHTML = lista.map((x) =>
      `<option value="${escapeHtml(x.email)}"${x.email === p.responsavelEmail ? " selected" : ""}>${escapeHtml(x.nome)}</option>`).join("");
    campoResp.style.visibility = "";
  } else {
    $("eResp").innerHTML = "";
    campoResp.style.visibility = "hidden";
  }
  $("overlayEditar").classList.add("show");
  $("eRazao").focus();
}

function fecharEditar() {
  $("overlayEditar").classList.remove("show");
}

// Monta o "depois" do projeto a partir do modal. Campo vazio que ja estava
// vazio fica de fora (nao grava null a toa). Resposta SIM/NAO/VERIFICAR, uma
// vez escolhida, nao volta a vazio (as regras so aceitam 1, 2 ou 3).
function lerModal() {
  const p = est.projeto;
  const erro = (msg, id) => { throw Object.assign(new Error(msg), { campo: id }); };

  const razaoSocial = $("eRazao").value.trim();
  const cnpj = normalizarCnpj($("eCnpj").value);
  const dataInicio = $("eInicio").value;
  const dataPrevista = $("ePrevista").value;
  if (!razaoSocial) erro("Informe a razão social.", "eRazao");
  if (!validarCnpj(cnpj)) erro("CNPJ inválido.", "eCnpj");
  if (dataInicio && dataPrevista && dataPrevista < dataInicio) erro("A data prevista não pode ser antes do início.", "ePrevista");

  const depois = { razaoSocial, cnpj, dataInicio, dataPrevista };

  const sistemaId = $("eSistema").value;
  if (sistemaId || p.sistemaId) depois.sistemaId = sistemaId;

  const lojasTxt = String($("eLojas").value).trim();
  if (lojasTxt) {
    const n = Number(lojasTxt);
    if (!Number.isInteger(n) || n < 0 || n > 100000) erro("Quantidade de lojas inválida.", "eLojas");
    depois.quantidadeLoja = n;
  } else if (p.quantidadeLoja != null) {
    depois.quantidadeLoja = null;
  }

  for (const [id, campo] of CODIGO_CAMPOS) {
    const v = $(id).value ? Number($(id).value) : null;
    if (v != null || p[campo] != null) depois[campo] = v;
  }
  for (const [id, campo] of RESPOSTA_CAMPOS) {
    if ($(id).value) depois[campo] = Number($(id).value);
  }
  for (const [id, campo] of TEXTO_CAMPOS) {
    const v = $(id).value.trim();
    if (v || p[campo]) depois[campo] = v;
  }

  if (podeTrocarResponsavel()) {
    const email = $("eResp").value;
    if (email && email !== p.responsavelEmail) {
      const pessoa = est.pessoas.find((x) => x.email === email);
      depois.responsavelEmail = email;
      depois.responsavelNome = pessoa ? pessoa.nome : nomeDoEmail(email);
    }
  }
  return depois;
}

async function salvarEditar() {
  const erroEl = $("erroEditar");
  erroEl.textContent = "";
  let depois;
  try {
    depois = lerModal();
  } catch (e) {
    erroEl.textContent = e.message;
    if (e.campo) $(e.campo).focus();
    return;
  }
  if (depois.cnpj !== normalizarCnpj(est.projeto.cnpj)) {
    const botao = $("salvarEditar");
    botao.disabled = true;
    try {
      if (!(await confirmarCnpj(db, depois.cnpj, projetoId))) return;
    } finally {
      botao.disabled = false;
    }
  }
  const antes = est.projeto;
  const sistemaAnterior = antes.sistemaId || "";
  const sistemaNovo = "sistemaId" in depois ? depois.sistemaId : sistemaAnterior;
  const trocouSistema = !!sistemaNovo && sistemaNovo !== sistemaAnterior;
  if (trocouSistema && sistemaAnterior
      && !confirm("Trocar o sistema aplica o padrão do novo sistema aos itens ainda não preenchidos.\n\nContinuar?")) {
    return;
  }

  const pedidoJunto = comPedidoNaEdicao(opsEditarProjeto({ projetoId, antes, depois, col }), depois);
  if (pedidoJunto.erro) { erroEl.textContent = pedidoJunto.erro; return; }
  const ops = pedidoJunto.ops;
  const senha = $("eSenha").value;
  if (senha !== est.senha) ops.push({ tipo: "set", caminho: caminhoSenha(projetoId), dados: { valor: senha, atualizadoEm: AGORA } });

  const btn = $("salvarEditar");
  btn.disabled = true;
  try {
    await executarOps(db, ops);
    pedidoJunto.aposGravar();
    est.senha = senha;
  } catch (e) {
    console.error("[levantamento] falha ao salvar o projeto:", e);
    erroEl.textContent = e.code === "permission-denied"
      ? "Você não tem permissão para esta alteração."
      : "Erro ao salvar. Verifique a conexão e tente novamente.";
    btn.disabled = false;
    return;
  }
  try {
    if (trocouSistema) await aplicarPadrao(sistemaAnterior, sistemaNovo);
    fecharEditar();
  } catch (e) {
    console.error("[levantamento] falha ao aplicar o padrão:", e);
    erroEl.textContent = "Projeto salvo, mas o padrão do sistema não foi aplicado a todos os itens. "
      + "Use \"Aplicar padrão do sistema\" na aba Itens.";
  } finally {
    btn.disabled = false;
    renderDados();
  }
}

/* ---------------- Finalizar e cancelar ---------------- */

function mostrarBloqueio(lista) {
  const el = $("pendencias");
  if (!lista || !lista.length) { el.style.display = "none"; el.innerHTML = ""; return; }
  el.innerHTML = `<b>Não dá para finalizar ainda:</b><ul>${lista.map((t) => `<li>${escapeHtml(t)}</li>`).join("")}</ul>`;
  el.style.display = "";
}

// Card como esta agora (antes de fechar, le de novo para nao usar dado velho).
async function cardAtual() {
  est.card = await lerCardLigado(db, est.projeto.kanbanCardId, col, est.projeto.situacao);
  return cardNoQuadro();
}

// Itens e subitens do projeto: so passam a ser escutados quando a aba Itens
// abre. Finalizar e aplicar o padrao leem do servidor (itensParaDecidir).
let itensProntos = null;
function garantirItens() {
  if (!itensProntos) {
    itensProntos = new Promise((pronto) => {
      escutarItensDoProjeto(db, projetoId, ({ itens, subitens }) => {
        est.itens = itens;
        est.subitens = subitens;
        if (est.projeto) renderItens();
        pronto();
      }, (e) => { console.error("[levantamento] itens:", e); pronto(); });
    });
  }
  return itensProntos;
}

// Para decidir (finalizar, aplicar o padrao): itens e subitens lidos agora do
// servidor, nunca de uma escuta pela metade ou do cache. Sem conexao, falha.
async function itensParaDecidir() {
  const { itens, subitens } = await lerItensDoProjeto(db, projetoId, { doServidor: true });
  est.itens = itens;
  est.subitens = subitens;
}

async function fechar(tipo, botao) {
  const finalizar = tipo === "finalizar";
  botao.disabled = true;
  try {
    const card = await cardAtual();
    if (!card) {
      mostrarBloqueio(["O card ligado não está no quadro do Kanban."]);
      return;
    }
    if (finalizar) {
      await itensParaDecidir();
      const pend = pendenciasFinalizacao({
        subtarefas: lerSubtarefas(card), itens: est.itens, subitens: est.subitens, catalogo: est.catalogo,
        colunaCard: card.coluna, colunaFinal: idColunaFinal(colunasDe(est.dep))
      });
      if (pend.length) {
        est.marcarPend = true;
        mostrarBloqueio(pend);
        renderItens();
        renderAtividades();
        return;
      }
    }
    mostrarBloqueio(null);
    const nome = est.projeto.razaoSocial;
    const pergunta = finalizar
      ? `Finalizar o projeto "${nome}"?\n\nO card sai do quadro e vai para os finalizados.`
      : `Cancelar o projeto "${nome}"?\n\nO card sai do quadro e vai para os cancelados.`;
    if (!confirm(pergunta + (card.transferenciaId ? "\n\nO pedido de transferência aberto será cancelado." : ""))) return;
    const args = {
      projetoId, projeto: est.projeto, card, auditId: novoId(`${RAIZ}/${colecao("auditoria")}`),
      usuario: usuarioAtual(), col
    };
    const comPedido = comPedidoAoFechar(finalizar ? opsFinalizar(args) : opsCancelar(args), card);
    await executarOps(db, comPedido.ops);
    comPedido.aposGravar();
    if (finalizar) registrarFinalizacao(card, usuarioAtual()); else registrarCancelamento(card, usuarioAtual());
    est.marcarPend = false;
    await cardAtual();
    renderTudo();
  } catch (e) {
    console.error(`[levantamento] falha ao ${tipo}:`, e);
    alert(e.code === "permission-denied"
      ? `Você não tem permissão para ${tipo} este projeto.`
      : `Erro ao ${tipo}. Verifique a conexão e tente novamente.`);
  } finally {
    botao.disabled = false;
  }
}

/* ---------------- Carga ---------------- */

function renderTudo() {
  if (!est.projeto) return;
  renderCabecalho();
  renderDados();
  renderAtividades();
  renderItens();
  renderTransferencia();
}

// Card do quadro em tempo real; de projeto encerrado (no arquivo), uma leitura.
function escutarCard(cardId) {
  if (pararCard) { pararCard(); pararCard = null; }
  if (!cardId) { est.card = null; renderTudo(); return; }
  const doArquivo = async () => {
    est.card = await lerCardLigado(db, cardId, col, est.projeto.situacao).catch(() => null);
    renderTudo();
  };
  if (est.projeto.situacao !== SIT_LIBERADO) { doArquivo(); return; }
  pararCard = onSnapshot(doc(db, COLECAO_CARDS, cardId), (snap) => {
    if (!snap.exists()) { doArquivo(); return; }
    est.card = { id: snap.id, ...snap.data(), ondeEsta: "quadro" };
    renderTudo();
  }, (e) => {
    if (e.code !== "permission-denied") console.error("[levantamento] card:", e);
    doArquivo();
  });
}

function abrirAba(nome) {
  if (nome === "itens") garantirItens();
  document.querySelectorAll(".lev-abas button").forEach((b) => b.classList.toggle("ativo", b.dataset.aba === nome));
  $("abaAtividades").style.display = nome === "atividades" ? "" : "none";
  $("abaItens").style.display = nome === "itens" ? "" : "none";
}

document.querySelectorAll(".lev-abas button").forEach((b) => b.addEventListener("click", () => abrirAba(b.dataset.aba)));
$("editarBtn").addEventListener("click", abrirEditar);
iniciarTransferencias(est);
$("fecharEditar").addEventListener("click", fecharEditar);
$("salvarEditar").addEventListener("click", salvarEditar);
$("finalizarBtn").addEventListener("click", (ev) => fechar("finalizar", ev.currentTarget));
$("cancelarBtn").addEventListener("click", (ev) => fechar("cancelar", ev.currentTarget));
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && $("overlayEditar").classList.contains("show")) fecharEditar();
});

protegerPagina().then(async (logado) => {
  est.logado = logado;
  montarBarraUsuario($("barraUsuario"), logado);
  montarTopo(logado.permissao, { raiz: "../" });
  if (!entraNoLevantamento(logado.permissao)) {
    setStatus("Você não tem acesso ao Levantamento. Ele é do departamento MIGRACAO.", true);
    return;
  }
  if (!projetoId) { setStatus("Projeto não informado.", true); return; }
  est.supervisor = veTodosProjetos(logado.permissao);

  const leituras = [
    lerDepartamentoMigracao(db, COLECAO_DEPARTAMENTOS).then((d) => { est.dep = d; }),
    lerCatalogo(db).then((c) => { est.catalogo = c; }),
    lerSistemas(db).then((s) => { est.sistemas = s; }),
    lerSenha(db, projetoId).then((s) => { est.senha = s; }),
    est.supervisor ? pessoasDaMigracao(db, COLECAO_ACESSOS).then((p) => { est.pessoas = p; }) : null
  ].filter(Boolean).map((pr) => pr.catch((e) => console.error("[levantamento] leitura:", e)));
  await Promise.all(leituras);

  let cardEscutado; // undefined: ainda nao escutou nada
  escutarProjeto(db, projetoId, (p) => {
    if (!p) { setStatus("Projeto não encontrado.", true); $("cartao").style.display = "none"; return; }
    est.projeto = p;
    setStatus("");
    $("cartao").style.display = "";
    // O card e escutado de novo quando muda, ou quando o projeto e encerrado ou reaberto.
    const cid = `${p.kanbanCardId || ""}|${p.situacao === SIT_LIBERADO}`;
    if (cid !== cardEscutado) {
      cardEscutado = cid;
      escutarCard(p.kanbanCardId || null);
    } else {
      renderTudo();
    }
  }, (e) => {
    console.error("[levantamento] projeto:", e);
    setStatus(e.code === "permission-denied"
      ? "Você não tem acesso a este projeto (só o responsável, a supervisão de MIGRACAO e o admin)."
      : `Não foi possível ler o projeto (${e.code || e.message}).`, true);
  });
});
