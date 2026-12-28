/* ==========================================================================
   projeto-agente.js - "Conectar ao banco" e "Executar SQL" / "Exportar planilha"
   --------------------------------------------------------------------------
   Fala com o agente local (agente.js). O botao "Conectar ao banco" (antes do
   Editar) escolhe, entre os bancos do PostgreSQL deste computador, o banco
   deste projeto nesta aba. Depois, Executar SQL e Exportar planilha rodam
   direto nele. Fechar a aba desconecta. O resultado nao vai para o Firebase.
   ========================================================================== */

import { criarAgente, conexaoDoBanco, bancoInicial, nomeDaPlanilha, destinoDaPlanilha } from "./agente.js";
import { $, escapeHtml } from "../../js/util.js";

const agente = criarAgente();
// modo: "conectar" (escolhe o banco) ou "rodar" (executa/exporta no banco conectado)
const ag = { modo: "", linha: null, acao: "", pasta: "", depois: null, vez: 0 };
let conexao = conexaoDoBanco(null, "");

let armazem = null;
try { armazem = window.sessionStorage; } catch { /* navegador sem sessionStorage */ }

/** Liga o botao "Conectar ao banco" do projeto. */
export function iniciarConexao(projetoId) {
  conexao = conexaoDoBanco(armazem, projetoId);
  $("conectarBancoBtn").addEventListener("click", () => abrirConexao(null));
  atualizarBotao();
}

function atualizarBotao() {
  const banco = conexao.ler();
  const b = $("conectarBancoBtn");
  b.textContent = banco ? `Banco: ${banco}` : "Conectar ao banco";
  b.title = banco ? "Conectado a este banco nesta aba. Clique para trocar." : "Escolha o banco do PostgreSQL deste computador.";
}

function mostrarErro(texto) { $("agErro").textContent = texto || ""; }
function botoesExiste(mostrar) {
  $("agManter").style.display = mostrar ? "" : "none";
  $("agSubstituir").style.display = mostrar ? "" : "none";
}
function limpar() {
  $("agResultado").innerHTML = "";
  $("agInfo").innerHTML = "";
  mostrarErro("");
  botoesExiste(false);
}

/* ---------------- Conectar ---------------- */

// depois: a acao (executar/exportar) que pediu a conexao, para seguir assim que conectar.
function abrirConexao(depois) {
  const vez = ++ag.vez;
  Object.assign(ag, { modo: "conectar", depois });
  $("tituloAgente").textContent = "Conectar ao banco";
  $("agTarefa").textContent = depois ? `Para: ${depois.linha.descricao}` : "";
  $("agCampoBanco").style.display = "";
  $("agBanco").disabled = true;
  $("agBanco").innerHTML = "";
  $("agRodar").textContent = "Conectar";
  $("agRodar").disabled = true;
  limpar();
  $("agInfo").textContent = "Conectando ao agente…";
  $("overlayAgente").classList.add("show");
  carregarBancos(vez);
}

async function carregarBancos(vez) {
  try {
    const r = await agente.bancos();
    if (vez !== ag.vez) return;
    const bancos = r.bancos || [];
    $("agBanco").innerHTML = bancos.map((b) => `<option value="${escapeHtml(b)}">${escapeHtml(b)}${b === r.padrao ? " (do vrimplantacao.properties)" : ""}</option>`).join("");
    $("agBanco").value = bancoInicial({ salvo: conexao.ler(), padrao: r.padrao, bancos });
    $("agBanco").disabled = false;
    $("agInfo").textContent = "Os SQL deste projeto vão rodar neste banco até você fechar esta aba ou trocar. O agente só lê (SELECT).";
    $("agRodar").disabled = !bancos.length;
    if (!bancos.length) mostrarErro("O agente não encontrou bancos neste PostgreSQL.");
  } catch (e) {
    if (vez !== ag.vez) return;
    $("agInfo").textContent = "";
    mostrarErro(e.message);
  }
}

function conectar() {
  const banco = $("agBanco").value;
  if (!banco) return;
  conexao.gravar(banco);
  atualizarBotao();
  const depois = ag.depois;
  if (depois) abrirAgente(depois);
  else fechar();
}

/* ---------------- Executar / Exportar ---------------- */

