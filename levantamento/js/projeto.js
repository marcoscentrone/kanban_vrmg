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
import { iniciarChecklist, abrirChecklist, renderChecklist, blocosParaPlanilha } from "./projeto-checklist.js";
import { iniciarConexao } from "./projeto-agente.js";
import { abasDoProjeto, nomeDoArquivo } from "./projeto-planilha.js";
import { montarXlsx } from "./xlsx.js";
import { escolherDestino, gravarNoDestino } from "./salvar-arquivo.js";
import {
  escutarProjeto, lerCardLigado, escutarItensDoProjeto, lerItensDoProjeto, lerSenha, lerSistemas, lerPadraoDoSistema, lerPadraoSubitensDoItem, lerObsDoSistema, lerObsDoItem,
  lerCatalogo, lerDepartamentoMigracao, pessoasDaMigracao, veTodosProjetos, entraNoLevantamento
} from "./dados.js";
import {
  AGORA, opsEditarProjeto, opsFinalizar, opsCancelar, opsMarcarItem, opsListaDoProjeto, opsTirarDoProjeto, opsTirarSubitemDoProjeto, opsSalvarSistema
} from "./operacoes.js";
import { executarOps } from "./executar.js";
import { confirmarCnpj } from "./resumo-dados.js";
import {
  pendenciasFinalizacao, emLotes, nomeDoEmail, formatarCnpj, dataBr, situacaoNaLista,
  listaDoSistema, linhaAtiva, marcasLiberadas, sistemaDoProjeto, nomeDeSistemaValido, temAndamento, subTemAndamento, oferecerTrazer,
  ehSistemaPadrao, padraoDoCatalogo, comoTrazer, quandoTrazer, marcadosAoIncluir, OBS_VAZIA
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
  itensAdiados: false,
  incluir: null,           // "Incluir item" em andamento: { itemId, subs: Set }
  padraoDoItem: {},        // "Incluir item": subitens do padrao do sistema, por sistema|item (ja lidos)
  obsDoItem: {},           // "Incluir item": observacao do sistema, por sistema|item (ja lidas)
  trazerPendente: null     // sistema cujos itens nao vieram todos (salvar de novo completa)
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
  $("excelBtn").style.display = "";
  $("editarBtn").style.display = pode ? "" : "none";
  $("conectarBancoBtn").style.display = pode ? "" : "none";
  $("finalizarBtn").style.display = p.situacao === SIT_LIBERADO ? "" : "none";
  $("cancelarBtn").style.display = p.situacao === SIT_LIBERADO ? "" : "none";
}

function camposDados() {
  const p = est.projeto;
  const sistema = (est.sistemas.find((s) => s.id === p.sistemaId) || {}).nome || "—";
  return [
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
    ["Pasta do projeto", p.pastaProjeto || "—"],
    ["Observações", p.observacao || "—"]
  ];
}

function renderDados() {
  $("pDados").innerHTML = camposDados().map(([rotulo, valor]) =>
    `<div><span>${escapeHtml(rotulo)}</span><b>${escapeHtml(valor)}</b></div>`).join("");
}

/* ---------------- Salvar em Excel ---------------- */

// A senha do banco nunca vai para o arquivo.
function dadosParaPlanilha() {
  const p = est.projeto;
  return [
    ["Razão social", p.razaoSocial || ""],
    ["CNPJ", formatarCnpj(p.cnpj)],
    ["Responsável", p.responsavelNome || p.responsavelEmail || "—"],
    ["Situação", textoSituacao()],
    ...camposDados().filter(([rotulo]) => rotulo !== "Senha do banco")
  ];
}

function itensParaPlanilha() {
  return emOrdem(Object.keys(est.itens), Object.keys(est.catalogo), nomeItem).map((itemId) => {
    const r = est.itens[itemId];
    const cat = est.catalogo[itemId];
    const subs = emOrdem(subsNaLista(itemId), Object.keys((cat || {}).subitens || {}), (s) => nomeSub(itemId, s));
    return {
      item: nomeItem(itemId), possui: r.possui ?? null, migrado: r.migrado, validado: r.validado,
      atualizado: r.atualizado, temAtualizado: cat ? cat.temAtualizado !== false : r.temAtualizado !== false,
      observacao: r.observacao, inativo: !linhaAtiva(itemId, null, est.catalogo),
      subitens: subs.map((subId) => ({
        subitem: nomeSub(itemId, subId), ...est.subitens[subId],
        inativo: !linhaAtiva(itemId, subId, est.catalogo)
      }))
    };
  });
}

