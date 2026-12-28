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
import { $, escapeHtml } from "../../js/util.js";

const ck = { projetoId: "", editavel: () => false, cad: null, respostas: {}, pronto: null, falhou: false, adiado: false };

export function iniciarChecklist({ projetoId, editavel }) {
  ck.projetoId = projetoId;
  ck.editavel = editavel;
  $("abaChecklist").addEventListener("change", aoMudar);
  // Saiu de um campo: redesenha o que ficou esperando (depois do "change" e
  // de o foco chegar ao proximo campo).
  $("abaChecklist").addEventListener("focusout", () => setTimeout(() => { if (ck.adiado) renderChecklist(); }, 0));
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

function linhaHtml(l, bloco, pode) {
  const dis = pode && !l.inativa ? "" : " disabled";
  const chave = (campo) => `data-chave="${campo}:${escapeHtml(l.tarefaId)}" data-tarefa="${escapeHtml(l.tarefaId)}" data-etapa="${escapeHtml(bloco)}" data-desc="${escapeHtml(l.descricao)}"`;
  return `<tr${l.inativa ? ' class="inativa"' : ""}>
    <td>${escapeHtml(l.descricao)}${l.inativa ? '<span class="lev-chk-fora">(excluída do cadastro)</span>' : ""}</td>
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