export function abrirAgente(pedido) {
  if (!conexao.ler()) { abrirConexao(pedido); return; }
  const { linha, acao, pasta } = pedido;
  ++ag.vez;
  Object.assign(ag, { modo: "rodar", linha, acao, pasta: (pasta || "").trim(), depois: null });
  const exportar = acao === "exportar";
  $("tituloAgente").textContent = exportar ? "Exportar planilha" : "Executar SQL";
  $("agTarefa").textContent = linha.descricao;
  $("agCampoBanco").style.display = "none";
  $("agRodar").textContent = exportar ? "Exportar de novo" : "Executar de novo";
  $("agRodar").disabled = true;
  limpar();
  $("overlayAgente").classList.add("show");
  if (exportar && !ag.pasta) {
    infoBanco("");
    mostrarErro("Preencha a Pasta do projeto em Editar para exportar a planilha.");
    return;
  }
  infoBanco(exportar ? `Grava em: ${destinoDaPlanilha(ag.pasta, nomeDaPlanilha(linha))}` : "");
  rodar();
}

function infoBanco(extra) {
  $("agInfo").innerHTML = `Banco: <b>${escapeHtml(conexao.ler())}</b> (para trocar, use "Conectar ao banco")`
    + (extra ? `<br>${escapeHtml(extra)}` : "");
}

const celula = (v) => (v == null ? '<td class="lev-ag-nulo">null</td>' : `<td>${escapeHtml(v)}</td>`);

function tabela(r) {
  const resumo = `Banco: <b>${escapeHtml(r.banco)}</b> · ${r.quantidade} linha(s) · ${r.tempoMs} ms`
    + (r.limitado ? ` · mostrando as primeiras ${r.limite}; para ver tudo, use "Exportar planilha"` : "");
  if (r.mensagem) return `<p class="lev-ag-info">${resumo}. ${escapeHtml(r.mensagem)}</p>`;
  return `<p class="lev-ag-info">${resumo}</p>
    <div class="lev-ag-rolar"><table class="lev-tabela">
      <thead><tr>${r.colunas.map((c) => `<th>${escapeHtml(c)}</th>`).join("")}</tr></thead>
      <tbody>${r.linhas.length ? r.linhas.map((l) => `<tr>${l.map(celula).join("")}</tr>`).join("")
        : `<tr><td colspan="${r.colunas.length || 1}" class="lev-vazio">Nenhuma linha.</td></tr>`}</tbody>
    </table></div>`;
}

async function rodar(seExistir) {
  const vez = ag.vez;
  const banco = conexao.ler();
  if (!banco) return;
  mostrarErro("");
  botoesExiste(false);
  $("agRodar").disabled = true;
  $("agResultado").innerHTML = `<p class="lev-ag-info">${ag.acao === "exportar" ? "Exportando" : "Executando"} no banco <b>${escapeHtml(banco)}</b>…</p>`;
  try {
    if (ag.acao === "exportar") {
      const r = await agente.exportar({ banco, sql: ag.linha.sql, pasta: ag.pasta, nome: nomeDaPlanilha(ag.linha), seExistir });
      if (vez !== ag.vez) return;
      $("agResultado").innerHTML = `<p class="lev-ag-ok">Planilha gravada (banco <b>${escapeHtml(r.banco)}</b>, ${r.linhas} linha(s)):<br>${escapeHtml(r.caminho)}</p>`;
    } else {
      const r = await agente.executar({ banco, sql: ag.linha.sql });
      if (vez !== ag.vez) return;
      $("agResultado").innerHTML = tabela(r);
    }
  } catch (e) {
    if (vez !== ag.vez) return;
    $("agResultado").innerHTML = "";
    if (e.codigo === "bancoNaoExiste") {
      conexao.esquecer();
      atualizarBotao();
      mostrarErro(`${e.message} Clique em "Conectar ao banco" e escolha outro.`);
      return;
    }
    mostrarErro(e.message);
    if (e.codigo === "existe") botoesExiste(true);
  } finally {
    if (vez === ag.vez) $("agRodar").disabled = !conexao.ler();
  }
}

function fechar() {
  ag.vez++; // resposta que chegar depois e ignorada
  $("overlayAgente").classList.remove("show");
}

$("agRodar").addEventListener("click", () => (ag.modo === "conectar" ? conectar() : rodar()));
$("agSubstituir").addEventListener("click", () => rodar("substituir"));
$("agManter").addEventListener("click", () => rodar("manter"));
$("agFechar").addEventListener("click", fechar);
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && $("overlayAgente").classList.contains("show")) fechar();
});
