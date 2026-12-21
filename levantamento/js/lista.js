/* ==========================================================================
   lista.js - Projetos do Levantamento (duas telas)
   --------------------------------------------------------------------------
   index.html (inicio): so os projetos em que a pessoa logada e o responsavel,
     inclusive para supervisor e admin.
   gestao.html (Configurações): supervisor de MIGRACAO e admin veem "aguardando
     liberacao" + todos os liberados; os demais, so os deles.
   A situacao de um projeto liberado e o nome da coluna do card no quadro.
   ========================================================================== */

import { conferirResumos } from "./resumo-dados.js";
import { conferirHoje, opcoesSituacao } from "./negocio.js";
import {
  db, COLECAO_CARDS, COLECAO_DEPARTAMENTOS
} from "../../js/firebase-config.js";
import { protegerPagina, montarBarraUsuario } from "../../js/auth.js";
import { montarTopo } from "../../js/topo.js";
import {
  escutarProjetos, lerProjetos, escutarCardsMigracao, lerDepartamentoMigracao,
  veTodosProjetos, entraNoLevantamento
} from "./dados.js";
import { situacaoNaLista, formatarCnpj, dataBr, mostrarNosLiberados } from "./negocio.js";
import { SIT_CADASTRADO, SIT_LIBERADO, SIT_CONCLUIDO, SIT_CANCELADO } from "./modelo.js";

const $ = (id) => document.getElementById(id);

// Tela de gestao (Configurações) ou a do inicio.
export const GESTAO = !!$("blocoEspera");
// Ve e mexe em todos os projetos NESTA tela.
const veTodosAqui = (permissao) => GESTAO && veTodosProjetos(permissao);

export const estado = {
  logado: null,
  projetos: [],      // abertos (tempo real) + encerrados (lidos ao filtrar por eles)
  abertos: [],
  encerrados: null,  // null: ainda nao lidos
  cards: {},
  departamento: { nome: "MIGRACAO" }
};

function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

export function setStatus(msg, isErro = false) {
  $("statusLine").textContent = msg;
  $("statusLine").classList.toggle("error", !!isErro);
  $("statusLine").style.display = msg ? "" : "none";
}

function classeSituacao(texto) {
  if (texto === "Cadastrado") return "lev-sit cad";
  if (texto === "Finalizado") return "lev-sit fim";
  if (texto === "Cancelado") return "lev-sit can";
  return "lev-sit";
}

function situacaoDe(p) {
  return situacaoNaLista(p, p.kanbanCardId ? estado.cards[p.kanbanCardId] : null, estado.departamento);
}

function porRazao(a, b) {
  return (a.razaoSocial || "").localeCompare(b.razaoSocial || "", "pt-BR");
}

// Linha da tabela. "extra" = conteudo da ultima coluna (botoes).
function linha(p, responsavelHtml, extra) {
  const sit = situacaoDe(p);
  return `<tr data-id="${escapeHtml(p.id)}">
    <td>${escapeHtml(p.razaoSocial)}</td>
    <td>${escapeHtml(formatarCnpj(p.cnpj))}</td>
    <td>${responsavelHtml}</td>
    <td>${dataBr(p.dataInicio)}</td>
    <td>${dataBr(p.dataPrevista)}</td>
    <td><span class="${classeSituacao(sit)}">${escapeHtml(sit)}</span></td>
    <td class="acoes">${extra}</td>
  </tr>`;
}

// Bloco amarelo (so supervisor/admin). A Task de liberacao preenche os botoes
// via estado.acoesEspera(p) quando existir.
function renderEspera() {
  const lista = estado.projetos.filter((p) => p.situacao === SIT_CADASTRADO).sort(porRazao);
  $("nEspera").textContent = lista.length;
  $("corpoEspera").innerHTML = lista.length
    ? lista.map((p) => linha(p,
        estado.responsavelEspera ? estado.responsavelEspera(p) : "—",
        estado.acoesEspera ? estado.acoesEspera(p) : "")).join("")
    : `<tr><td colspan="7" class="lev-vazio">Nenhum projeto aguardando liberação.</td></tr>`;
}

function renderLiberados() {
  const todos = estado.projetos.filter((p) => p.situacao !== SIT_CADASTRADO);
  preencherFiltros(todos);

  const busca = $("filtroBusca").value.trim().toLowerCase();
  const buscaDigitos = busca.replace(/\D/g, "");
  const resp = GESTAO ? $("filtroResp").value : "";
  const sit = $("filtroSituacao").value;

  const lista = todos.filter((p) => {
    if (resp && p.responsavelEmail !== resp) return false;
    if (!mostrarNosLiberados(situacaoDe(p), sit)) return false;
    if (busca) {
      const nome = (p.razaoSocial || "").toLowerCase();
      const achou = nome.includes(busca) || (buscaDigitos && (p.cnpj || "").includes(buscaDigitos));
      if (!achou) return false;
    }
    return true;
  }).sort(porRazao);

  $("nLiberados").textContent = lista.length;
  $("corpoLiberados").innerHTML = lista.length
    ? lista.map((p) => linha(p, escapeHtml(p.responsavelNome || p.responsavelEmail),
        `<a class="btn-ghost btn-sm" href="projeto.html?id=${encodeURIComponent(p.id)}${GESTAO ? "&de=gestao" : ""}">Abrir</a>`)).join("")
    : `<tr><td colspan="7" class="lev-vazio">Nenhum projeto.</td></tr>`;
}

