/* ==========================================================================
   auditoria-tela.js - Leitura da trilha de auditoria
   --------------------------------------------------------------------------
   Lista kanban_auditoria em ordem decrescente de data. Cada linha e um fato:
   quem, quando, em qual tarefa, e o que mudou (de -> para).

   Os LIMITE mais recentes chegam ao vivo; "Carregar mais" traz os anteriores,
   de LIMITE em LIMITE; depois disso, quem sai da janela ao vivo passa para os
   anteriores (nada some da lista). Com datas no filtro, a consulta vai ao
   servidor so com aquele periodo (ate LIMITE_PERIODO registros, cada um uma
   leitura), quando a data para de mudar por ESPERA_DATA ms.
   ========================================================================== */

import { db, COLECAO_AUDITORIA, COLECAO_DEPARTAMENTOS } from "./firebase-config.js";
import { protegerPagina, montarBarraUsuario, ajustarSubmenu } from "./auth.js";
import { montarTopo } from "./topo.js";
import { descrever } from "./auditoria.js";
import { formatarDataISO } from "./cronograma.js";
import {
  collection, onSnapshot, query, orderBy, limit, where, getDocs, startAfter
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { $, escapeHtml, criarStatus } from "./util.js";
import { saidosDaJanela, dataDeFiltroValida } from "./auditoria-janela.js";

const LIMITE = 100;
const LIMITE_PERIODO = 1000;
const ESPERA_DATA = 600;

let usuario = null;
let registros = [];
let recentes = [];        // ao vivo
let antigos = [];         // "Carregar mais"
let cursor = null;        // ultimo documento carregado (para o proximo "Carregar mais")
let acabou = false;       // nao ha registros mais antigos
let periodo = null;       // registros do periodo do filtro de datas (null: sem datas)
let departamentos = [];
let conectado = false;

const setStatus = criarStatus($("statusLine"));

function setLive(ligado, texto) {
  $("liveBadge").classList.toggle("on", ligado);
  $("liveBadge").classList.toggle("off", !ligado);
  $("liveText").textContent = texto;
}

/* -------------------------------------------------------------------------- */

function escutar() {
  const opcoes = { includeMetadataChanges: true };

  onSnapshot(collection(db, COLECAO_DEPARTAMENTOS), (snap) => {
    departamentos = snap.docs
      .map((d) => (d.data().nome || "").trim())
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b, "pt-BR"));
    montarFiltroDepartamento();
    render();
  }, (e) => console.warn("[auditoria] departamentos:", e.code || e));

  // orderBy + limit no servidor: so os registros mais recentes trafegam.
  // Quem nao ve tudo le apenas a trilha dos departamentos que acompanha
  // (where departamento in ...), espelhando a regra do Firestore; admin e quem
  // ve tudo leem a colecao inteira. O 'in' aceita ate 30 valores.
  onSnapshot(consulta([], [limit(LIMITE)]), opcoes, (snap) => {
    const novos = snap.docs.map(registroDe);
    if (antigos.length) antigos = [...saidosDaJanela(recentes, novos), ...antigos];
    recentes = novos;
    if (!antigos.length) { cursor = snap.docs[snap.docs.length - 1] || null; acabou = snap.docs.length < LIMITE; }
    juntar();

    if (!snap.metadata.fromCache) {
      conectado = true;
      setLive(true, "ao vivo");
    } else if (!conectado) {
      setLive(false, "sem conexão");
    }

  }, (erro) => {
    console.error("[auditoria] falha ao ler:", erro);
    setLive(false, erro.code === "permission-denied" ? "sem permissão" : "offline");
    setStatus(
      erro.code === "failed-precondition"
        ? "O Firestore pediu um índice para esta consulta. Abra o console (F12): " +
          "o erro traz um link que cria o índice com um clique."
        : `Não foi possível ler a auditoria (${erro.code || erro.message}).`,
      true
    );
  });
}

// A consulta de cada papel, espelhando a regra do Firestore. filtros vem antes
// da ordenacao (periodo); depois, o cursor e o limite. O 'in' aceita ate 30.
function consulta(filtros = [], depois = []) {
  const ref = collection(db, COLECAO_AUDITORIA);
  const base = [];
  if (usuario && !usuario.permissao.veTudo) {
    if (usuario.permissao.supervisor) {
      // Supervisor: a trilha do(s) departamento(s) que ele supervisiona.
      const deps = (usuario.permissao.departamentos || []).slice(0, 30);
      if (deps.length) base.push(where("departamento", "in", deps));
    } else {
      // Usuario comum: so a trilha das tarefas em que ele e o responsavel.
      base.push(where("responsavelEmail", "==", usuario.email));
    }
  }
  return query(ref, ...base, ...filtros, orderBy("em", "desc"), ...depois);
}

function registroDe(d) {
  const dados = d.data({ serverTimestamps: "estimate" });
  return {
    id: d.id,
    tarefaId: dados.tarefaId || "",
    tarefaTitulo: dados.tarefaTitulo || "",
    departamento: dados.departamento || "",
    acao: dados.acao || "",
    alvo: dados.alvo || "",
    campo: dados.campo || "",
    de: dados.de || "",
    para: dados.para || "",
    porEmail: dados.porEmail || "",
    porNome: dados.porNome || dados.porEmail || "",
    em: dados.em || null
  };
}

