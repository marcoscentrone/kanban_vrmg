/* ==========================================================================
   projeto-checklist.js - Aba "Checklist" do projeto
   --------------------------------------------------------------------------
   Uma tabela por etapa do cadastro (Configuracoes > Checklist). Cada tarefa:
   Foi feito? (NAO/SIM), Data e Observacoes. So le quando a aba abre.
   Marca quem edita o projeto (aberto). Tarefa que saiu do cadastro continua
   a mostra, inativa. Nao trava o Finalizar.
   ========================================================================== */

import { db } from "../../js/firebase-config.js";
import { doc, setDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { lerChecklist, lerRespostasChecklist } from "./dados.js";
import { linhasDoChecklist, respostaNova, hojeISO, digitandoEm, MAX_OBS } from "./checklist-modelo.js";
import { caminhoChecklistProjeto } from "./modelo.js";
import { abrirAgente } from "./projeto-agente.js";
import { $, escapeHtml } from "../../js/util.js";

const ck = { projetoId: "", editavel: () => false, cad: null, respostas: {}, pronto: null, falhou: false, adiado: false, linhas: new Map() };

export function iniciarChecklist({ projetoId, editavel, projeto }) {
  ck.projetoId = projetoId;
  ck.editavel = editavel;
  ck.projeto = projeto;
  $("abaChecklist").addEventListener("change", aoMudar);
  $("abaChecklist").addEventListener("click", aoClicar);
  // Saiu de um campo: redesenha o que ficou esperando (depois do "change" e
  // de o foco chegar ao proximo campo).
  $("abaChecklist").addEventListener("focusout", () => setTimeout(() => { if (ck.adiado) renderChecklist(); }, 0));
}

// Para o "Salvar em Excel": blocos da aba (le o cadastro se a aba ainda nao abriu),
// ou null se nao ha checklist cadastrado nem respondido.
export async function blocosParaPlanilha() {
  await abrirChecklist();
  if (ck.falhou) throw new Error("não foi possível ler o checklist");
  if (!ck.cad && !Object.keys(ck.respostas).length) return null;
  return linhasDoChecklist(ck.cad, ck.respostas);
}

// Primeira abertura da aba: 1 leitura do cadastro + as tarefas ja mexidas.
export function abrirChecklist() {
  if (!ck.pronto) {
    $("abaChecklist").innerHTML = '<p class="lev-vazio">Carregando…</p>';
    ck.pronto = Promise.all([lerChecklist(db), lerRespostasChecklist(db, ck.projetoId)])
      .then(([cad, respostas]) => { ck.cad = cad; ck.respostas = respostas; })
      .catch((e) => { console.error("[levantamento] checklist:", e); ck.falhou = true; })
      .then(renderChecklist);
  }
  return ck.pronto;
}

// Relatorio e botoes de copiar (valem tambem para quem so ve o projeto). Executar e
// exportar pelo agente: quem edita o projeto, com o projeto aberto.
function extrasHtml(l, pode) {
  if (!l.sql && !l.mensagem && !l.nomeRelatorio) return "";
  const id = escapeHtml(l.tarefaId);
  const agente = pode && !l.inativa && l.sql;
  return `<div class="lev-chk-extras">
    ${l.nomeRelatorio ? `<span class="lev-chk-rel">Relatório: ${escapeHtml(l.nomeRelatorio)}</span>` : ""}
    ${l.sql ? `<button class="btn-ghost btn-sm" type="button" data-copiar="sql" data-tarefa="${id}">Copiar SQL</button>` : ""}
    ${l.mensagem ? `<button class="btn-ghost btn-sm" type="button" data-copiar="mensagem" data-tarefa="${id}">Copiar mensagem</button>` : ""}
    ${agente ? `<button class="btn-ghost btn-sm lev-chk-agente" type="button" data-agente="executar" data-tarefa="${id}">Executar SQL</button>
      <button class="btn-ghost btn-sm lev-chk-agente" type="button" data-agente="exportar" data-tarefa="${id}">Exportar planilha</button>` : ""}
  </div>`;
}

async function copiarTexto(texto) {
  if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(texto); return; }
  const area = document.createElement("textarea");
  area.value = texto;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  const ok = document.execCommand("copy");
  area.remove();
  if (!ok) throw new Error("copiar falhou");
}