// Opcoes dos filtros, mantendo a escolha atual. As de situacao sao fixas: os
// encerrados so sao lidos do servidor quando escolhidos.
function preencherFiltros(todos) {
  if (GESTAO) preencherResponsaveis(todos);

  const selSit = $("filtroSituacao");
  const atualSit = selSit.value;
  const situacoes = opcoesSituacao(estado.departamento);
  selSit.innerHTML = `<option value="">Todas em andamento</option>` +
    situacoes.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join("");
  selSit.value = situacoes.includes(atualSit) ? atualSit : "";
}

function juntarProjetos() {
  estado.projetos = [...estado.abertos, ...(estado.encerrados || [])];
  render();
}

// Finalizados e cancelados: uma leitura, na primeira vez que o filtro pede.
async function carregarEncerrados() {
  if (estado.encerrados || !["Finalizado", "Cancelado"].includes($("filtroSituacao").value)) return;
  estado.encerrados = [];
  try {
    estado.encerrados = await lerProjetos(db, quemConsulta(), [SIT_CONCLUIDO, SIT_CANCELADO]);
    juntarProjetos();
  } catch (e) {
    estado.encerrados = null;
    falhou(e);
  }
}

// No inicio a consulta e sempre a de "so os meus", mesmo para quem ve todos.
function quemConsulta() {
  return { permissao: GESTAO ? estado.logado.permissao : {}, email: estado.logado.email };
}

function preencherResponsaveis(todos) {
  const selResp = $("filtroResp");
  const atualResp = selResp.value;
  const pessoas = new Map();
  todos.forEach((p) => { if (p.responsavelEmail) pessoas.set(p.responsavelEmail, p.responsavelNome || p.responsavelEmail); });
  selResp.innerHTML = `<option value="">Todos os responsáveis</option>` +
    [...pessoas].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"))
      .map(([email, nome]) => `<option value="${escapeHtml(email)}">${escapeHtml(nome)}</option>`).join("");
  selResp.value = pessoas.has(atualResp) ? atualResp : "";
}

export function render() {
  if (veTodosAqui(estado.logado.permissao)) renderEspera();
  renderLiberados();
}

["filtroBusca", "filtroResp", "filtroSituacao"].filter($).forEach((id) =>
  $(id).addEventListener(id === "filtroBusca" ? "input" : "change", renderLiberados));
$("filtroSituacao").addEventListener("change", carregarEncerrados);

// Resumos por CNPJ: quem ve todos confere uma vez por dia neste navegador
// (precisa de todos os projetos, inclusive os encerrados).
async function conferirResumosDoDia() {
  const hoje = new Date().toLocaleDateString("sv");
  const chave = "lev-resumos-conferidos";
  if (!conferirHoje(localStorage.getItem(chave), hoje)) return;
  const todos = await lerProjetos(db, quemConsulta(), [SIT_CADASTRADO, SIT_LIBERADO, SIT_CONCLUIDO, SIT_CANCELADO]);
  await conferirResumos(db, todos);
  localStorage.setItem(chave, hoje);
}

function falhou(erro) {
  console.error("[levantamento] leitura falhou:", erro);
  setStatus(`Não foi possível ler os projetos (${erro.code || erro.message}). Verifique a conexão.`, true);
}

export const pronto = protegerPagina().then(async (logado) => {
  estado.logado = logado;
  montarBarraUsuario($("barraUsuario"), logado);
  montarTopo(logado.permissao, { raiz: "../" });

  if (!entraNoLevantamento(logado.permissao)) {
    setStatus("");
    $("negado").style.display = "";
    return logado;
  }

  $("conteudo").style.display = "";
  if (veTodosAqui(logado.permissao)) $("blocoEspera").style.display = "";

  try {
    estado.departamento = await lerDepartamentoMigracao(db, COLECAO_DEPARTAMENTOS);
  } catch (e) {
    console.error("[levantamento] departamento:", e);
  }

  const quem = quemConsulta();
  escutarCardsMigracao(db, COLECAO_CARDS, quem, (mapa) => { estado.cards = mapa; render(); }, falhou);
  escutarProjetos(db, quem, [SIT_CADASTRADO, SIT_LIBERADO], (lista) => {
    estado.abertos = lista;
    setStatus("");
    juntarProjetos();
  }, falhou);
  if (veTodosAqui(logado.permissao)) {
    conferirResumosDoDia().catch((e) => console.error("[levantamento] resumos:", e));
  }
  return logado;
});
