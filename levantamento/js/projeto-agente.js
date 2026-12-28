/* ==========================================================================
   projeto-agente.js - Janela "Executar SQL" / "Exportar planilha" da aba Checklist
   --------------------------------------------------------------------------
   Fala com o agente local (agente.js). Antes de rodar, mostra os bancos do
   PostgreSQL deste computador, ja no ultimo escolhido neste projeto ou no do
   vrimplantacao.properties. O resultado nao vai para o Firebase.
   ========================================================================== */

import { criarAgente, chaveDoBanco, bancoInicial, nomeDaPlanilha, destinoDaPlanilha } from "./agente.js";
import { $, escapeHtml } from "../../js/util.js";

const agente = criarAgente();
const ag = { linha: null, acao: "", projetoId: "", pasta: "", vez: 0 };

const lerSalvo = (projetoId) => { try { return localStorage.getItem(chaveDoBanco(projetoId)); } catch { return null; } };
const salvar = (projetoId, banco) => { try { localStorage.setItem(chaveDoBanco(projetoId), banco); } catch { /* sem localStorage */ } };

function mostrarErro(texto) { $("agErro").textContent = texto || ""; }
function botoesExiste(mostrar) {
  $("agManter").style.display = mostrar ? "" : "none";
  $("agSubstituir").style.display = mostrar ? "" : "none";
}

export function abrirAgente({ linha, acao, projetoId, pasta }) {
  const vez = ++ag.vez;
  Object.assign(ag, { linha, acao, projetoId, pasta: (pasta || "").trim() });
  const exportar = acao === "exportar";
  $("tituloAgente").textContent = exportar ? "Exportar planilha" : "Executar SQL";
  $("agTarefa").textContent = linha.descricao;
  $("agRodar").textContent = exportar ? "Exportar" : "Executar";
  $("agRodar").disabled = true;
  $("agBanco").disabled = true;
  $("agBanco").innerHTML = "";
  $("agResultado").innerHTML = "";
  $("agInfo").textContent = "Conectando ao agente…";
  mostrarErro("");
  botoesExiste(false);
  $("overlayAgente").classList.add("show");
  carregarBancos(vez);
}

async function carregarBancos(vez) {
  try {
    const r = await agente.bancos();
    if (vez !== ag.vez) return;
    const bancos = r.bancos || [];
    $("agBanco").innerHTML = bancos.map((b) => `<option value="${escapeHtml(b)}">${escapeHtml(b)}${b === r.padrao ? " (do vrimplantacao.properties)" : ""}</option>`).join("");
    $("agBanco").value = bancoInicial({ salvo: lerSalvo(ag.projetoId), padrao: r.padrao, bancos });
    $("agBanco").disabled = false;
    if (ag.acao === "exportar" && !ag.pasta) {
      $("agInfo").textContent = "";
      mostrarErro("Preencha a Pasta do projeto em Editar para exportar a planilha.");
      return;
    }
    $("agInfo").textContent = ag.acao === "exportar"
      ? `Grava em: ${destinoDaPlanilha(ag.pasta, nomeDaPlanilha(ag.linha))}`
      : "Confira o banco antes de executar. O agente só lê (SELECT).";
    $("agRodar").disabled = !bancos.length;
    if (!bancos.length) mostrarErro("O agente não encontrou bancos neste PostgreSQL.");
  } catch (e) {
    if (vez !== ag.vez) return;
    $("agInfo").textContent = "";
    mostrarErro(e.message);
  }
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
  const banco = $("agBanco").value;
  if (!banco) return;
  salvar(ag.projetoId, banco);
  mostrarErro("");
  botoesExiste(false);
  $("agRodar").disabled = true;
  $("agBanco").disabled = true;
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
    mostrarErro(e.message);
    if (e.codigo === "existe") botoesExiste(true);
  } finally {
    if (vez === ag.vez) {
      $("agRodar").disabled = false;
      $("agBanco").disabled = false;
    }
  }
}

function fechar() {
  ag.vez++; // resposta que chegar depois e ignorada
  $("overlayAgente").classList.remove("show");
}

$("agRodar").addEventListener("click", () => rodar());
$("agSubstituir").addEventListener("click", () => rodar("substituir"));
$("agManter").addEventListener("click", () => rodar("manter"));
$("agFechar").addEventListener("click", fechar);
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape" && $("overlayAgente").classList.contains("show")) fechar();
});