async function aoClicar(ev) {
  const ag = ev.target.closest("[data-agente]");
  if (ag) {
    const l = ck.linhas.get(ag.dataset.tarefa);
    if (!l || !l.sql || !ck.editavel()) return;
    const p = ck.projeto ? ck.projeto() : null;
    abrirAgente({ linha: l, acao: ag.dataset.agente, projetoId: ck.projetoId, pasta: p && p.pastaProjeto });
    return;
  }
  const b = ev.target.closest("[data-copiar]");
  if (!b) return;
  const l = ck.linhas.get(b.dataset.tarefa);
  const texto = l && l[b.dataset.copiar];
  if (!texto) return;
  const antes = b.textContent;
  try {
    await copiarTexto(texto);
    b.textContent = "Copiado!";
  } catch (e) {
    console.error("[levantamento] copiar:", e);
    b.textContent = "Não copiou";
  }
  setTimeout(() => { b.textContent = antes; }, 1500);
}

function linhaHtml(l, bloco, pode) {
  const dis = pode && !l.inativa ? "" : " disabled";
  const chave = (campo) => `data-chave="${campo}:${escapeHtml(l.tarefaId)}" data-tarefa="${escapeHtml(l.tarefaId)}" data-etapa="${escapeHtml(bloco)}" data-desc="${escapeHtml(l.descricao)}"`;
  return `<tr${l.inativa ? ' class="inativa"' : ""}>
    <td>${escapeHtml(l.descricao)}${l.inativa ? '<span class="lev-chk-fora">(excluída do cadastro)</span>' : ""}${extrasHtml(l, pode)}</td>
    <td class="lev-chk-feito"><select class="${l.feito ? "sim" : "nao"}" data-campo="feito" ${chave("feito")}${dis}>
      <option value="0"${l.feito ? "" : " selected"}>NÃO</option><option value="1"${l.feito ? " selected" : ""}>SIM</option>
    </select></td>
    <td class="lev-chk-data"><input type="date" data-campo="data" ${chave("data")} value="${escapeHtml(l.data)}"${dis}></td>
    <td class="lev-chk-obs"><input class="obs" data-campo="observacao" ${chave("observacao")} maxlength="${MAX_OBS}" value="${escapeHtml(l.observacao)}"${dis}></td>
  </tr>`;
}

// Nao redesenha com a pessoa digitando num campo: espera ela sair (focusout).
export function renderChecklist() {
  if (!ck.pronto) return; // aba ainda nao aberta
  const alvo = $("abaChecklist");
  if (ck.falhou) { alvo.innerHTML = '<p class="lev-vazio">Não foi possível ler o checklist. Recarregue a página.</p>'; return; }
  if (digitandoEm(alvo, document.activeElement)) { ck.adiado = true; return; }
  ck.adiado = false;
  const blocos = linhasDoChecklist(ck.cad, ck.respostas);
  if (!blocos.length) {
    alvo.innerHTML = '<p class="lev-vazio">O checklist ainda não foi cadastrado (Configurações › Checklist).</p>';
    return;
  }
  const pode = ck.editavel();
  ck.linhas = new Map(blocos.flatMap((b) => b.linhas.map((l) => [l.tarefaId, l])));
  alvo.innerHTML = blocos.map((b) => `<table class="lev-tabela lev-chk">
    <thead><tr><th class="lev-chk-etapa" colspan="4">${escapeHtml(b.nome)}</th></tr>
      <tr><th>Tarefa</th><th>Foi feito?</th><th>Data</th><th>Observações</th></tr></thead>
    <tbody>${b.linhas.map((l) => linhaHtml(l, b.nome, pode)).join("")}</tbody>
  </table>`).join("");
}

// Uma gravacao por vez: a seguinte parte da resposta ja gravada.
let fila = Promise.resolve();

function aoMudar(ev) {
  const el = ev.target;
  if (!el.dataset || !el.dataset.campo || !ck.editavel()) return;
  const { campo, tarefa, etapa, desc } = el.dataset;
  const valor = campo === "feito" ? el.value === "1" : el.value;
  fila = fila.then(() => gravar({ tarefa, etapa, desc, campo, valor, el }));
}

async function gravar({ tarefa, etapa, desc, campo, valor, el }) {
  const dados = respostaNova({
    projetoId: ck.projetoId, etapa, descricao: desc, antes: ck.respostas[tarefa] || null, campo, valor, hoje: hojeISO()
  });
  try {
    await setDoc(doc(db, caminhoChecklistProjeto(ck.projetoId, tarefa)), { ...dados, atualizadoEm: serverTimestamp() });
    ck.respostas = { ...ck.respostas, [tarefa]: dados };
  } catch (e) {
    console.error("[levantamento] falha ao marcar o checklist:", e);
    alert(e.code === "permission-denied" ? "Você não tem permissão para editar este projeto." : "Erro ao salvar o checklist. Tente novamente.");
  }
  renderChecklist(); // com erro, volta ao que esta gravado
}