async function salvarEmExcel() {
  const botao = $("excelBtn");
  const nome = nomeDoArquivo(est.projeto.razaoSocial);
  const destino = await escolherDestino(nome); // primeiro: o navegador so pergunta logo no clique
  if (!destino) return;
  botao.disabled = true;
  botao.textContent = "Salvando…";
  try {
    // Itens e checklist so sao lidos quando a aba abre: garante os dois antes de montar.
    const [checklist] = await Promise.all([blocosParaPlanilha(), garantirItens()]);
    const bytes = montarXlsx(abasDoProjeto({ dados: dadosParaPlanilha(), itens: itensParaPlanilha(), checklist }));
    await gravarNoDestino(destino, bytes, nome);
    botao.textContent = "Salvo ✓";
    setTimeout(() => { botao.textContent = "Salvar em Excel"; }, 2500);
  } catch (e) {
    console.error("[levantamento] excel:", e);
    botao.textContent = "Salvar em Excel";
    alert(`Não consegui salvar a planilha: ${e.message || e}`);
  } finally {
    botao.disabled = false;
  }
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
// O projeto tem a propria lista (est.itens/est.subitens), trazida do sistema
// ou incluida do catalogo. Linha que saiu do catalogo fica inativa.

const SEM_ITENS = "Escolha o sistema do cliente para trazer os itens";

function classePossui(v) {
  return v === RESP_SIM ? "sim" : v === RESP_NAO ? "nao" : v === RESP_VERIFICAR ? "ver" : "";
}

function pendente(r, cobraAtualizado) {
  if (!r || r.possui === RESP_NAO) return false;
  if (r.possui === RESP_VERIFICAR || r.possui == null) return true;
  return r.possui === RESP_SIM && (!r.migrado || !r.validado || (cobraAtualizado && !r.atualizado));
}

// Ordem do catalogo; o que saiu do catalogo vai para o fim, pelo nome.
function emOrdem(ids, ordemCatalogo, nomeDe) {
  const pos = (id) => { const i = ordemCatalogo.indexOf(id); return i < 0 ? Infinity : i; };
  return [...ids].sort((a, b) => (pos(a) - pos(b)) || nomeDe(a).localeCompare(nomeDe(b), "pt-BR"));
}
const nomeItem = (itemId) => (est.catalogo[itemId] || {}).descricao ?? (est.itens[itemId] || {}).descricao ?? itemId;
const nomeSub = (itemId, subId) =>
  ((est.catalogo[itemId] || {}).subitens || {})[subId]?.descricao ?? (est.subitens[subId] || {}).descricao ?? subId;
const subsNaLista = (itemId) => Object.keys(est.subitens).filter((s) => est.subitens[s].itemId === itemId);
const EXCLUIDO = ` <small class="lev-excluido">excluído do cadastro</small>`;

// possuiDoItem: no subitem, o Possui do item. Item que nao e SIM trava o subitem inteiro
// (menos a observacao); NAO/VERIFICAR/sem resposta travam migrado, validado e atualizado.
function celulas(r, { id, sub, itemId, temAtualizado, ativo, possuiDoItem }) {
  const pode = editavel() && ativo;
  const attrs = `data-id="${escapeHtml(id)}"${sub ? ` data-sub="1" data-item="${escapeHtml(itemId)}"` : ""}`;
  const travado = pode ? "" : " disabled";
  const possui = r.possui ?? null;
  const itemNaoSim = sub && possuiDoItem !== RESP_SIM;
  const marcas = pode && marcasLiberadas(possui, sub ? possuiDoItem : RESP_SIM)
    ? "" : ` disabled${pode ? ` title="${itemNaoSim ? "Marque SIM no Possui do item" : "Marque SIM no Possui"}"` : ""}`;
  const caixa = (campo) =>
    `<td><input type="checkbox" data-campo="${campo}" ${attrs}${r[campo] ? " checked" : ""}${marcas}></td>`;
  const sel = `<select data-campo="possui" ${attrs} class="${classePossui(possui)}"${itemNaoSim ? " disabled" : travado}>` +
    (possui == null ? `<option value="">—</option>` : "") +
    RESPOSTAS.map((o) => `<option value="${o.id}"${o.id === possui ? " selected" : ""}>${o.descricao === "NAO" ? "NÃO" : o.descricao}</option>`).join("") +
    `</select>`;
  return `<td>${sel}</td>${caixa("migrado")}${caixa("validado")}` +
    (sub ? `<td></td>` : temAtualizado ? caixa("atualizado") : `<td class="na">não se aplica</td>`) +
    `<td><input class="obs" data-campo="observacao" ${attrs} maxlength="5000" value="${escapeHtml(r.observacao || "")}"${travado}></td>`;
}

function linhaDoItem(itemId) {
  const r = est.itens[itemId];
  const cat = est.catalogo[itemId];
  const ativo = linhaAtiva(itemId, null, est.catalogo);
  const temAtualizado = cat ? cat.temAtualizado !== false : r.temAtualizado !== false;
  const subs = emOrdem(subsNaLista(itemId), Object.keys((cat || {}).subitens || {}), (s) => nomeSub(itemId, s));
  const faltam = ativo && editavel() ? Object.keys(cat.subitens || {}).filter((s) => !est.subitens[s]) : [];
  const aberto = est.abertos.has(itemId);
  const seta = subs.length || faltam.length
    ? `<button type="button" class="lev-seta" data-abrir="${escapeHtml(itemId)}" title="Subitens">${aberto ? "▾" : "▸"}</button>` : "";
  const pend = est.marcarPend && ativo && pendente(r, temAtualizado);
  const tirar = editavel()
    ? `<button type="button" class="sub-remover" data-tirar="${escapeHtml(itemId)}" title="Excluir do projeto">&times;</button>` : "";
  const classes = [pend ? "pend" : "", ativo ? "" : "lev-inativo"].filter(Boolean).join(" ");
  let html = `<tr class="${classes}"><td>${seta}${escapeHtml(nomeItem(itemId))}${ativo ? "" : EXCLUIDO}</td>` +
    celulas(r, { id: itemId, temAtualizado, ativo }) + `<td class="acoes">${tirar}</td></tr>`;
  if (!aberto || r.possui === RESP_NAO) return html;
  if (subs.length) {
    html += `<tr class="lev-subcab"><th>Subitem</th><th>Possui</th><th>Migrado</th><th>Validado</th><th></th><th>Observação</th><th></th></tr>`;
    html += subs.map((subId) => {
      const subAtivo = linhaAtiva(itemId, subId, est.catalogo);
      return `<tr class="lev-subitem${subAtivo ? "" : " lev-inativo"}"><td>${escapeHtml(nomeSub(itemId, subId))}${subAtivo ? "" : EXCLUIDO}</td>` +
        celulas(est.subitens[subId], { id: subId, sub: true, itemId, ativo: subAtivo, possuiDoItem: r.possui ?? null }) +
        `<td class="acoes">${editavel()
          ? `<button type="button" class="sub-remover" data-tirar-sub="${escapeHtml(subId)}" title="Excluir do projeto">&times;</button>` : ""}</td></tr>`;
    }).join("");
  }
  if (faltam.length) {
    html += `<tr class="lev-subitem"><td colspan="7"><select data-incluir-sub="${escapeHtml(itemId)}">
      <option value="">+ subitem</option>${faltam.map((s) =>
        `<option value="${escapeHtml(s)}">${escapeHtml(cat.subitens[s].descricao)}</option>`).join("")}
    </select></td></tr>`;
  }
  return html;
}

// Barra da aba: incluir item do catalogo e virar sistema novo.
function barraDeItens() {
  const fora = editavel() ? Object.keys(est.catalogo).filter((id) => !est.itens[id]) : [];
  const temLista = Object.keys(est.itens).length > 0;
  const incluir = fora.length ? `<select id="incluirSel"><option value="">Incluir item…</option>${fora.map((id) =>
    `<option value="${escapeHtml(id)}"${est.incluir && est.incluir.itemId === id ? " selected" : ""}>${escapeHtml(est.catalogo[id].descricao)}</option>`).join("")}</select>` : "";
  const trazer = editavel() && oferecerTrazer({ sistemaId: est.projeto.sistemaId, itens: est.itens, catalogo: est.catalogo })
    ? `<button class="btn-primary btn-sm" type="button" id="trazerBtn">Trazer os itens do sistema</button>` : "";
  const virar = temLista // quem e da MIGRACAO (regra de 23/12/2026)
    ? `<button class="btn-ghost btn-sm" type="button" id="virarSistemaBtn">Virar sistema novo</button>` : "";
  let caixa = "";
  if (est.incluir && est.catalogo[est.incluir.itemId] && !est.itens[est.incluir.itemId]) {
    const cat = est.catalogo[est.incluir.itemId];
    const temSubs = Object.keys(cat.subitens || {}).length > 0;
    caixa = `<div class="lev-incluir"><div class="lev-incluir-marcas"><b>${escapeHtml(cat.descricao)}</b>${Object.entries(cat.subitens || {}).map(([s, x]) =>
      `<label class="lev-check"><input type="checkbox" data-incluir-marca="${escapeHtml(s)}"${est.incluir.subs.has(s) ? " checked" : ""}> ${escapeHtml(x.descricao)}</label>`).join("")}
      ${temSubs ? `<button class="btn-ghost btn-sm" type="button" id="incluirMarcarTudo">Marcar tudo</button>
      <button class="btn-ghost btn-sm" type="button" id="incluirDesmarcarTudo">Desmarcar tudo</button>` : ""}</div>
      <div class="lev-incluir-botoes"><button class="btn-primary btn-sm" type="button" id="incluirBtn">Incluir item</button>
      <button class="btn-ghost btn-sm" type="button" id="incluirCancelar">Cancelar</button></div></div>`;
  } else {
    est.incluir = null;
  }
  const texto = temLista ? "Marque o que o cliente possui e o andamento de cada item." : SEM_ITENS;
  return `<div class="lev-resumo"><span>${texto}</span>${trazer}${incluir}${virar}</div>${caixa}`;
}

function renderItens() {
  const alvo = $("abaItens");
  if (alvo.contains(document.activeElement) && document.activeElement.classList.contains("obs")) {
    est.itensAdiados = true; // nao apaga o que esta sendo digitado
    return;
  }
  est.itensAdiados = false;
  const ids = emOrdem(Object.keys(est.itens), Object.keys(est.catalogo), nomeItem);
  const tabela = ids.length ? `<table class="lev-tabela"><thead><tr>
      <th>Item</th><th>Possui</th><th>Migrado</th><th>Validado</th><th>Atualizado</th><th>Observação</th><th></th>
    </tr></thead><tbody>${ids.map(linhaDoItem).join("")}</tbody></table>` : "";
  alvo.innerHTML = barraDeItens() + tabela;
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

// Grava linhas novas da lista em lotes de 6 (limite de acessos por lote nas regras).
// Ids do catalogo: se parar no meio, repetir completa sem duplicar.
async function gravarLista(lista) {
  for (const lote of emLotes(opsListaDoProjeto({ projetoId, ...lista }), 6)) await executarOps(db, lote);
}

function erroDaLista(e, acao) {
  console.error(`[levantamento] falha ao ${acao}:`, e);
  alert(e.code === "permission-denied" ? "Você não tem permissão para editar este projeto." : `Erro ao ${acao}. Tente novamente.`);
}

// Sistema escolhido (ou trocado): traz o que ainda nao esta na lista.
// modo "padrao": os marcados no sistema, com SIM; "tudo": o cadastro todo, com SIM.
// O sistema Padrao: o cadastro todo, com VERIFICAR. A linha nova leva a observacao do sistema.
async function trazerDoSistema(sistemaId, modo = "padrao") {
  await itensParaDecidir();
  const { todoCadastro, possui } = comoTrazer(sistemaId, modo);
  const [padrao, obs] = await Promise.all([
    todoCadastro ? padraoDoCatalogo(est.catalogo) : lerPadraoDoSistema(db, sistemaId),
    lerObsDoSistema(db, sistemaId)
  ]);
  await gravarLista(listaDoSistema({
    catalogo: est.catalogo, padrao, possui, obs, itensAtuais: est.itens, subitensAtuais: est.subitens
  }));
}

async function trazerManual(botao) {
  botao.disabled = true;
  try {
    await trazerDoSistema(est.projeto.sistemaId);
  } catch (e) {
    erroDaLista(e, "trazer os itens do sistema");
  } finally {
    botao.disabled = false;
  }
}

// "Incluir item" e "+ subitem": entram com o possui vazio.
// Observacao do sistema do projeto para um item e os subitens dele (guardada).
async function obsDoItem(itemId) {
  const sistemaId = est.projeto.sistemaId || "";
  const chave = sistemaId + "|" + itemId;
  if (!est.obsDoItem[chave]) {
    try {
      est.obsDoItem[chave] = await lerObsDoItem(db, sistemaId, itemId);
    } catch (e) {
      console.error("[levantamento] observacao do sistema:", e); // segue sem observacao
      return OBS_VAZIA();
    }
  }
  return est.obsDoItem[chave];
}

async function incluirDoCatalogo(padrao, botao, acao, itemId) {
  if (botao) botao.disabled = true;
  try {
    const obs = await obsDoItem(itemId);
    await gravarLista(listaDoSistema({
      catalogo: est.catalogo, padrao, obs, itensAtuais: est.itens, subitensAtuais: est.subitens
    }));
    return true;
  } catch (e) {
    erroDaLista(e, acao);
    return false;
  } finally {
    if (botao) botao.disabled = false;
  }
}

async function incluirItem(botao) {
  const { itemId, subs } = est.incluir;
  const ok = await incluirDoCatalogo({ itens: new Set([itemId]), subitens: new Map([...subs].map((s) => [s, itemId])) }, botao, "incluir o item", itemId);
  if (!ok) return;
  est.incluir = null;
  est.abertos.add(itemId);
  renderItens();
}

// "Incluir item": abre a caixa com os subitens marcados conforme o padrao do sistema.
async function abrirIncluir(itemId) {
  const cat = est.catalogo[itemId];
  if (!cat) { est.incluir = null; renderItens(); return; }
  const todos = Object.keys(cat.subitens || {});
  const sistemaId = est.projeto.sistemaId || "";
  let doPadrao = new Set();
  if (todos.length && sistemaId && !ehSistemaPadrao(sistemaId)) {
    const chave = sistemaId + "|" + itemId;
    try {
      if (!est.padraoDoItem[chave]) est.padraoDoItem[chave] = await lerPadraoSubitensDoItem(db, sistemaId, itemId);
      doPadrao = est.padraoDoItem[chave];
    } catch (e) {
      console.error(e); // sem o padrao: abre com todos marcados
      doPadrao = new Set(todos);
    }
    if (!$("incluirSel") || $("incluirSel").value !== itemId) return; // trocou de item enquanto lia
  }
  est.incluir = { itemId, subs: marcadosAoIncluir(sistemaId, todos, doPadrao) };
  renderItens();
}

async function tirarDoProjeto(itemId, botao) {
  botao.disabled = true;
  try {
    await itensParaDecidir(); // le de novo: pega os subitens e marcacoes de agora
    if (!est.itens[itemId]) { renderItens(); return; }
    const nSubs = subsNaLista(itemId).length;
    const msg = `Excluir "${nomeItem(itemId)}" do projeto${nSubs ? ` junto com ${nSubs === 1 ? "o subitem" : `os ${nSubs} subitens`}` : ""}?` +
      (temAndamento(itemId, est.itens, est.subitens) ? "\n\nAtenção: já tem marcação ou observação, que será perdida." : "");
    if (!confirm(msg)) return;
    const ops = opsTirarDoProjeto({ projetoId, itemId, subitemIds: subsNaLista(itemId) });
    for (const lote of emLotes(ops, 6)) await executarOps(db, lote);
  } catch (e) {
    erroDaLista(e, "excluir o item do projeto");
  } finally {
    botao.disabled = false;
  }
}

async function tirarSubitem(subId, botao) {
  const sub = est.subitens[subId];
  if (!sub) return;
  botao.disabled = true;
  try {
    await itensParaDecidir(); // le de novo: pega as marcacoes de agora
    const agora = est.subitens[subId];
    if (!agora) { renderItens(); return; }
    const msg = `Excluir o subitem "${nomeSub(agora.itemId, subId)}" do projeto?` +
      (subTemAndamento(agora) ? "\n\nAtenção: já tem marcação ou observação, que será perdida." : "");
    if (!confirm(msg)) return;
    await executarOps(db, opsTirarSubitemDoProjeto({ projetoId, subitemId: subId }));
  } catch (e) {
    erroDaLista(e, "excluir o subitem do projeto");
  } finally {
    botao.disabled = false;
  }
}

// "Virar sistema novo": cria um sistema com o que esta migrado na lista.
async function virarSistemaNovo(botao) {
  const digitado = prompt("Nome do sistema novo:");
  if (digitado == null) return;
  const nome = digitado.trim();
  botao.disabled = true;
  try {
    est.sistemas = await lerSistemas(db);
    const msg = nomeDeSistemaValido(nome, est.sistemas);
    if (msg) { alert(msg); return; }
    await itensParaDecidir();
    const r = sistemaDoProjeto({ itens: est.itens, subitens: est.subitens, catalogo: est.catalogo });
    if (!r.itens.length) { alert("Nenhum item migrado na lista do projeto."); return; }
    const sistemaId = novoId(`${RAIZ}/${colecao("sistemas")}`);
    const ops = opsSalvarSistema({
      sistemaId, nome, padrao: false, antes: {}, depois: { itens: new Set(r.itens), subitens: new Map(r.subitens) }
    });
    for (const lote of emLotes(ops, 6)) await executarOps(db, lote); // o primeiro leva o nome
    est.sistemas = await lerSistemas(db);
    alert(`Sistema "${nome}" criado com ${r.itens.length} itens.`);
  } catch (e) {
    console.error("[levantamento] falha ao criar o sistema:", e);
    alert(e.code === "permission-denied"
      ? "Você não tem permissão para criar sistemas."
      : "Erro ao criar o sistema (parte dos itens pode não ter sido gravada). Abra o sistema em Sistemas e confira.");
  } finally {
    botao.disabled = false;
  }
}

$("abaItens").addEventListener("change", (ev) => {
  const t = ev.target;
  if (t.id === "incluirSel") {
    abrirIncluir(t.value);
  } else if (t.dataset.incluirMarca) {
    if (t.checked) est.incluir.subs.add(t.dataset.incluirMarca); else est.incluir.subs.delete(t.dataset.incluirMarca);
  } else if (t.dataset.incluirSub) {
    const itemId = t.dataset.incluirSub;
    if (t.value) incluirDoCatalogo({ itens: new Set(), subitens: new Map([[t.value, itemId]]) }, t, "incluir o subitem", itemId);
  } else if (t.dataset && t.dataset.campo) {
    marcar(t);
  }
});
$("abaItens").addEventListener("click", (ev) => {
  const seta = ev.target.closest("[data-abrir]");
  if (seta) {
    const id = seta.dataset.abrir;
    if (est.abertos.has(id)) est.abertos.delete(id); else est.abertos.add(id);
    renderItens();
    return;
  }
  const tirarSub = ev.target.closest("[data-tirar-sub]");
  if (tirarSub) { tirarSubitem(tirarSub.dataset.tirarSub, tirarSub); return; }
  const tirar = ev.target.closest("[data-tirar]");
  if (tirar) { tirarDoProjeto(tirar.dataset.tirar, tirar); return; }
  if (ev.target.id === "incluirBtn") incluirItem(ev.target);
  else if (ev.target.id === "incluirCancelar") { est.incluir = null; renderItens(); }
  else if (ev.target.id === "incluirMarcarTudo" || ev.target.id === "incluirDesmarcarTudo") {
    const cat = est.incluir && est.catalogo[est.incluir.itemId];
    if (cat) est.incluir.subs = new Set(ev.target.id === "incluirMarcarTudo" ? Object.keys(cat.subitens || {}) : []);
    renderItens();
  }
  else if (ev.target.id === "virarSistemaBtn") virarSistemaNovo(ev.target);
  else if (ev.target.id === "trazerBtn") trazerManual(ev.target);
});
$("abaItens").addEventListener("focusout", () => {
  setTimeout(() => { if (est.itensAdiados) renderItens(); }, 0);
});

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
  ["eUsuario", "usuarioBanco"], ["eValidacao", "responsavelValidacao"], ["ePasta", "pastaProjeto"], ["eObs", "observacao"]
];

function podeTrocarResponsavel() {
  return est.supervisor && est.projeto.situacao === SIT_LIBERADO;
}

// "Padrão do sistema" / "Tudo": so com um sistema escolhido que nao seja o Padrao.
function mostrarModo() {
  const id = $("eSistema").value;
  $("eModo").style.display = id && !ehSistemaPadrao(id) ? "" : "none";
}
$("eSistema").addEventListener("change", mostrarModo);
const modoEscolhido = () => (document.querySelector('input[name="eModo"]:checked') || {}).value || "padrao";

function abrirEditar() {
  const p = est.projeto;
  $("erroEditar").textContent = "";
  $("eRazao").value = p.razaoSocial || "";
  $("eCnpj").value = formatarCnpj(p.cnpj);
  $("eInicio").value = p.dataInicio || "";
  $("ePrevista").value = p.dataPrevista || "";
  $("eSistema").innerHTML = `<option value="">—</option>` + est.sistemas.map((s) =>
    `<option value="${escapeHtml(s.id)}"${s.id === p.sistemaId ? " selected" : ""}>${escapeHtml(s.nome)}</option>`).join("");
  document.querySelector('input[name="eModo"][value="padrao"]').checked = true;
  mostrarModo();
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
  // Trazer os itens do sistema: ao escolher; ao trocar, se ele confirmar; com o
  // mesmo sistema, so com "Tudo"; e de novo quando da ultima vez parte nao veio.
  const modo = est.trazerPendente === sistemaNovo ? est.modoPendente || modoEscolhido() : modoEscolhido();
  const quando = quandoTrazer({ anterior: sistemaAnterior, novo: sistemaNovo, modo, pendente: est.trazerPendente });
  const trazer = quando === "sim"
    || (quando === "perguntar" && confirm("Trazer para o projeto os itens do sistema que ainda não estão na lista?"));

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
    if (trazer) await trazerDoSistema(sistemaNovo, modo);
    est.trazerPendente = null;
    est.modoPendente = null;
    fecharEditar();
  } catch (e) {
    console.error("[levantamento] falha ao trazer os itens do sistema:", e);
    est.trazerPendente = sistemaNovo;
    est.modoPendente = modo;
    erroEl.textContent = "Projeto salvo, mas parte dos itens do sistema não veio. Clique em Salvar de novo para completar.";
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
// abre. Finalizar e gravar a lista leem do servidor (itensParaDecidir).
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

// Para decidir (finalizar, gravar a lista): itens e subitens lidos agora do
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
  renderChecklist();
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
  if (nome === "checklist") abrirChecklist();
  document.querySelectorAll(".lev-abas button").forEach((b) => b.classList.toggle("ativo", b.dataset.aba === nome));
  $("abaAtividades").style.display = nome === "atividades" ? "" : "none";
  $("abaItens").style.display = nome === "itens" ? "" : "none";
  $("abaChecklist").style.display = nome === "checklist" ? "" : "none";
}

document.querySelectorAll(".lev-abas button").forEach((b) => b.addEventListener("click", () => abrirAba(b.dataset.aba)));
$("editarBtn").addEventListener("click", abrirEditar);
$("excelBtn").addEventListener("click", salvarEmExcel);
iniciarTransferencias(est);
iniciarChecklist({ projetoId, editavel, projeto: () => est.projeto });
iniciarConexao(projetoId);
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