function juntar() {
  if (periodo) registros = periodo;
  else {
    const vistos = new Set(recentes.map((r) => r.id));
    registros = [...recentes, ...antigos.filter((r) => !vistos.has(r.id))];
  }
  montarFiltroQuem();
  render();
}

async function carregarMais() {
  const btn = $("carregarMais");
  btn.disabled = true;
  try {
    const snap = await getDocs(consulta([], [startAfter(cursor), limit(LIMITE)]));
    antigos = [...antigos, ...snap.docs.map(registroDe)];
    if (snap.docs.length) cursor = snap.docs[snap.docs.length - 1];
    acabou = snap.docs.length < LIMITE;
    juntar();
  } catch (e) {
    console.error("[auditoria] carregar mais:", e);
    setStatus("Não foi possível carregar os registros anteriores. Tente de novo.", true);
  } finally {
    btn.disabled = false;
  }
}

// Com datas no filtro: le do servidor so o periodo. Espera a data parar de
// mudar, ignora ano incompleto e descarta respostas de pedidos ja superados.
let esperaData = null;
let leituraPeriodo = 0;
function pedirPeriodo() {
  clearTimeout(esperaData);
  esperaData = setTimeout(carregarPeriodo, ESPERA_DATA);
}

async function carregarPeriodo() {
  const de = $("filtroDe").value;
  const ate = $("filtroAte").value;
  if (!dataDeFiltroValida(de) || !dataDeFiltroValida(ate)) return;
  const minha = ++leituraPeriodo;
  if (!de && !ate) { periodo = null; juntar(); return; }
  const filtros = [];
  if (de) filtros.push(where("em", ">=", new Date(`${de}T00:00:00`)));
  if (ate) filtros.push(where("em", "<=", new Date(`${ate}T23:59:59.999`)));
  setStatus("Carregando o período…");
  try {
    const snap = await getDocs(consulta(filtros, [limit(LIMITE_PERIODO)]));
    if (minha !== leituraPeriodo) return;
    periodo = snap.docs.map(registroDe);
    juntar();
  } catch (e) {
    if (minha !== leituraPeriodo) return;
    console.error("[auditoria] periodo:", e);
    setStatus(`Não foi possível ler o período (${e.code || e.message}).`, true);
  }
}

/* -------------------------------------------------------------------------- */
/* Filtros                                                                    */
/* -------------------------------------------------------------------------- */

function montarFiltroDepartamento() {
  const sel = $("filtroDep");
  const anterior = sel.value;
  const meus = usuario && usuario.permissao.veTudo
    ? departamentos
    : departamentos.filter((d) => usuario && usuario.permissao.departamentos.includes(d));

  sel.innerHTML = '<option value="">Todos</option>' +
    meus.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join("");
  if (meus.includes(anterior)) sel.value = anterior;
}

function montarFiltroQuem() {
  const sel = $("filtroQuem");
  const anterior = sel.value;
  const nomes = [...new Set(registros.map((r) => r.porNome).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));

  sel.innerHTML = '<option value="">Todos</option>' +
    nomes.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
  if (nomes.includes(anterior)) sel.value = anterior;
}

function dataDoRegistro(reg) {
  if (!reg.em || typeof reg.em.toDate !== "function") return null;
  return reg.em.toDate();
}

function isoDoRegistro(reg) {
  const d = dataDoRegistro(reg);
  if (!d) return "";
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mm}-${dd}`;
}

function filtrados() {
  const dep = $("filtroDep").value;
  const quem = $("filtroQuem").value;
  const tipo = $("filtroAcao").value;
  const busca = $("filtroBusca").value.trim().toLowerCase();
  const de = $("filtroDe").value;
  const ate = $("filtroAte").value;

  // Filtro de seguranca no cliente, espelhando o servidor:
  //   . ve-tudo ou usuario comum -> null (o servidor ja restringiu a consulta)
  //   . supervisor               -> so os departamentos que ele supervisiona
  const soProprias = usuario && !usuario.permissao.admin
    && !usuario.permissao.supervisor && !usuario.permissao.veTudo;
  const permitidos = (!usuario || usuario.permissao.veTudo || soProprias)
    ? null
    : usuario.permissao.departamentos;

  return registros.filter((r) => {
    if (permitidos && r.departamento && !permitidos.includes(r.departamento)) return false;
    if (dep && r.departamento !== dep) return false;
    if (quem && r.porNome !== quem) return false;
    if (tipo && r.alvo !== tipo) return false;
    if (busca && !r.tarefaTitulo.toLowerCase().includes(busca)) return false;

    const iso = isoDoRegistro(r);
    if (de && iso && iso < de) return false;
    if (ate && iso && iso > ate) return false;
    return true;
  });
}

/* -------------------------------------------------------------------------- */
/* Render                                                                     */
/* -------------------------------------------------------------------------- */

function quando(reg) {
  const d = dataDoRegistro(reg);
  if (!d) return "—";
  const hora = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  return `${formatarDataISO(isoDoRegistro(reg))} ${hora}`;
}

function render() {
  const corpo = $("corpo");
  const lista = filtrados();
  corpo.innerHTML = "";

  const mais = $("carregarMais");
  mais.style.display = !periodo && !acabou ? "" : "none";
  if (!lista.length) {
    corpo.innerHTML = '<tr><td colspan="4" class="vazio">Nenhuma alteração registrada neste recorte.</td></tr>';
    setStatus((registros.length ? "Nenhum registro no filtro atual." : "Nenhuma alteração registrada ainda.") + alcance());
    return;
  }

  let diaAnterior = "";

  lista.forEach((reg) => {
    const dia = isoDoRegistro(reg);

    // Cabecalho por dia: facilita achar "o que mudou na terca".
    if (dia !== diaAnterior) {
      diaAnterior = dia;
      const sep = document.createElement("tr");
      sep.className = "linha-dia";
      sep.innerHTML = `<td colspan="4">${escapeHtml(formatarDataISO(dia) || "sem data")}</td>`;
      corpo.appendChild(sep);
    }

    const tr = document.createElement("tr");
    tr.className = "linha-aud " + (reg.alvo === "subtarefa" ? "de-etapa" : "de-tarefa");
    tr.innerHTML = `
      <td class="col-quando">${escapeHtml(quando(reg))}</td>
      <td class="col-quem"><span class="quem-chip" title="${escapeHtml(reg.porEmail)}">${escapeHtml(reg.porNome || "—")}</span></td>
      <td class="col-titulo">
        <div class="celula-flex">
          <strong>${escapeHtml(reg.tarefaTitulo || "—")}</strong>
          ${reg.departamento ? `<span class="resp">${escapeHtml(reg.departamento)}</span>` : ""}
        </div>
      </td>
      <td class="col-mudanca">${montarMudanca(reg)}</td>
    `;
    corpo.appendChild(tr);
  });

  setStatus(`${lista.length} ${lista.length === 1 ? "registro" : "registros"}` + alcance());
}

// Ate onde a lista vai: o filtro so enxerga o que foi carregado.
function alcance() {
  if (periodo) return periodo.length >= LIMITE_PERIODO ? ` · só os ${LIMITE_PERIODO} mais recentes do período` : "";
  if (acabou || !registros.length) return "";
  const ultimo = registros[registros.length - 1];
  return ` · carregados desde ${formatarDataISO(isoDoRegistro(ultimo)) || "—"} (use "Carregar mais" ou as datas para ver os anteriores)`;
}

// Para alteracao de campo, mostra "de -> para" em destaque; nos demais casos,
// a frase pronta ja diz tudo.
function montarMudanca(reg) {
  const texto = escapeHtml(descrever(reg));

  if (reg.acao === "alterou" && reg.de && reg.para) {
    return `<span class="acao">${texto}</span>
      <div class="de-para">
        <span class="antes">${escapeHtml(reg.de)}</span>
        <span class="seta">→</span>
        <span class="depois">${escapeHtml(reg.para)}</span>
      </div>`;
  }
  return `<span class="acao ${reg.acao}">${texto}</span>`;
}

/* -------------------------------------------------------------------------- */
/* Exportar                                                                   */
/* -------------------------------------------------------------------------- */

function exportarCsv() {
  const linhas = [["Quando", "Quem", "E-mail", "Departamento", "Tarefa", "Alvo", "Acao", "Campo", "De", "Para"]];

  filtrados().forEach((r) => {
    linhas.push([
      quando(r), r.porNome, r.porEmail, r.departamento, r.tarefaTitulo,
      r.alvo, descrever(r), r.campo, r.de, r.para
    ]);
  });

  const csv = linhas
    .map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";"))
    .join("\r\n");

  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `auditoria-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* -------------------------------------------------------------------------- */

["filtroDep", "filtroQuem", "filtroAcao"].forEach((id) =>
  $(id).addEventListener("change", render)
);
["filtroDe", "filtroAte"].forEach((id) => $(id).addEventListener("change", pedirPeriodo));
$("carregarMais").addEventListener("click", carregarMais);
$("filtroBusca").addEventListener("input", render);
$("limpar").addEventListener("click", () => {
  ["filtroDep", "filtroQuem", "filtroAcao", "filtroDe", "filtroAte", "filtroBusca"]
    .forEach((id) => { $(id).value = ""; });
  clearTimeout(esperaData);
  leituraPeriodo++;     // resposta de periodo ainda a caminho nao vale mais
  periodo = null;
  juntar();
});
$("exportarCsv").addEventListener("click", exportarCsv);

protegerPagina().then((logado) => {
  usuario = logado;
  montarBarraUsuario($("barraUsuario"), logado);
  ajustarSubmenu(logado.permissao);
  montarTopo(logado.permissao);
  montarFiltroDepartamento();
  escutar();
});
