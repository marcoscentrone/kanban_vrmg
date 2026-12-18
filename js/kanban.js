/* ==========================================================================
   kanban.js - Quadro de Fluxo (VR Software Minas)
   --------------------------------------------------------------------------
   Toda a logica do quadro: render das colunas/cards, drag & drop e CRUD
   no Cloud Firestore.

   Substitui por completo o antigo window.storage do prototipo:
     window.storage.get  ->  onSnapshot (tempo real, igual Inventario/Chamados)
     window.storage.set  ->  addDoc / updateDoc / deleteDoc

   As credenciais ficam em firebase-config.js (unico arquivo a trocar na
   migracao para o Firebase da empresa).
   ========================================================================== */

import {
  db, COLECAO_CARDS, COLECAO_DEPARTAMENTOS, COLECAO_ACESSOS, AMBIENTE, ADMIN_ABERTO,
  COLECAO_FINALIZADOS, COLECAO_CANCELADOS, COLECAO_TRANSFERENCIAS
} from "./firebase-config.js";
import { protegerPagina, montarBarraUsuario } from "./auth.js";
import { COLUNAS_PADRAO, lerColunas, colunasDe, idColunaFinal } from "./colunas.js";
import {
  registrarCriacao, registrarExclusao, registrarEdicao,
  registrarEstadoSubtarefa, registrarMovimento,
  registrarFinalizacao, registrarCancelamento, registrarTransferencia
} from "./auditoria.js";
import {
  MAX_MOTIVO, validarPedido, opsPedirTransferencia, opsAceitarTransferencia, opsFecharTransferencia,
  podePedirTransferencia, podeDesistir, statusFechamentoJunto, precisaFecharPedido,
  comPedidoFechado, acaoDoFechamento, manterResponsavelComPedido
} from "./transferencias.js";
import {
  escutarPedidosParaMim, lerPedido, lerHistorico, colegasDoDepartamento
} from "./transferencias-dados.js";
import { executarOps } from "../levantamento/js/executar.js";
import {
  MAX_SUBTAREFAS, ESTADO_INFO, proximoEstado, lerSubtarefas, lerPadroes,
  gerarIdSubtarefa, subtarefasIniciais, progresso
} from "./subtarefas.js";
import {
  MS_POR_DIA, hojeISO, formatarDataISO,
  progressoPrazo as progressoPrazoBase, corDoPrazo, OPACIDADE_SUBTAREFA,
  janelasDasSubtarefas, tituloSubtarefa,
  coresDasSubtarefas as coresDasSubtarefasBase
} from "./cronograma.js";
import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
  writeBatch
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { dadosParaArquivo } from "./arquivo.js";
import { filtrosDaUrl } from "./filtros-url.js";

// Card ligado a um projeto do Levantamento (levantamentoId): finalizar,
// cancelar e trocar o responsavel levam o projeto junto, no mesmo lote.
// Os modulos do Levantamento so carregam quando um card ligado precisa deles:
// o quadro dos cards sem projeto nao depende deles para abrir.
let modulosLevantamento = null;
function carregarLevantamento() {
  if (!modulosLevantamento) {
    modulosLevantamento = Promise.all([
      import("../levantamento/js/modelo.js"),
      import("../levantamento/js/negocio.js"),
      import("../levantamento/js/operacoes.js"),
      import("../levantamento/js/executar.js"),
      import("../levantamento/js/dados.js")
    ]).then(([modelo, negocio, operacoes, executar, dados]) => ({ ...modelo, ...negocio, ...operacoes, ...executar, ...dados }))
      .catch((e) => { modulosLevantamento = null; throw e; });
  }
  return modulosLevantamento;
}

/* --------------------------------------------------------------------------
   1. Configuracao do quadro
   -------------------------------------------------------------------------- */

// As colunas vem do departamento selecionado (cadastradas em admin.html).
// Enquanto nada estiver escolhido, o quadro usa o fluxo padrao.
let COLUNAS = COLUNAS_PADRAO.map((c) => ({ ...c, titulo: c.nome }));

// Departamentos completos ({id, nome, colunas}), para montar o fluxo.
let DEPARTAMENTOS_FULL = [];

let DEPARTAMENTOS = [];   // so os nomes, para os selects

const PRIORIDADES = ["baixa", "media", "alta"];

// A ultima lista do fluxo e a de conclusao. Uma tarefa que entra nela ganha o
// botao "Finalizar" (arquiva em cards_finalizados e sai do quadro). Nada some
// sozinho por tempo.
function colunaFinal() {
  return COLUNAS.length ? COLUNAS[COLUNAS.length - 1].id : "finalizado";
}

/* --------------------------------------------------------------------------
   2. Estado local (espelho do Firestore, alimentado pelo onSnapshot)
   -------------------------------------------------------------------------- */

let cards = [];                                  // [{id, titulo, coluna, ...}]
let editando = { colunaId: null, cardId: null }; // alvo do modal
let arrastando = null;                           // id do card em drag
let filtroDepartamento = "";   // departamento de trabalho (sempre um)
let filtroResponsavel = "";    // e-mail do responsavel filtrado ("" = todos)
// Filtros pedidos pela URL (link do Levantamento). Cada um e aplicado quando o
// dado que ele precisa chega (departamentos, pessoas, card) e depois zerado.
let pedidoUrl = { departamento: "", responsavel: "", cardId: "" };
let unsubCards = null;          // cancela a assinatura dos cards do depto atual
let departamentoAssinado = null;
let usuario = null;   // { user, email, permissao } - preenchido no boot

// Identificacao usada nos registros de auditoria.
function quemSouEu() {
  return usuario ? { email: usuario.email, nome: nomeDoEmail(usuario.email) } : null;
}

// Traduz o id de uma lista para o nome que aparece na tela.
function nomeDaLista(colunaId) {
  const col = COLUNAS.find((c) => c.id === colunaId);
  return col ? col.nome : colunaId;
}
let PESSOAS = [];     // nomes sugeridos no campo "Responsavel"

const cardsRef = collection(db, COLECAO_CARDS);

/* --------------------------------------------------------------------------
   3. Atalhos de DOM
   -------------------------------------------------------------------------- */

const $ = (id) => document.getElementById(id);

const groupsEl   = $("groups");
const statusEl   = $("statusLine");
const liveBadge  = $("liveBadge");
const liveText   = $("liveText");
const overlay    = $("overlay");

const filtroSel  = $("filtroDepartamento");
const filtroRespSel = $("filtroResponsavel");
const erroModal  = $("modalError");

/* --------------------------------------------------------------------------
   4. Utilidades
   -------------------------------------------------------------------------- */

function setStatus(msg, isErro = false) {
  statusEl.textContent = msg;
  statusEl.classList.toggle("error", !!isErro);
}

function setLive(ligado, texto) {
  liveBadge.classList.toggle("on", ligado);
  liveBadge.classList.toggle("off", !ligado);
  liveText.textContent = texto;
}

function escapeHtml(str) {
  // Escapa tambem " e ' de proposito. O truque textContent->innerHTML escapa
  // so < > & - o suficiente para TEXTO, mas NAO para dentro de um atributo
  // (title="...", value="...", data-x="..."). Como varios desses atributos
  // recebem dado do usuario, uma aspa nao escapada quebra o atributo e injeta
  // um manipulador de evento (XSS armazenado). Escapar as aspas fecha isso.
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function iniciais(nome) {
  if (!nome || !nome.trim()) return "?";
  const partes = nome.trim().split(/\s+/);
  return (partes[0][0] + (partes[1] ? partes[1][0] : "")).toUpperCase();
}

// criadoEm chega como Timestamp do Firestore; durante a escrita otimista
// (antes do servidor confirmar) usamos a estimativa local - ver data({serverTimestamps}).
function formatarData(ts) {
  if (!ts || typeof ts.toDate !== "function") return "";
  const d = ts.toDate();
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
}

// O dono e um e-mail. Tarefas criadas antes do login guardaram texto livre
// ("anonimo", um nome digitado) - isso nao identifica ninguem, entao vale como
// "sem dono".
function temDonoReal(card) {
  return !!card && typeof card.criadoPor === "string" && card.criadoPor.includes("@");
}

// Quem pode ALTERAR uma tarefa (editar campos, mover de lista, mudar o estado
// de uma etapa e excluir). Mesma regra para todas essas acoes:
//   . o dono (quem criou)
//   . o responsavel (quem executa)
//   . qualquer administrador
//   . qualquer pessoa, quando a tarefa nao tem dono registrado - senao as
//     criadas antes do login ficariam impossiveis de mexer
function podeAlterar(card) {
  if (!card || !usuario) return false;
  if (usuario.permissao.admin) return true;
  if (ehSupervisorDoDepto(card.departamento)) return true;
  if (!temDonoReal(card)) return true;
  if (card.criadoPor === usuario.email) return true;
  return ehOResponsavel(card);
}

// Supervisor do departamento da tarefa: pode mexer em qualquer tarefa dele,
// mesmo sem ser dono nem responsavel. Espelha a regra do Firestore.
function ehSupervisorDoDepto(dep) {
  if (!usuario || !usuario.permissao.supervisor) return false;
  const deps = usuario.permissao.departamentos || [];
  return !!dep && deps.includes(dep);
}

// Usuario comum pode "pegar para si" uma tarefa SEM responsavel do departamento
// dele. Admin/supervisor atribuem direto pelo campo, entao nao precisam disso.
function podePegar(card) {
  if (!soVeProprias() || !card || card.responsavelEmail) return false;
  return (usuario.permissao.departamentos || []).includes(card.departamento || "");
}

// E-mail do responsavel, a partir do nome escolhido (so cadastrados tem e-mail).
// Gravado no card alem do nome, para o Firestore conseguir checar permissao -
// no servidor so existe o e-mail do token, nunca o "nome".
function emailDoResponsavel(nome) {
  const n = (nome || "").trim().toLowerCase();
  if (!n) return "";
  const pessoa = PESSOAS.find((x) => x.nome.toLowerCase() === n && x.email.includes("@"));
  return pessoa ? pessoa.email.toLowerCase() : "";
}

// Comparacao por e-mail quando o card tem responsavelEmail (exato); cai para o
// nome so em cards antigos, criados antes deste campo existir.
function ehOResponsavel(card) {
  if (!usuario) return false;
  if (card.responsavelEmail) return card.responsavelEmail === usuario.email;
  const resp = (card.responsavel || "").trim().toLowerCase();
  return !!resp && resp === nomeDoEmail(usuario.email).toLowerCase();
}

function cardPorId(id) {
  return cards.find((c) => c.id === id) || null;
}

/* ---- Retencao das tarefas finalizadas ---------------------------------- */

// Momento em que a tarefa entrou em "Finalizado". Cards antigos, criados antes
// deste campo existir, caem no atualizadoEm - que para uma tarefa concluida e,
// na pratica, quando ela foi movida para la.
function finalizadaEm(card) {
  const ts = card.finalizadoEm || card.atualizadoEm;
  return ts && typeof ts.toDate === "function" ? ts.toDate() : null;
}


// Cards de uma coluna, sempre na mesma ordem: os mais perto de vencer no topo,
// os folgados abaixo, e os SEM data de termino sempre por ultimo. Nao existe
// ordem manual - a posicao e consequencia do prazo, e se reorganiza sozinha
// quando alguem edita uma data ou o dia vira.
// A coluna (id) existe no fluxo do departamento atual?
function colunaConhecida(id) {
  return COLUNAS.some((c) => c.id === id);
}

function cardsDaColuna(colunaId) {
  const col = { id: colunaId };
  // A primeira coluna tambem recolhe os orfaos: cards cuja coluna salva nao
  // existe mais neste fluxo (ex.: a lista foi apagada ou o departamento trocou
  // de fluxo). Assim nenhum card some do quadro, e o dado no servidor fica
  // intacto - e so posicionamento visual ate alguem mover o card.
  const ehPrimeira = COLUNAS.length > 0 && COLUNAS[0].id === colunaId;
  return cards
    .filter((c) =>
      c.coluna === colunaId || (ehPrimeira && !colunaConhecida(c.coluna))
    )
    .sort((a, b) => {
      const pa = progressoPrazo(a, col);
      const pb = progressoPrazo(b, col);

      // Sem data de termino: vai para o fim da coluna, mais antigas primeiro.
      if (pa === null && pb === null) return porCriacao(a, b);
      if (pa === null) return 1;
      if (pb === null) return -1;

      if (pb !== pa) return pb - pa;                  // maior urgencia no topo
      if (a.fimPrevisto !== b.fimPrevisto) {          // empate: data mais proxima
        return a.fimPrevisto < b.fimPrevisto ? -1 : 1;
      }
      return porCriacao(a, b);
    });
}

// criadoEm pode ser null no instante entre criar o card e o servidor confirmar;
// nesse caso o card fica no fim, onde acabou de nascer.
function porCriacao(a, b) {
  const ta = a.criadoEm?.toMillis?.() ?? Infinity;
  const tb = b.criadoEm?.toMillis?.() ?? Infinity;
  return ta - tb;
}

// Usuario comum (nem admin, nem supervisor, nem "ve tudo"): so enxerga as
// tarefas em que ele e o responsavel - nunca as de outras pessoas do grupo.
function soVeProprias() {
  return !!(usuario && !usuario.permissao.admin
    && !usuario.permissao.supervisor && !usuario.permissao.veTudo);
}

function cardsVisiveis(colunaId) {
  // O quadro trabalha sempre dentro de um departamento, entao o recorte por
  // departamento ja esta garantido pela lista do seletor. O filtro de
  // responsavel afina ainda mais (para o usuario comum ele fica travado nele).
  return cardsDaColuna(colunaId).filter((c) => {
    if ((c.departamento || "") !== filtroDepartamento) return false;
    // Ao filtrar por um responsavel, as tarefas SEM responsavel continuam
    // aparecendo - elas sao o "pool" visivel a todos do departamento.
    if (filtroResponsavel) {
      const resp = c.responsavelEmail || "";
      if (resp !== filtroResponsavel && resp !== "") return false;
    }
    return true;
  });
}

// "marcos.centrone@vrbelohorizonte.com.br" -> "Marcos Centrone"
function nomeDoEmail(email) {
  return (email || "")
    .split("@")[0]
    .split(/[._-]+/)
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join(" ");
}


/* --------------------------------------------------------------------------
   5. Leitura em tempo real (onSnapshot)
   -------------------------------------------------------------------------- */

let t0Conexao = 0;
let primeiroSnapshotServidor = false;
let cardsDesenhados = false;   // ja houve um render com os cards do depto atual

// Redesenho agrupado: varios snapshots seguidos viram UM render no proximo
// quadro de animacao. Com a aba oculta (ex.: voce esta no Meet), nao desenha
// nada - so marca como pendente e desenha uma vez ao voltar para a aba.
let renderAgendado = false;
let renderPendenteOculto = false;

function agendarRender() {
  if (document.hidden) { renderPendenteOculto = true; return; }
  if (renderAgendado) return;
  renderAgendado = true;
  requestAnimationFrame(() => {
    renderAgendado = false;
    render();
  });
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && renderPendenteOculto) {
    renderPendenteOculto = false;
    agendarRender();
  }
});

function escutarQuadro() {
  // (Re)assina os cards SO do departamento atual. A regra do Firestore so
  // libera a leitura quando a query pede um departamento permitido - entao
  // nao da mais para assinar a colecao inteira. Trocar de departamento
  // cancela a assinatura anterior e abre outra.
  if (unsubCards) { unsubCards(); unsubCards = null; }
  departamentoAssinado = filtroDepartamento;
  primeiroSnapshotServidor = false;
  cardsDesenhados = false;

  if (!filtroDepartamento) {
    cards = [];
    render();
    return;
  }

  setStatus("Carregando quadro…");
  setLive(false, "conectando…");
  t0Conexao = performance.now();

  // Rede corporativa costuma levar alguns segundos para abrir o canal de tempo
  // real. So depois de 20s sem nenhuma resposta do servidor o aviso aparece.
  setTimeout(() => {
    if (!primeiroSnapshotServidor) {
      setLive(false, "sem conexão");
      setStatus(
        "Sem resposta do servidor. Confira se o Firestore está criado no projeto " +
          "e se as regras permitem leitura (F12 → Console mostra o erro exato).",
        true
      );
    }
  }, 20000);

  // Sem orderBy no servidor de proposito: a ordenacao e feita no cliente por
  // urgencia (prazo de termino). Assim nao e preciso indice composto no Firestore.
  //
  // Usuario comum so pode LER as proprias tarefas (regra do Firestore): a
  // consulta ja pede responsavelEmail == o e-mail dele. Admin/supervisor leem o
  // departamento inteiro, e o filtro de responsavel deles e aplicado no cliente.
  const consulta = soVeProprias()
    ? query(cardsRef,
        where("departamento", "==", filtroDepartamento),
        where("responsavelEmail", "in", [usuario.email, ""]))
    : query(cardsRef, where("departamento", "==", filtroDepartamento));

  unsubCards = onSnapshot(
    consulta,
    // includeMetadataChanges: sem isto, quando os dados do servidor sao iguais
    // aos do cache o callback nao dispara de novo - e o indicador ficaria preso
    // em "sem conexao" mesmo com o quadro ja sincronizado.
    { includeMetadataChanges: true },
    (snap) => {
      // Mudanca SO de metadados (cache -> servidor, escrita confirmada): os
      // dados sao os mesmos, entao so o indicador e o status sao atualizados,
      // sem redesenhar o quadro. O includeMetadataChanges continua ligado so
      // para o indicador "ao vivo / sem conexao" funcionar.
      const soMetadados = cardsDesenhados && snap.docChanges().length === 0;

      if (!soMetadados) cards = snap.docs.map((d) => {
        // serverTimestamps:"estimate" evita criadoEm nulo no instante em que o
        // card acabou de ser criado e o servidor ainda nao confirmou.
        const dados = d.data({ serverTimestamps: "estimate" });
        return {
          id: d.id,
          titulo: dados.titulo || "",
          descricao: dados.descricao || "",
          coluna: dados.coluna || "",   // preserva o valor do servidor; orfaos sao tratados so na exibicao
          departamento: dados.departamento || "",
          responsavel: dados.responsavel || "",
          responsavelEmail: (dados.responsavelEmail || "").toLowerCase(),
          prioridade: PRIORIDADES.includes(dados.prioridade) ? dados.prioridade : "media",
          inicioPrevisto: typeof dados.inicioPrevisto === "string" ? dados.inicioPrevisto : "",
          fimPrevisto: typeof dados.fimPrevisto === "string" ? dados.fimPrevisto : "",
          finalizadoEm: dados.finalizadoEm || null,
          criadoPor: (dados.criadoPor || "").toLowerCase(),
          subtarefas: lerSubtarefas(dados),
          criadoEm: dados.criadoEm || null,
          atualizadoEm: dados.atualizadoEm || null,
          // Projeto do Levantamento ligado ("" = card sem projeto, como sempre).
          levantamentoId: typeof dados.levantamentoId === "string" ? dados.levantamentoId : "",
          // Pedido de transferencia pendente ("" = sem pedido, como sempre).
          transferenciaId: typeof dados.transferenciaId === "string" ? dados.transferenciaId : ""
        };
      });

      // fromCache = o snapshot veio do cache local, NAO do servidor. Acontece
      // no primeiro instante e sempre que a conexao cai. Sem distinguir isso o
      // quadro diria "ao vivo" mesmo estando desconectado.
      const doCache = snap.metadata.fromCache;
      const pendente = snap.metadata.hasPendingWrites;

      if (doCache) {
        setLive(false, "sem conexão");
      } else {
        if (!primeiroSnapshotServidor) {
          primeiroSnapshotServidor = true;
          console.info(
            `[kanban] conectado ao Firestore em ${Math.round(performance.now() - t0Conexao)}ms`
          );
        }
        setLive(true, pendente ? "salvando…" : "ao vivo");
      }

      const total = cards.length;
      const sufixo = AMBIENTE === "teste" ? " · ambiente de teste (projeto kanbanvr)" : "";
      setStatus(
        doCache
          ? `${total} ${total === 1 ? "tarefa" : "tarefas"} — dados locais, sincronizando com o servidor…`
          : `${total} ${total === 1 ? "tarefa" : "tarefas"} no quadro — atualização automática ativa${sufixo}`,
        doCache
      );

      if (soMetadados) return;
      cardsDesenhados = true;
      montarSugestoes();
      preencherSelectResponsavel();
      agendarRender();
    },
    (erro) => {
      console.error("[kanban] onSnapshot falhou:", erro);
      setLive(false, "offline");
      setStatus(
        `Não foi possível ler o quadro (${erro.code || erro.message}). ` +
          "Verifique as regras do Firestore e a conexão.",
        true
      );
    }
  );
}

// Sugestoes do campo "Responsavel": os e-mails cadastrados na area
// administrativa, convertidos em nome. Quem ainda nao foi cadastrado mas ja
// aparece como responsavel de alguma tarefa entra junto, para nao sumir da lista.
function escutarPessoas() {
  onSnapshot(
    collection(db, COLECAO_ACESSOS),
    (snap) => {
      PESSOAS = snap.docs
        .map((d) => {
          const dd = d.data();
          const email = (dd.email || d.id || "").toLowerCase();
          return {
            nome: nomeDoEmail(email),
            email,
            departamentos: Array.isArray(dd.departamentos) ? dd.departamentos : []
          };
        })
        .filter((p) => p.email.includes("@"));
      montarSugestoes();
      preencherSelectResponsavel();
    },
    (erro) => {
      // Sem permissao de leitura o campo simplesmente fica sem sugestoes.
      console.warn("[kanban] sem sugestões de responsável:", erro.code || erro);
      montarSugestoes();
      preencherSelectResponsavel();
    }
  );
}

// So quem esta cadastrado em kanban_acessos pode ser responsavel. A excecao e o
// nome que ja estava gravado na tarefa aberta: mantemos na lista para nao
// impedir a edicao dos outros campos de uma tarefa antiga.
function montarSugestoes(nomeAtual = "") {
  const lista = $("listaPessoas");
  if (!lista) return;

  // So sugere as pessoas que fazem parte do departamento escolhido no modal -
  // nao a lista inteira. Sem departamento definido, cai para todos (fallback).
  const dep = $("fDepartamento") ? $("fDepartamento").value : "";
  const fonte = dep
    ? PESSOAS.filter((p) => (p.departamentos || []).includes(dep))
    : PESSOAS;

  const vistos = new Map();
  fonte.forEach((p) => vistos.set(p.nome.toLowerCase(), p));

  const atual = (nomeAtual || "").trim();
  if (atual && !vistos.has(atual.toLowerCase())) {
    vistos.set(atual.toLowerCase(), { nome: atual, email: "(não cadastrado)" });
  }

  lista.innerHTML = Array.from(vistos.values())
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))
    .map((p) => `<option value="${escapeHtml(p.nome)}">${escapeHtml(p.email)}</option>`)
    .join("");
}

// Nome aceito? Vazio conta como "sem responsavel". Se a lista de cadastrados
// nao carregou (falha de leitura), nao bloqueamos - seria travar o quadro por
// um problema de permissao.
function responsavelValido(nome, nomeOriginal = "") {
  const v = (nome || "").trim().toLowerCase();
  if (!v) return true;
  if (!PESSOAS.length) return true;
  if (v === (nomeOriginal || "").trim().toLowerCase()) return true;
  return PESSOAS.some((p) => p.nome.toLowerCase() === v);
}

// Re-assina os cards so quando o departamento de trabalho muda (evita
// reabrir a assinatura a cada snapshot de departamento).
function reassinarCardsSeMudou() {
  if (filtroDepartamento !== departamentoAssinado) escutarQuadro();
}

function escutarDepartamentos() {
  onSnapshot(
    collection(db, COLECAO_DEPARTAMENTOS),
    (snap) => {
      DEPARTAMENTOS_FULL = snap.docs
        .map((d) => ({
          id: d.id,
          nome: (d.data().nome || "").trim(),
          colunas: lerColunas(d.data()),
          subtarefasPadrao: lerPadroes(d.data())
        }))
        .filter((d) => d.nome)
        .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));

      DEPARTAMENTOS = DEPARTAMENTOS_FULL.map((d) => d.nome);

      const modalAtual = $("fDepartamento").value;
      preencherSelectsDepartamento();
      if (DEPARTAMENTOS.includes(modalAtual)) $("fDepartamento").value = modalAtual;

      lembrarDepartamento();
      reassinarCardsSeMudou();
      agendarRender();
    },
    (erro) => {
      console.error("[kanban] falha ao ler departamentos:", erro);
      if (erro.code === "permission-denied") {
        setStatus(
          "Sem permissao para ler os departamentos. Publique o conteudo de " +
            "firestore.rules no Firebase Console (Firestore -> Regras).",
          true
        );
      }
    }
  );
}

// O departamento escolhido fica guardado neste navegador, para o quadro abrir
// no mesmo lugar da ultima vez.
const CHAVE_DEP = "kanban-departamento";

function lembrarDepartamento() {
  try {
    if (filtroDepartamento) localStorage.setItem(CHAVE_DEP, filtroDepartamento);
  } catch (e) { /* localStorage bloqueado */ }
}

function recuperarDepartamento() {
  try {
    filtroDepartamento = localStorage.getItem(CHAVE_DEP) || "";
  } catch (e) { /* ignora */ }
}

/* --------------------------------------------------------------------------
   6. Render
   -------------------------------------------------------------------------- */

function render() {
  groupsEl.innerHTML = "";

  if (!filtroDepartamento) {
    groupsEl.innerHTML =
      '<p class="aviso-sem-dep">Escolha um departamento no topo para ver o quadro dele.</p>';
    return;
  }

  // Uma coluna por lista, na ordem cadastrada para o departamento.
  COLUNAS.forEach((col) => {
    const gDiv = document.createElement("div");
    gDiv.className = "group";

    const colsDiv = document.createElement("div");
    colsDiv.className = "group-cols";
    colsDiv.appendChild(renderColuna(col));

    gDiv.appendChild(colsDiv);
    groupsEl.appendChild(gDiv);
  });
  destacarCardPedido();
}

// Card pedido pela URL: rola ate ele e destaca por 2 s (uma vez so).
function destacarCardPedido() {
  if (!pedidoUrl.cardId || pedidoUrl.departamento) return;
  const el = groupsEl.querySelector(`[data-id="${CSS.escape(pedidoUrl.cardId)}"]`);
  if (!el) return;
  pedidoUrl.cardId = "";
  el.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
  el.classList.add("destaque");
  setTimeout(() => el.classList.remove("destaque"), 2000);
}

function renderColuna(col) {
  const colDiv = document.createElement("div");
  colDiv.className = "column";
  colDiv.dataset.colId = col.id;

  const visiveis = cardsVisiveis(col.id);

  const header = document.createElement("div");
  header.className = "col-header";
  header.innerHTML =
    `<button class="add-btn" title="Nova tarefa em ${escapeHtml(col.titulo)}" aria-label="Nova tarefa em ${escapeHtml(col.titulo)}">+</button>` +
    `<span class="col-title">${escapeHtml(col.titulo)}</span>` +
    `<span class="col-count">${visiveis.length}</span>`;
  header.querySelector(".add-btn").onclick = () => abrirModal(col.id, null);
  colDiv.appendChild(header);

  const list = document.createElement("div");
  list.className = "card-list";
  list.dataset.colId = col.id;

  if (!visiveis.length) {
    const vazio = document.createElement("div");
    vazio.className = "col-empty";
    vazio.textContent = filtroDepartamento ? "nada neste filtro" : "sem tarefas";
    list.appendChild(vazio);
  } else {
    visiveis.forEach((card) => list.appendChild(renderCard(col, card)));
  }

  colDiv.appendChild(list);

  // --- alvo de drop -------------------------------------------------------
  colDiv.addEventListener("dragover", (e) => {
    if (!arrastando) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    colDiv.classList.add("drop-hover");
  });
  colDiv.addEventListener("dragleave", (e) => {
    if (!colDiv.contains(e.relatedTarget)) colDiv.classList.remove("drop-hover");
  });
  colDiv.addEventListener("drop", async (e) => {
    e.preventDefault();
    colDiv.classList.remove("drop-hover");
    const cardId = arrastando || e.dataTransfer.getData("text/plain");
    arrastando = null;
    if (!cardId) return;
    await soltarCard(cardId, col.id);
  });

  return colDiv;
}

function renderCard(col, card) {
  const alteravel = podeAlterar(card);

  const div = document.createElement("div");
  div.className = "task-card p-" + card.prioridade + (alteravel ? "" : " so-leitura");
  div.draggable = alteravel;              // so arrasta quem pode alterar
  div.dataset.id = card.id;

  const indiceCol = COLUNAS.findIndex((c) => c.id === col.id);

  div.innerHTML = `
    ${renderBolinha(card, col)}
    <div class="task-title">${escapeHtml(card.titulo)}</div>
    ${card.descricao ? `<div class="task-desc">${escapeHtml(card.descricao)}</div>` : ""}
    ${card.departamento || card.levantamentoId || card.transferenciaId
      ? `<div class="task-tags${card.levantamentoId ? " com-lev" : ""}">${card.departamento ? `<span class="tag-dept">${escapeHtml(card.departamento)}</span>` : ""}${card.levantamentoId
          ? `<a class="tag-lev" href="levantamento/projeto.html?id=${encodeURIComponent(card.levantamentoId)}" draggable="false" title="Abrir o projeto no Levantamento">Levantamento</a>`
          : ""}${card.transferenciaId
          ? `<span class="tag-transf" title="Pedido de transferência aguardando o colega aceitar">aguardando aceite</span>`
          : ""}</div>`
      : ""}
    ${renderDatas(card, col)}
    ${renderRetencao(card, col)}
    ${renderSubtarefas(card, col)}
    <div class="task-meta">
      <div class="meta-left">
        <div class="avatar ${card.responsavel ? "" : "vazio"}" title="${escapeHtml(card.responsavel || "sem responsável")}">${escapeHtml(iniciais(card.responsavel))}</div>
        <span class="meta-date">${escapeHtml(formatarData(card.criadoEm))}</span>
      </div>
      <div class="task-buttons">
        <button class="icon-btn" data-action="left" title="Mover para trás" ${(!alteravel || indiceCol === 0) ? "disabled" : ""}>←</button>
        <button class="icon-btn" data-action="edit" title="${alteravel ? "Editar" : "Ver"}">${alteravel ? "✎" : "🔍"}</button>
        <button class="icon-btn" data-action="right" title="Mover para frente" ${(!alteravel || indiceCol === COLUNAS.length - 1) ? "disabled" : ""}>→</button>
      </div>
    </div>
  `;

  if (alteravel) {
    div.querySelectorAll(".sub").forEach((li) => {
      li.addEventListener("click", (e) => {
        e.stopPropagation();
        avancarSubtarefa(card.id, li.dataset.sub);
      });
    });
  }

  div.addEventListener("dragstart", (e) => {
    arrastando = card.id;
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", card.id);
    div.classList.add("dragging");
  });
  div.addEventListener("dragend", () => {
    arrastando = null;
    div.classList.remove("dragging");
  });

  const linkLev = div.querySelector(".tag-lev");
  if (linkLev) linkLev.addEventListener("click", (e) => e.stopPropagation());

  div.querySelector('[data-action="edit"]').onclick = () => abrirModal(col.id, card.id);
  div.querySelector('[data-action="left"]').onclick  = () => moverColunaVizinha(card.id, -1);
  div.querySelector('[data-action="right"]').onclick = () => moverColunaVizinha(card.id, 1);

  return div;
}

// Repassa para o modulo de cronograma, informando se a coluna e a de
// conclusao (onde nao ha mais prazo a cobrar).
function progressoPrazo(card, col) {
  return progressoPrazoBase(card, col.id === colunaFinal());
}

// Bolinha no canto superior direito. A cor percorre o circulo HSL de 120 (verde)
// ate 0 (vermelho), passando por 60 (amarelo) na metade do prazo.
function renderBolinha(card, col) {
  // Todas as etapas concluidas: bolinha verde e sem contagem de prazo.
  if (progresso(card.subtarefas || []).completo) {
    return `<span class="task-dot" style="background:var(--live-green)" title="Todas as etapas concluídas"></span>`;
  }
  const p = progressoPrazo(card, col);
  if (p === null) return "";

  const cor = corDoPrazo(p);

  const fim = new Date(card.fimPrevisto + "T00:00:00");
  const hoje = new Date(hojeISO() + "T00:00:00");
  const dias = Math.round((fim - hoje) / MS_POR_DIA);

  let texto;
  if (dias < 0) texto = `Atrasada ${-dias} ${dias === -1 ? "dia" : "dias"} (previsto ${formatarDataISO(card.fimPrevisto)})`;
  else if (dias === 0) texto = `Termina hoje (${formatarDataISO(card.fimPrevisto)})`;
  else texto = `Faltam ${dias} ${dias === 1 ? "dia" : "dias"} para ${formatarDataISO(card.fimPrevisto)}`;

  return `<span class="task-dot" style="background:${cor}" title="${escapeHtml(texto)}"></span>`;
}

// Repassa para o modulo de cronograma (ver coresDasSubtarefas la).
function coresDasSubtarefas(card, col) {
  return coresDasSubtarefasBase(card, col.id === colunaFinal());
}

// Etapas da tarefa. Cada uma mostra o estado e avanca no clique:
// a fazer -> fazendo -> feito -> a fazer.
function renderSubtarefas(card, col) {
  const subs = card.subtarefas || [];
  if (!subs.length) return "";

  const { feitas, total, completo } = progresso(subs);
  const cores = coresDasSubtarefas(card, col);

  const janelas = janelasDasSubtarefas(card);

  const itens = subs
    .map((sub, i) => {
      const info = ESTADO_INFO[sub.estado] || ESTADO_INFO.pendente;
      const cor = cores.get(sub.id);
      const estilo = cor ? ` style="--cor-sub:${cor}"` : "";
      const coment = (sub.comentario || "").trim();
      const dica = tituloSubtarefa(sub, janelas.get(sub.id)) + (coment ? ` · 💬 ${coment}` : "");
      return `<li class="sub ${sub.estado}${cor ? " colorida" : ""}" data-sub="${escapeHtml(sub.id)}"
                  title="${escapeHtml(dica)}"${estilo}>
        <span class="sub-icone">${info.icone}</span>
        <span class="sub-num">1-${i + 1}</span>
        <span class="sub-nome">${escapeHtml(sub.nome)}</span>
        ${coment ? '<span class="sub-coment-flag">&#128172;</span>' : ""}
      </li>`;
    })
    .join("");

  return `<div class="task-subs${completo ? " completo" : ""}">
    <div class="subs-topo">
      <span>Subtarefas</span>
      <span class="subs-contagem">${feitas}/${total}</span>
    </div>
    <ul class="subs-lista">${itens}</ul>
  </div>`;
}

// Avanca o estado de uma etapa direto no card, sem abrir o modal.
async function avancarSubtarefa(cardId, subId) {
  const card = cardPorId(cardId);
  if (!card || !podeAlterar(card)) return;

  const anterior = (card.subtarefas || []).find((s) => s.id === subId);
  if (!anterior) return;

  const novas = (card.subtarefas || []).map((s) =>
    s.id === subId ? { ...s, estado: proximoEstado(s.estado) } : s
  );
  const depois = novas.find((s) => s.id === subId);

  try {
    await updateDoc(doc(db, COLECAO_CARDS, cardId), {
      subtarefas: novas,
      atualizadoEm: serverTimestamp()
    });
    registrarEstadoSubtarefa(card, anterior, anterior.estado, depois.estado, quemSouEu());
  } catch (e) {
    console.error("[kanban] falha ao atualizar subtarefa:", e);
    setStatus("Nao foi possivel atualizar a etapa.", true);
  }
}

// Faixa "inicio -> termino" do card. Fica vermelha se o termino previsto ja
// passou e a tarefa ainda nao esta em Finalizado; laranja se vence hoje.
function renderDatas(card, col) {
  if (!card.inicioPrevisto && !card.fimPrevisto) return "";

  const hoje = hojeISO();
  const finalizada = col.id === "finalizado";
  let classe = "";
  let titulo = "Projeção: início → término";

  if (!finalizada && card.fimPrevisto) {
    if (card.fimPrevisto < hoje) { classe = " atrasada"; titulo = "Término previsto já passou"; }
    else if (card.fimPrevisto === hoje) { classe = " hoje"; titulo = "Término previsto para hoje"; }
  }

  const ini = card.inicioPrevisto ? formatarDataISO(card.inicioPrevisto) : "—";
  const fim = card.fimPrevisto ? formatarDataISO(card.fimPrevisto) : "—";

  return `<div class="task-dates${classe}" title="${titulo}">
    <span>📅</span><span>${escapeHtml(ini)}</span><span class="arrow">→</span><span>${escapeHtml(fim)}</span>
  </div>`;
}

// Na ultima coluna, mostra desde quando a tarefa esta no quadro final (a data
// em que ela foi colocada la). Nao ha mais remocao automatica por tempo: a
// tarefa sai do quadro quando alguem clica em "Finalizar".
function renderRetencao(card, col) {
  if (col.id !== colunaFinal()) return "";
  const d = finalizadaEm(card);
  if (!d) return "";
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const txt = `${dd}/${mm}/${d.getFullYear()}`;
  return `<div class="task-retencao" title="No último quadro desde ${txt}">
    <span>🏁</span><span>no quadro final desde ${txt}</span>
  </div>`;
}

/* --------------------------------------------------------------------------
   7. Movimentacao (drag & drop e setas)
   -------------------------------------------------------------------------- */

// Marca/limpa o inicio da contagem de retencao ao entrar ou sair de "Finalizado".
function carimboFinalizacao(colunaAntes, colunaDepois) {
  if (colunaDepois === colunaFinal() && colunaAntes !== colunaFinal()) {
    return { finalizadoEm: serverTimestamp() };
  }
  if (colunaAntes === colunaFinal() && colunaDepois !== colunaFinal()) {
    return { finalizadoEm: null }; // reaberta: a contagem zera
  }
  return {};
}

// Soltar um card so muda a COLUNA. A posicao dentro dela e sempre calculada
// pelo prazo de termino (ver cardsDaColuna), entao nao ha ordem manual para
// gravar nem posicao de insercao para descobrir.
async function soltarCard(cardId, colunaDestino) {
  const card = cardPorId(cardId);
  if (!card || card.coluna === colunaDestino) return;
  if (!podeAlterar(card)) {
    setStatus("Só o dono, o responsável ou um administrador pode mover esta tarefa.", true);
    return;
  }

  try {
    await updateDoc(doc(db, COLECAO_CARDS, cardId), {
      coluna: colunaDestino,
      atualizadoEm: serverTimestamp(),
      ...carimboFinalizacao(card.coluna, colunaDestino)
    });
    registrarMovimento(card, nomeDaLista(card.coluna), nomeDaLista(colunaDestino), quemSouEu());
  } catch (e) {
    console.error("[kanban] falha ao mover card:", e);
    setStatus("Não foi possível mover a tarefa. Tente de novo.", true);
  }
}

async function moverColunaVizinha(cardId, direcao) {
  const card = cardPorId(cardId);
  if (!card || !podeAlterar(card)) return;

  const idx = COLUNAS.findIndex((c) => c.id === card.coluna);
  const destino = COLUNAS[idx + direcao];
  if (!destino) return;

  try {
    await updateDoc(doc(db, COLECAO_CARDS, cardId), {
      coluna: destino.id,
      atualizadoEm: serverTimestamp(),
      ...carimboFinalizacao(card.coluna, destino.id)
    });
    registrarMovimento(card, nomeDaLista(card.coluna), nomeDaLista(destino.id), quemSouEu());
  } catch (e) {
    console.error("[kanban] falha ao mover card:", e);
    setStatus("Não foi possível mover a tarefa. Tente de novo.", true);
  }
}

/* --------------------------------------------------------------------------
   8. Modal + CRUD
   -------------------------------------------------------------------------- */

function departamentosDisponiveis() {
  if (!usuario || usuario.permissao.veTudo) return DEPARTAMENTOS;
  return DEPARTAMENTOS.filter((d) => usuario.permissao.departamentos.includes(d));
}

// Pessoas que podem aparecer como responsavel num departamento: os cadastrados
// nele (kanban_acessos) mais quem ja figura como responsavel nas tarefas
// carregadas desse departamento.
function pessoasDoDepartamento(dep) {
  const mapa = new Map(); // email -> nome
  if (!dep) return [];
  PESSOAS.forEach((p) => {
    if ((p.departamentos || []).includes(dep)) mapa.set(p.email, p.nome);
  });
  cards.forEach((c) => {
    if ((c.departamento || "") === dep && c.responsavelEmail && !mapa.has(c.responsavelEmail)) {
      mapa.set(c.responsavelEmail, c.responsavel || nomeDoEmail(c.responsavelEmail));
    }
  });
  return Array.from(mapa, ([email, nome]) => ({ email, nome }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

// Preenche o seletor de Responsavel conforme o papel:
//   . usuario comum    -> travado nele mesmo (so ve as proprias tarefas)
//   . admin/supervisor -> "Todos" + as pessoas do departamento selecionado
function preencherSelectResponsavel() {
  if (!filtroRespSel) return;

  if (soVeProprias()) {
    // Usuario comum: ve as proprias + as sem responsavel (o servidor ja traz
    // exatamente isso). O seletor fica so informativo.
    filtroResponsavel = "";
    filtroRespSel.innerHTML = '<option value="">Minhas e sem responsável</option>';
    filtroRespSel.value = "";
    filtroRespSel.disabled = true;
    return;
  }

  filtroRespSel.disabled = false;
  const pessoas = pessoasDoDepartamento(filtroDepartamento);
  filtroRespSel.innerHTML = '<option value="">Todos</option>' +
    pessoas.map((p) => `<option value="${escapeHtml(p.email)}">${escapeHtml(p.nome)}</option>`).join("");

  // Responsavel pedido pela URL: vale depois do departamento, quando a pessoa
  // aparece na lista dele.
  if (pedidoUrl.responsavel && !pedidoUrl.departamento
      && pessoas.some((p) => p.email === pedidoUrl.responsavel)) {
    filtroResponsavel = pedidoUrl.responsavel;
    pedidoUrl.responsavel = "";
    agendarRender();
  }

  // Mantem a selecao se o responsavel ainda existe na lista; senao, "Todos".
  if (filtroResponsavel && pessoas.some((p) => p.email === filtroResponsavel)) {
    filtroRespSel.value = filtroResponsavel;
  } else {
    filtroResponsavel = "";
    filtroRespSel.value = "";
  }
}

// O seletor do topo escolhe o departamento de trabalho - nao existe "Todos",
// porque cada departamento tem seu proprio fluxo de listas.
function preencherSelectsDepartamento() {
  const lista = departamentosDisponiveis();

  filtroSel.innerHTML = lista.length
    ? lista.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join("")
    : '<option value="">— nenhum departamento —</option>';

  // Departamento pedido pela URL, se a pessoa o tiver.
  if (pedidoUrl.departamento && lista.includes(pedidoUrl.departamento)) {
    filtroDepartamento = pedidoUrl.departamento;
    pedidoUrl.departamento = "";
    lembrarDepartamento();
  }

  // mantem o que ja estava escolhido; senao, o primeiro da lista
  if (lista.includes(filtroDepartamento)) filtroSel.value = filtroDepartamento;
  else filtroDepartamento = filtroSel.value = lista[0] || "";

  aplicarFluxoDoDepartamento();

  // No modal o departamento acompanha o quadro, mas pode ser trocado para
  // mover a tarefa para outro departamento.
  const selModal = $("fDepartamento");
  selModal.innerHTML = lista
    .map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`)
    .join("");
}

// Troca o conjunto de colunas conforme o departamento de trabalho.
function aplicarFluxoDoDepartamento() {
  const dep = DEPARTAMENTOS_FULL.find((d) => d.nome === filtroDepartamento);
  COLUNAS = colunasDe(dep).map((c) => ({ ...c, titulo: c.nome }));
}

// Deixa o modal em modo leitura (true) ou edicao (false): desabilita todos os
// campos e esconde Salvar + a caixa de adicionar etapa. O Cancelar fica ativo.
// Chamar DEPOIS de renderSubsModal(), para pegar tambem os campos das etapas.
function setModalSomenteLeitura(ro) {
  const modal = overlay.querySelector(".modal");
  modal.querySelectorAll("input, textarea, select").forEach((el) => { el.disabled = ro; });
  modal.querySelectorAll(".sub-estado, .sub-remover, .sub-mover, .sub-comentar").forEach((b) => { b.disabled = ro; });
  $("saveBtn").style.display = ro ? "none" : "";
  const addBox = $("addSubBox");
  if (addBox) addBox.style.display = ro ? "none" : "";
}

function abrirModal(colunaId, cardId) {
  editando = { colunaId, cardId };
  const ehEdicao = !!cardId;

  $("modalTitle").textContent = ehEdicao ? "Editar tarefa" : "Nova tarefa";
  erroModal.textContent = "";

  if (ehEdicao) {
    const card = cardPorId(cardId);
    if (!card) return; // card apagado por outra pessoa enquanto a tela estava aberta
    $("fTitle").value = card.titulo;
    $("fDesc").value = card.descricao || "";
    $("fDepartamento").value = card.departamento || "";
    $("fAssignee").value = card.responsavel || "";
    montarSugestoes(card.responsavel);
    $("fPriority").value = card.prioridade;
    $("fInicio").value = card.inicioPrevisto || "";
    $("fFim").value = card.fimPrevisto || "";
    subsRascunho = (card.subtarefas || []).map((x) => ({ ...x }));
    renderSubsModal();
    mostrarDono(card.criadoPor);

    // Dono, responsavel ou admin alteram tudo; os demais so visualizam.
    const alteravel = podeAlterar(card);
    setModalSomenteLeitura(!alteravel);
    // Card ligado a um projeto do Levantamento nao muda de departamento.
    if (card.levantamentoId) $("fDepartamento").disabled = true;
    $("modalTitle").textContent = alteravel ? "Editar tarefa" : "Ver tarefa (somente leitura)";
    configurarBotaoSaida(card, alteravel);
    configurarTransferenciaModal(card);
    $("hintDono").textContent = !alteravel
      ? "Você não pode alterar esta tarefa — só o dono, o responsável ou um administrador."
      : card.criadoPor === usuario.email
        ? "Você criou esta tarefa, então pode alterá-la e excluí-la."
        : ehOResponsavel(card)
          ? "Você é o responsável, então pode alterá-la e excluí-la."
          : "Você é administrador, então pode alterá-la e excluí-la.";
  } else {
    $("fTitle").value = "";
    $("fDesc").value = "";
    $("fDepartamento").value = filtroDepartamento || "";
    $("fAssignee").value = usuario ? nomeDoEmail(usuario.email) : "";
    montarSugestoes();
    $("fPriority").value = "media";
    $("fInicio").value = "";
    $("fFim").value = "";
    // tarefa nova ja nasce com o roteiro padrao do departamento
    const dep = DEPARTAMENTOS_FULL.find((d) => d.nome === filtroDepartamento);
    subsRascunho = subtarefasIniciais(dep ? dep.subtarefasPadrao : []);
    renderSubsModal();
    mostrarDono(usuario ? usuario.email : "");
    setModalSomenteLeitura(false);
    $("deleteBtn").style.display = "none";
    const fb = $("fFinalizadoBox");
    if (fb) fb.style.display = "none";
    configurarTransferenciaModal(null);
    $("hintDono").textContent = "Quem cria a tarefa é o dono e pode alterá-la e excluí-la depois.";
  }

  const cardAtual = cardId ? cardPorId(cardId) : null;
  configurarResponsavelModal(cardAtual, ehEdicao);

  overlay.classList.add("show");
  $("fTitle").focus();
}

// Ajusta o campo Responsavel e o botao "Pegar para mim" conforme o papel:
// o usuario comum nunca digita responsavel (nao pode atribuir a outra pessoa);
// em tarefa existente sem responsavel, ele ganha o botao para pegar para si.
function configurarResponsavelModal(card, ehEdicao) {
  const campo = $("fAssignee");
  const pegar = $("pegarBtn");
  const comum = soVeProprias();

  if (pegar) pegar.disabled = false;

  if (comum) {
    campo.disabled = true; // comum nunca digita responsavel
    $("hintResponsavel").textContent =
      "Você só pode pegar a tarefa para você. Supervisores e administradores atribuem a outras pessoas.";
    $("hintResponsavel").classList.remove("erro");
  }

  const mostrarPegar = comum && ehEdicao && !!card && podePegar(card);
  if (pegar) pegar.style.display = mostrarPegar ? "inline-flex" : "none";
}

// Usuario comum pega uma tarefa sem responsavel para si (grava direto).
async function pegarTarefaParaMim() {
  if (!usuario || !editando.cardId) return;
  const card = cardPorId(editando.cardId);
  if (!card || !podePegar(card)) return;

  const meuNome = nomeDoEmail(usuario.email);
  const pegar = $("pegarBtn");
  pegar.disabled = true;
  try {
    await updateDoc(doc(db, COLECAO_CARDS, editando.cardId), {
      responsavel: meuNome,
      responsavelEmail: usuario.email,
      atualizadoEm: serverTimestamp()
    });
    registrarEdicao(
      card,
      { ...card, responsavel: meuNome, responsavelEmail: usuario.email },
      quemSouEu(),
      nomeDaLista
    );
    fecharModal();
  } catch (e) {
    console.error("[kanban] falha ao pegar tarefa:", e);
    erroModal.textContent = "Não foi possível pegar a tarefa. Tente novamente.";
    pegar.disabled = false;
  }
}

// Na ultima coluna o botao de saida vira "Finalizar" (arquiva em
// cards_finalizados); nas demais ele "Exclui" (cancela -> cards_cancelados).
// Tambem mostra desde quando a tarefa esta no quadro final.
function configurarBotaoSaida(card, alteravel) {
  const btn = $("deleteBtn");
  const fb = $("fFinalizadoBox");
  const naFinal = card.coluna === colunaFinal();
  const d = naFinal ? finalizadaEm(card) : null;

  if (fb) {
    if (d) {
      const dd = String(d.getDate()).padStart(2, "0");
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      fb.textContent = `No último quadro desde ${dd}/${mm}/${d.getFullYear()}`;
      fb.style.display = "";
    } else {
      fb.style.display = "none";
    }
  }

  if (!alteravel) { btn.style.display = "none"; return; }
  btn.style.display = "inline";
  if (naFinal) {
    btn.textContent = "Finalizar tarefa";
    btn.dataset.acao = "finalizar";
    btn.classList.add("finalizar");
  } else {
    btn.textContent = "Excluir tarefa";
    btn.dataset.acao = "cancelar";
    btn.classList.remove("finalizar");
  }
}

// Mostra o dono pelo nome ("marcos.centrone@..." -> "Marcos Centrone").
function mostrarDono(email) {
  const el = $("fDono");
  if (!email || !email.includes("@")) {
    el.textContent = "— não registrado —";
    el.className = "campo-dono vazio";
    return;
  }
  const souEu = usuario && email === usuario.email;
  el.className = "campo-dono";
  el.innerHTML =
    `<span>${escapeHtml(nomeDoEmail(email))}</span>` +
    (souEu ? '<span class="voce">você</span>' : "");
  el.title = email;
}

/* ---- Subtarefas dentro do modal ----------------------------------------- */

// Rascunho: as etapas so vao para o Firestore quando a tarefa e salva.
let subsRascunho = [];

// Sugestoes para o campo "Nova etapa": as subtarefas-padrao do departamento da
// tarefa que ainda nao foram adicionadas. A pessoa pode escolher uma delas ou
// digitar uma etapa nova.
function montarSugestoesSub() {
  const lista = $("listaSubsPadrao");
  if (!lista) return;
  const depNome = $("fDepartamento") ? $("fDepartamento").value : "";
  const dep = DEPARTAMENTOS_FULL.find((d) => d.nome === depNome);
  const padroes = dep ? (dep.subtarefasPadrao || []) : [];
  const jaUsados = new Set(subsRascunho.map((s) => (s.nome || "").trim().toLowerCase()));

  lista.innerHTML = padroes
    .filter((n) => n && !jaUsados.has(n.trim().toLowerCase()))
    .map((n) => `<option value="${escapeHtml(n)}"></option>`)
    .join("");
}

function renderSubsModal() {
  const box = $("subsModal");
  const form = $("addSubBox");

  $("contaSubsModal").textContent = `${subsRascunho.length}/${MAX_SUBTAREFAS}`;
  form.style.display = subsRascunho.length >= MAX_SUBTAREFAS ? "none" : "flex";
  montarSugestoesSub();

  if (!subsRascunho.length) {
    box.innerHTML = '<p class="subs-vazio">Nenhuma etapa. Adicione abaixo, se precisar.</p>';
    return;
  }

  box.innerHTML = "";
  subsRascunho.forEach((sub, i) => {
    const info = ESTADO_INFO[sub.estado] || ESTADO_INFO.pendente;
    const temComent = !!(sub.comentario && sub.comentario.trim());

    const item = document.createElement("div");
    item.className = "sub-item";

    const linha = document.createElement("div");
    linha.className = "sub-linha " + sub.estado;
    linha.innerHTML = `
      <button type="button" class="sub-estado" title="${info.rotulo}">${info.icone}</button>
      <span class="sub-num">1-${i + 1}</span>
      <input class="sub-input" maxlength="40" value="${escapeHtml(sub.nome)}">
      <button type="button" class="sub-mover" data-dir="-1" title="Subir" ${i === 0 ? "disabled" : ""}>&#8593;</button>
      <button type="button" class="sub-mover" data-dir="1" title="Descer" ${i === subsRascunho.length - 1 ? "disabled" : ""}>&#8595;</button>
      <button type="button" class="sub-comentar${temComent ? " tem" : ""}" title="Comentário (até 100 caracteres)">&#128172;</button>
      <button type="button" class="sub-remover" title="Remover">&times;</button>
    `;

    const comentBox = document.createElement("div");
    comentBox.className = "sub-comentario";
    comentBox.style.display = temComent ? "flex" : "none";
    comentBox.innerHTML =
      `<input class="sub-coment-input" maxlength="100" placeholder="Comentário (até 100 caracteres)" value="${escapeHtml(sub.comentario || "")}">`;

    linha.querySelector(".sub-estado").onclick = () => {
      subsRascunho[i].estado = proximoEstado(subsRascunho[i].estado);
      renderSubsModal();
    };
    linha.querySelector(".sub-input").oninput = (e) => {
      subsRascunho[i].nome = e.target.value;
    };
    linha.querySelectorAll(".sub-mover").forEach((b) => {
      b.onclick = () => moverSubRascunho(i, Number(b.dataset.dir));
    });
    linha.querySelector(".sub-comentar").onclick = () => {
      const escondido = comentBox.style.display === "none";
      comentBox.style.display = escondido ? "flex" : "none";
      if (escondido) comentBox.querySelector("input").focus();
    };
    comentBox.querySelector("input").oninput = (e) => {
      subsRascunho[i].comentario = e.target.value.slice(0, 100);
      linha.querySelector(".sub-comentar").classList.toggle("tem", !!subsRascunho[i].comentario.trim());
    };
    linha.querySelector(".sub-remover").onclick = () => {
      subsRascunho.splice(i, 1);
      renderSubsModal();
    };

    item.appendChild(linha);
    item.appendChild(comentBox);
    box.appendChild(item);
  });
}

// Troca a etapa de posicao (subir/descer). Mesma permissao de editar a tarefa:
// quando o modal esta em leitura, os botoes ja ficam desabilitados.
function moverSubRascunho(i, dir) {
  const j = i + dir;
  if (j < 0 || j >= subsRascunho.length) return;
  const tmp = subsRascunho[i];
  subsRascunho[i] = subsRascunho[j];
  subsRascunho[j] = tmp;
  renderSubsModal();
}

function adicionarSubRascunho() {
  const campo = $("novaSubModal");
  const nome = campo.value.trim();
  if (!nome || subsRascunho.length >= MAX_SUBTAREFAS) return;

  subsRascunho.push({
    id: gerarIdSubtarefa(subsRascunho.map((s) => s.id)),
    nome,
    estado: "pendente"
  });
  campo.value = "";
  renderSubsModal();
}

$("addSub").onclick = adicionarSubRascunho;
$("novaSubModal").addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); adicionarSubRascunho(); }
});

function fecharModal() {
  overlay.classList.remove("show");
  overlayPassar.classList.remove("show");
  editando = { colunaId: null, cardId: null };
}

async function salvarTarefa() {
  // Blindagem: editar uma tarefa existente exige permissao. O modal ja entra
  // em modo leitura para quem nao pode, mas o atalho Ctrl+Enter chamaria esta
  // funcao mesmo assim - entao barramos aqui tambem.
  if (editando.cardId) {
    const atual = cardPorId(editando.cardId);
    if (atual && !podeAlterar(atual)) {
      erroModal.textContent = "Você não pode alterar esta tarefa.";
      return;
    }
  }

  const titulo = $("fTitle").value.trim();
  if (!titulo) {
    erroModal.textContent = "Informe um título para a tarefa.";
    $("fTitle").focus();
    return;
  }

  const responsavel = $("fAssignee").value.trim();
  const originalResp = editando.cardId ? (cardPorId(editando.cardId)?.responsavel || "") : "";
  if (!responsavelValido(responsavel, originalResp)) {
    erroModal.textContent =
      `"${responsavel}" não está cadastrado. Escolha alguém da lista — ` +
      "novos nomes são cadastrados na área administrativa.";
    $("fAssignee").focus();
    return;
  }

  const inicioPrevisto = $("fInicio").value; // "AAAA-MM-DD" ou ""
  const fimPrevisto = $("fFim").value;
  if (inicioPrevisto && fimPrevisto && fimPrevisto < inicioPrevisto) {
    erroModal.textContent = "O término previsto não pode ser antes do início.";
    $("fFim").focus();
    return;
  }

  const subtarefas = subsRascunho
    .map((x) => ({ ...x, nome: (x.nome || "").trim() }))
    .filter((x) => x.nome)
    .slice(0, MAX_SUBTAREFAS);

  const dados = {
    titulo,
    descricao: $("fDesc").value.trim(),
    departamento: $("fDepartamento").value,
    responsavel,
    responsavelEmail: emailDoResponsavel(responsavel),
    prioridade: $("fPriority").value,
    subtarefas,
    inicioPrevisto,
    fimPrevisto,
    atualizadoEm: serverTimestamp()
  };

  // Card ligado a um projeto do Levantamento: caminho proprio (o projeto vai
  // junto quando o responsavel muda). Card sem projeto segue abaixo, como sempre.
  const cardLigado = editando.cardId ? cardPorId(editando.cardId) : null;
  if (cardLigado && cardLigado.levantamentoId) {
    await salvarCardLigado(cardLigado, dados, subtarefas);
    return;
  }

  const btn = $("saveBtn");
  btn.disabled = true;

  try {
    if (editando.cardId) {
      // Fotografia de antes, para a auditoria comparar campo a campo.
      const antes = { ...cardPorId(editando.cardId) };
      // Card sem pedido: dadosCard === dados (como sempre).
      const dadosCard = manterResponsavelComPedido(antes, dados);
      if (precisaFecharPedido(antes, dadosCard)) {
        // Pedido aberto e responsavel/departamento trocado: o pedido fecha no
        // mesmo lote (uma escrita so no card, com transferenciaId "").
        const fecho = fechamentoJunto(antes);
        if (!fecho) { erroModal.textContent = MSG_PEDIDO_TRAVA; return; }
        await executarOps(db, comPedidoFechado(
          [{ tipo: "update", caminho: `${COLECAO_CARDS}/${editando.cardId}`, dados: dadosCard }],
          { pedidoId: antes.transferenciaId, cardId: antes.id, status: fecho.status, usuario: quemSouEu(), col: COL_KANBAN }
        ));
        registrarTransferencia(fecho.pedido, acaoDoFechamento(fecho.status), quemSouEu());
      } else {
        await updateDoc(doc(db, COLECAO_CARDS, editando.cardId), dadosCard);
      }
      registrarEdicao(
        antes,
        { ...antes, ...dadosCard, subtarefas },
        quemSouEu(),
        nomeDaLista
      );
    } else {
      const novo = {
        ...dados,
        coluna: editando.colunaId,
        criadoEm: serverTimestamp(),
        criadoPor: usuario ? usuario.email : ""
      };
      const ref = await addDoc(cardsRef, novo);
      registrarCriacao({ ...novo, id: ref.id }, quemSouEu());
    }
    fecharModal();
  } catch (e) {
    console.error("[kanban] falha ao salvar:", e);
    erroModal.textContent = "Erro ao salvar no Firestore. Verifique a conexão.";
  } finally {
    btn.disabled = false;
  }
}

// Campos do card copiados para a colecao de arquivo: dadosParaArquivo, em
// js/arquivo.js (compartilhado com o Levantamento).

// Move a tarefa de kanban_cards para uma colecao de arquivo, num lote atomico:
// ou grava o arquivo e apaga do quadro, ou nada acontece.
// Com pedido de transferencia aberto, o pedido fecha (cancelada) no mesmo lote.
async function arquivarTarefa(card, colecao, status) {
  if (card.transferenciaId) {
    await executarOps(db, comPedidoFechado([
      { tipo: "set", caminho: `${colecao}/${card.id}`, dados: {
        ...dadosParaArquivo(card),
        status,
        arquivadoEm: serverTimestamp(),
        arquivadoPor: usuario ? usuario.email : ""
      } },
      { tipo: "delete", caminho: `${COLECAO_CARDS}/${card.id}` }
    ], { pedidoId: card.transferenciaId, cardId: card.id, status: "cancelada", usuario: quemSouEu(), col: COL_KANBAN }));
    registrarTransferencia(pedidoDoCard(card), "cancelou_transf", quemSouEu());
    return;
  }
  const lote = writeBatch(db);
  lote.set(doc(db, colecao, card.id), {
    ...dadosParaArquivo(card),
    status,
    arquivadoEm: serverTimestamp(),
    arquivadoPor: usuario ? usuario.email : ""
  });
  lote.delete(doc(db, COLECAO_CARDS, card.id));
  await lote.commit();
}

async function finalizarTarefa() {
  const card = cardPorId(editando.cardId);
  if (!card) { fecharModal(); return; }
  if (!podeAlterar(card)) {
    erroModal.textContent = "Só o dono, o responsável, o supervisor ou um administrador pode finalizar esta tarefa.";
    return;
  }
  if (card.levantamentoId) { await finalizarCardLigado(card); return; }
  if (!confirm(`Finalizar a tarefa "${card.titulo}"?\n\nEla sai do quadro e passa a aparecer só no relatório.${avisoPedidoAberto(card)}`)) return;
  try {
    await arquivarTarefa(card, COLECAO_FINALIZADOS, "finalizado");
    registrarFinalizacao(card, quemSouEu());
    fecharModal();
  } catch (e) {
    console.error("[kanban] falha ao finalizar:", e);
    erroModal.textContent = "Erro ao finalizar. Tente novamente.";
  }
}

async function cancelarTarefa() {
  const card = cardPorId(editando.cardId);
  if (!card) { fecharModal(); return; }
  if (!podeAlterar(card)) {
    erroModal.textContent = "Só o dono, o responsável, o supervisor ou um administrador pode excluir esta tarefa.";
    return;
  }
  if (card.levantamentoId) { await cancelarCardLigado(card); return; }
  if (!confirm(`Excluir a tarefa "${card.titulo}"?\n\nEla sai do quadro e fica registrada como cancelada no relatório.${avisoPedidoAberto(card)}`)) return;
  try {
    await arquivarTarefa(card, COLECAO_CANCELADOS, "cancelado");
    registrarCancelamento(card, quemSouEu());
    fecharModal();
  } catch (e) {
    console.error("[kanban] falha ao cancelar:", e);
    erroModal.textContent = "Erro ao excluir. Tente novamente.";
  }
}

/* --------------------------------------------------------------------------
   9b. Card ligado a um projeto do Levantamento (levantamentoId)
   --------------------------------------------------------------------------
   Finalizar, cancelar e trocar o responsavel mudam card e projeto no MESMO
   lote (as regras exigem). As listas de gravacao vem de
   levantamento/js/operacoes.js. Cards sem projeto nunca passam por aqui.
   -------------------------------------------------------------------------- */

const COL_KANBAN = {
  cards: COLECAO_CARDS, finalizados: COLECAO_FINALIZADOS, cancelados: COLECAO_CANCELADOS,
  transferencias: COLECAO_TRANSFERENCIAS
};
const MSG_RESP_LIGADO = "Card ligado a um projeto do Levantamento precisa de um responsável da MIGRACAO.";

// Le o projeto do card. Sem permissao (ou sem projeto), avisa no modal e
// devolve null. verbo: "finalizar" ou "excluir".
async function lerProjetoLigado(lev, card, verbo) {
  let projeto;
  try {
    projeto = await lev.lerProjeto(db, card.levantamentoId);
  } catch (e) {
    if (e && e.code === "permission-denied") {
      erroModal.textContent = `Você não pode ${verbo} esta tarefa: ela está ligada a um projeto do Levantamento que você não edita.`;
      return null;
    }
    throw e;
  }
  if (!projeto) {
    erroModal.textContent = "O projeto do Levantamento ligado a esta tarefa não foi encontrado.";
    return null;
  }
  return projeto;
}

// Lista as pendencias no modal, uma por linha.
function mostrarPendencias(pendencias) {
  const MAX = 15;
  erroModal.textContent = "Não é possível finalizar: o projeto do Levantamento ainda tem pendências.";
  const linhas = pendencias.slice(0, MAX);
  if (pendencias.length > MAX) linhas.push(`… e mais ${pendencias.length - MAX}`);
  for (const texto of linhas) {
    const div = document.createElement("div");
    div.textContent = "• " + texto;
    erroModal.appendChild(div);
  }
}

// Id novo para o registro de auditoria do Levantamento (gravado no lote).
function novoIdAuditoriaLev(lev) {
  return doc(collection(db, `${lev.RAIZ}/${lev.colecao("auditoria")}`)).id;
}

async function finalizarCardLigado(card) {
  const btn = $("deleteBtn");
  btn.disabled = true;
  erroModal.textContent = "";
  try {
    const lev = await carregarLevantamento();
    const projeto = await lerProjetoLigado(lev, card, "finalizar");
    if (!projeto) return;

    const [{ itens, subitens }, catalogo] = await Promise.all([
      lev.lerItensDoProjeto(db, card.levantamentoId),
      lev.lerCatalogo(db)
    ]);
    const dep = DEPARTAMENTOS_FULL.find((d) => d.nome === card.departamento);
    const pendencias = lev.pendenciasFinalizacao({
      subtarefas: card.subtarefas, itens, subitens, catalogo,
      colunaCard: card.coluna, colunaFinal: idColunaFinal(colunasDe(dep))
    });
    if (pendencias.length) { mostrarPendencias(pendencias); return; }

    if (!confirm(`Finalizar a tarefa "${card.titulo}"?\n\nEla sai do quadro e passa a aparecer só no relatório.\nO projeto do Levantamento também será concluído.${avisoPedidoAberto(card)}`)) return;
    await lev.executarOps(db, comPedidoAberto(card, lev.opsFinalizar({
      projetoId: card.levantamentoId, projeto, card,
      auditId: novoIdAuditoriaLev(lev), usuario: quemSouEu(), col: COL_KANBAN
    })));
    registrarFinalizacao(card, quemSouEu());
    if (card.transferenciaId) registrarTransferencia(pedidoDoCard(card), "cancelou_transf", quemSouEu());
    fecharModal();
  } catch (e) {
    console.error("[kanban] falha ao finalizar card ligado:", e);
    erroModal.textContent = "Erro ao finalizar. Tente novamente.";
  } finally {
    btn.disabled = false;
  }
}

async function cancelarCardLigado(card) {
  const btn = $("deleteBtn");
  btn.disabled = true;
  erroModal.textContent = "";
  try {
    const lev = await carregarLevantamento();
    const projeto = await lerProjetoLigado(lev, card, "excluir");
    if (!projeto) return;

    if (!confirm(`Excluir a tarefa "${card.titulo}"?\n\nEla sai do quadro e fica registrada como cancelada no relatório.\nO projeto do Levantamento também será cancelado.${avisoPedidoAberto(card)}`)) return;
    await lev.executarOps(db, comPedidoAberto(card, lev.opsCancelar({
      projetoId: card.levantamentoId, projeto, card,
      auditId: novoIdAuditoriaLev(lev), usuario: quemSouEu(), col: COL_KANBAN
    })));
    registrarCancelamento(card, quemSouEu());
    if (card.transferenciaId) registrarTransferencia(pedidoDoCard(card), "cancelou_transf", quemSouEu());
    fecharModal();
  } catch (e) {
    console.error("[kanban] falha ao cancelar card ligado:", e);
    erroModal.textContent = "Erro ao excluir. Tente novamente.";
  } finally {
    btn.disabled = false;
  }
}

// Salvar o modal de um card ligado. dadosModal: os campos que salvarTarefa
// montou (ja validados). Responsavel vazio ou de fora da MIGRACAO e recusado;
// trocado, vai para o projeto no mesmo lote do card.
async function salvarCardLigado(card, dadosModal, subtarefas) {
  const { atualizadoEm, ...dados } = dadosModal;

  if (dados.departamento !== card.departamento) {
    erroModal.textContent = "Card ligado a um projeto do Levantamento não muda de departamento.";
    return;
  }

  const btn = $("saveBtn");
  btn.disabled = true;
  try {
    const lev = await carregarLevantamento();

    // Mesmo nome de antes: o responsavel nao mudou (mantem o e-mail gravado).
    const mesmo = !!dados.responsavel
      && dados.responsavel.toLowerCase() === (card.responsavel || "").trim().toLowerCase();
    if (mesmo) {
      dados.responsavel = card.responsavel;
      dados.responsavelEmail = card.responsavelEmail;
    }
    const pessoa = PESSOAS.find((p) => p.email === dados.responsavelEmail);
    const daMigracao = mesmo
      ? !!card.responsavelEmail
      : !!(pessoa && (pessoa.departamentos || []).includes(lev.DEPARTAMENTO));
    if (!dados.responsavel || !dados.responsavelEmail || !daMigracao) {
      erroModal.textContent = MSG_RESP_LIGADO;
      $("fAssignee").focus();
      return;
    }

    const antes = { ...card };
    let ops = lev.opsSalvarCardLigado({ card, dados, col: COL_KANBAN });
    // Pedido aberto e responsavel trocado direto: o pedido fecha no mesmo lote.
    const fecho = precisaFecharPedido(card, dados) ? fechamentoJunto(card) : null;
    if (precisaFecharPedido(card, dados)) {
      if (!fecho) { erroModal.textContent = MSG_PEDIDO_TRAVA; return; }
      ops = comPedidoFechado(ops, { pedidoId: card.transferenciaId, cardId: card.id, status: fecho.status, usuario: quemSouEu(), col: COL_KANBAN });
    }
    await lev.executarOps(db, ops);
    registrarEdicao(antes, { ...antes, ...dados, subtarefas }, quemSouEu(), nomeDaLista);
    if (fecho) registrarTransferencia(fecho.pedido, acaoDoFechamento(fecho.status), quemSouEu());
    fecharModal();
  } catch (e) {
    console.error("[kanban] falha ao salvar card ligado:", e);
    erroModal.textContent = "Erro ao salvar no Firestore. Verifique a conexão.";
  } finally {
    btn.disabled = false;
  }
}

/* --------------------------------------------------------------------------
   9c. Passar a tarefa a um colega, com aceite (kanban_transferencias)
   --------------------------------------------------------------------------
   O card guarda em transferenciaId o pedido pendente. As listas de gravacao
   vem de js/transferencias.js e rodam num lote (executarOps). Card sem
   pedido nao passa por nada disto.
   -------------------------------------------------------------------------- */

const MSG_PEDIDO_TRAVA =
  "Esta tarefa tem um pedido de transferência aberto. Para trocar o responsável ou o departamento, " +
  "peça a quem fez o pedido, ao responsável ou ao supervisor que desista dele antes.";

const ROTULO_STATUS = {
  pendente: "aguardando", aceita: "aceita", recusada: "recusada", desistida: "desistida", cancelada: "cancelada"
};

let pedidoModal = null;      // pedido aberto do card do modal (lido do servidor)
let colegasPassar = [];      // opcoes do "Passar para..."
let pedidosParaMim = [];     // pendentes para mim (tempo real)

// O pedido aberto do card: o lido no modal ou, se ainda nao chegou (ou a
// leitura foi negada), um retrato minimo montado do proprio card.
function pedidoDoCard(card) {
  if (pedidoModal && pedidoModal.id === card.transferenciaId) return pedidoModal;
  return {
    id: card.transferenciaId, cardId: card.id, cardTitulo: card.titulo || "",
    departamento: card.departamento || "", deEmail: card.responsavelEmail || "",
    deNome: card.responsavel || "", paraEmail: "", paraNome: "", motivo: "", pedidoPor: ""
  };
}

// Status com que o pedido fecha junto com a troca de responsavel/departamento.
function fechamentoJunto(card) {
  const pedido = pedidoDoCard(card);
  const status = statusFechamentoJunto(pedido, usuario);
  return status ? { pedido, status } : null;
}

// Finalizar/cancelar com pedido aberto: o pedido fecha (cancelada) no lote.
function comPedidoAberto(card, ops) {
  if (!card.transferenciaId) return ops;
  return comPedidoFechado(ops, { pedidoId: card.transferenciaId, cardId: card.id, status: "cancelada", usuario: quemSouEu(), col: COL_KANBAN });
}

function avisoPedidoAberto(card) {
  return card.transferenciaId ? "\nO pedido de transferência aberto será cancelado." : "";
}

// Data de um Timestamp do Firestore: "18/12/2026 14:30".
function dataHora(ts) {
  const d = ts && typeof ts.toDate === "function" ? ts.toDate() : null;
  if (!d) return "";
  return d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function dataCurta(iso) {
  return formatarDataISO(iso) || "—";
}

/* ---- Modal do card: botao, faixa e historico ---- */

// card null = tarefa nova (nada a mostrar).
function configurarTransferenciaModal(card, pedidoConhecido = null) {
  const box = $("transfBox");
  const faixa = $("transfFaixa");
  const passar = $("passarBtn");
  const hist = $("transfHist");
  pedidoModal = pedidoConhecido;

  hist.open = false;
  hist.dataset.cardId = "";
  $("transfHistLista").innerHTML = "";

  if (!card) { box.style.display = "none"; return; }
  box.style.display = "";
  passar.disabled = false;
  $("desistirBtn").disabled = false;

  if (!card.transferenciaId) {
    faixa.style.display = "none";
    passar.style.display = podePedirTransferencia(card, usuario) ? "" : "none";
    return;
  }

  passar.style.display = "none";
  mostrarFaixa(card);
  if (pedidoConhecido) return;
  const id = card.transferenciaId;
  lerPedido(db, COL_KANBAN, id)
    .then((p) => {
      if (!p || editando.cardId !== card.id || p.id !== id) return;
      pedidoModal = p;
      mostrarFaixa(card);
    })
    .catch((e) => console.warn("[kanban] pedido de transferência não lido:", e.code || e));
}

function mostrarFaixa(card) {
  const pedido = pedidoDoCard(card);
  const quem = pedido.paraNome || (pedido.paraEmail ? nomeDoEmail(pedido.paraEmail) : "o colega");
  $("transfFaixaTexto").textContent =
    `Aguardando ${quem} aceitar` + (pedido.motivo ? ` · ${pedido.motivo}` : "");
  $("desistirBtn").style.display = podeDesistir(pedido, usuario) ? "" : "none";
  $("transfFaixa").style.display = "";
}

async function carregarHistorico() {
  const hist = $("transfHist");
  const card = cardPorId(editando.cardId);
  if (!hist.open || !card || hist.dataset.cardId === card.id) return;
  hist.dataset.cardId = card.id;
  const lista = $("transfHistLista");
  lista.innerHTML = '<p class="transf-vazio">Carregando…</p>';
  try {
    const pedidos = await lerHistorico(db, COL_KANBAN, card.id, { email: usuario.email });
    if (editando.cardId !== card.id) return;
    lista.innerHTML = pedidos.length
      ? pedidos.map((p) => `
        <div class="transf-hist-item">
          <div class="transf-hist-linha">
            <span>${escapeHtml(dataHora(p.pedidoEm))}</span>
            <span class="transf-status s-${escapeHtml(p.status)}">${escapeHtml(ROTULO_STATUS[p.status] || p.status)}</span>
          </div>
          <div class="transf-hist-quem">${escapeHtml(p.deNome || nomeDoEmail(p.deEmail))} → ${escapeHtml(p.paraNome || nomeDoEmail(p.paraEmail))}</div>
          ${p.motivo ? `<div class="transf-hist-motivo">${escapeHtml(p.motivo)}</div>` : ""}
        </div>`).join("")
      : '<p class="transf-vazio">Nenhuma transferência registrada.</p>';
  } catch (e) {
    console.error("[kanban] falha ao ler o histórico de transferências:", e);
    hist.dataset.cardId = "";
    lista.innerHTML = '<p class="transf-vazio">Não foi possível ler o histórico.</p>';
  }
}

async function desistirDoPedido() {
  const card = cardPorId(editando.cardId);
  if (!card || !card.transferenciaId) return;
  const pedido = pedidoDoCard(card);
  if (!podeDesistir(pedido, usuario)) return;
  if (!confirm("Desistir do pedido de passar esta tarefa?\n\nA tarefa continua com o responsável atual.")) return;
  const btn = $("desistirBtn");
  btn.disabled = true;
  erroModal.textContent = "";
  try {
    await executarOps(db, opsFecharTransferencia({
      pedidoId: card.transferenciaId, cardId: card.id, status: "desistida", usuario: quemSouEu(), col: COL_KANBAN
    }));
    registrarTransferencia(pedido, "desistiu_transf", quemSouEu());
    configurarTransferenciaModal({ ...card, transferenciaId: "" });
  } catch (e) {
    console.error("[kanban] falha ao desistir do pedido:", e);
    erroModal.textContent = "Não foi possível desistir do pedido. Ele pode já ter sido respondido — feche e abra a tarefa de novo.";
  } finally {
    btn.disabled = false;
  }
}

/* ---- "Passar para..." (overlay pequeno) ---- */

const overlayPassar = $("overlayPassar");

async function abrirPassar() {
  const card = cardPorId(editando.cardId);
  if (!card || !podePedirTransferencia(card, usuario)) return;

  const sel = $("pColega");
  sel.innerHTML = '<option value="">Carregando colegas…</option>';
  sel.disabled = true;
  $("pMotivo").value = "";
  $("pConta").textContent = `0/${MAX_MOTIVO}`;
  $("pErro").textContent = "";
  $("pTarefa").textContent = card.titulo;
  $("pEnviar").disabled = true;
  colegasPassar = [];
  overlayPassar.classList.add("show");

  try {
    // Admin pode nao ter o departamento do card no cadastro: consulta por ele.
    const meus = usuario.permissao.admin ? [card.departamento] : (usuario.permissao.departamentos || []);
    const colegas = await colegasDoDepartamento(db, COLECAO_ACESSOS, card.departamento, meus, nomeDoEmail);
    colegasPassar = colegas.filter((p) => p.email !== card.responsavelEmail);
    sel.innerHTML = colegasPassar.length
      ? '<option value="">— escolha o colega —</option>' +
        colegasPassar.map((p) => `<option value="${escapeHtml(p.email)}">${escapeHtml(p.nome)}</option>`).join("")
      : '<option value="">Ninguém mais neste departamento</option>';
    sel.disabled = !colegasPassar.length;
    $("pEnviar").disabled = !colegasPassar.length;
    if (colegasPassar.length) sel.focus();
  } catch (e) {
    console.error("[kanban] falha ao ler os colegas:", e);
    sel.innerHTML = '<option value="">—</option>';
    $("pErro").textContent = "Não foi possível carregar os colegas do departamento.";
  }
}

function fecharPassar() {
  overlayPassar.classList.remove("show");
}

async function enviarPedido() {
  const card = cardPorId(editando.cardId);
  if (!card) { fecharPassar(); return; }
  const para = colegasPassar.find((p) => p.email === $("pColega").value) || null;
  const motivo = $("pMotivo").value;
  const erro = validarPedido({ card, para, motivo });
  if (erro) { $("pErro").textContent = erro; return; }

  const btn = $("pEnviar");
  btn.disabled = true;
  $("pErro").textContent = "";
  try {
    const pedidoId = doc(collection(db, COLECAO_TRANSFERENCIAS)).id;
    const ops = opsPedirTransferencia({ pedidoId, card, para, motivo, usuario: quemSouEu(), col: COL_KANBAN });
    await executarOps(db, ops);
    const pedido = { id: pedidoId, ...ops[0].dados };
    registrarTransferencia(pedido, "pediu_transf", quemSouEu());
    fecharPassar();
    configurarTransferenciaModal({ ...card, transferenciaId: pedidoId }, pedido);
    setStatus(`Pedido enviado: a tarefa passa para ${para.nome} quando ele(a) aceitar.`);
  } catch (e) {
    console.error("[kanban] falha ao pedir a transferência:", e);
    $("pErro").textContent = e && e.code === "permission-denied"
      ? "Não foi possível enviar: a tarefa pode ter mudado ou já ter um pedido aberto. Feche e abra a tarefa de novo."
      : "Não foi possível enviar o pedido. Tente novamente.";
  } finally {
    btn.disabled = false;
  }
}

/* ---- Topo: "Para aceitar (n)" ---- */

const overlayAceitar = $("overlayAceitar");

function atualizarParaAceitar() {
  const n = pedidosParaMim.length;
  $("paraAceitarN").textContent = String(n);
  $("paraAceitarBtn").style.display = n > 0 ? "" : "none";
  if (overlayAceitar.classList.contains("show")) {
    if (n === 0) fecharAceitar();
    else renderParaAceitar();
  }
}

function renderParaAceitar() {
  const lista = $("listaAceitar");
  lista.innerHTML = "";
  pedidosParaMim.forEach((p) => {
    const item = document.createElement("div");
    item.className = "aceite-item";
    item.innerHTML = `
      <div class="aceite-titulo">${escapeHtml(p.cardTitulo)}</div>
      <div class="task-tags">${p.departamento ? `<span class="tag-dept">${escapeHtml(p.departamento)}</span>` : ""}${p.levantamentoId ? '<span class="tag-lev-info">Levantamento</span>' : ""}</div>
      <div class="aceite-linha"><b>De:</b> ${escapeHtml(p.deNome || nomeDoEmail(p.deEmail))}${p.pedidoPor && p.pedidoPor !== p.deEmail ? ` <span class="aceite-apoio">(pedido por ${escapeHtml(nomeDoEmail(p.pedidoPor))})</span>` : ""}</div>
      <div class="aceite-linha"><b>Motivo:</b> ${escapeHtml(p.motivo)}</div>
      <div class="aceite-linha"><b>Início:</b> ${escapeHtml(dataCurta(p.inicioPrevisto))} · <b>Término:</b> ${escapeHtml(dataCurta(p.fimPrevisto))}</div>
      <div class="aceite-linha aceite-apoio">Pedido em ${escapeHtml(dataHora(p.pedidoEm))}${p.levantamentoId ? " · o projeto do Levantamento passa junto" : ""}</div>
      <div class="aceite-acoes">
        <button type="button" class="btn-ghost" data-acao="recusar">Recusar</button>
        <button type="button" class="btn-primary" data-acao="aceitar">Aceitar</button>
      </div>`;
    item.querySelector('[data-acao="aceitar"]').addEventListener("click", (e) => aceitarPedido(p, e.currentTarget));
    item.querySelector('[data-acao="recusar"]').addEventListener("click", (e) => recusarPedido(p, e.currentTarget));
    lista.appendChild(item);
  });
}

function abrirAceitar() {
  if (!pedidosParaMim.length) return;
  $("aceitarErro").textContent = "";
  renderParaAceitar();
  overlayAceitar.classList.add("show");
}

function fecharAceitar() {
  overlayAceitar.classList.remove("show");
}

async function aceitarPedido(pedido, btn) {
  btn.disabled = true;
  $("aceitarErro").textContent = "";
  try {
    await executarOps(db, opsAceitarTransferencia({ pedido, usuario: quemSouEu(), col: COL_KANBAN }));
    registrarTransferencia(pedido, "aceitou_transf", quemSouEu());
    setStatus(`Você agora é o responsável por "${pedido.cardTitulo}".`);
  } catch (e) {
    console.error("[kanban] falha ao aceitar:", e);
    $("aceitarErro").textContent = e && e.code === "permission-denied"
      ? "Não foi possível aceitar: confira se você ainda está no departamento desta tarefa."
      : "Não foi possível aceitar. Tente novamente.";
    btn.disabled = false;
  }
}

async function recusarPedido(pedido, btn) {
  if (!confirm(`Recusar a tarefa "${pedido.cardTitulo}"?\n\nEla continua com ${pedido.deNome || nomeDoEmail(pedido.deEmail)}.`)) return;
  btn.disabled = true;
  $("aceitarErro").textContent = "";
  try {
    await executarOps(db, opsFecharTransferencia({
      pedidoId: pedido.id, cardId: pedido.cardId, status: "recusada", usuario: quemSouEu(), col: COL_KANBAN
    }));
    registrarTransferencia(pedido, "recusou_transf", quemSouEu());
  } catch (e) {
    console.error("[kanban] falha ao recusar:", e);
    $("aceitarErro").textContent = "Não foi possível recusar. Tente novamente.";
    btn.disabled = false;
  }
}

function escutarParaAceitar() {
  escutarPedidosParaMim(db, COL_KANBAN, usuario.email,
    (lista) => { pedidosParaMim = lista; atualizarParaAceitar(); },
    (e) => console.warn("[kanban] pedidos para aceitar indisponíveis:", e.code || e));
}

$("passarBtn").addEventListener("click", abrirPassar);
$("desistirBtn").addEventListener("click", desistirDoPedido);
$("transfHist").addEventListener("toggle", carregarHistorico);
$("pCancelar").addEventListener("click", fecharPassar);
$("pEnviar").addEventListener("click", enviarPedido);
$("pMotivo").addEventListener("input", () => {
  $("pConta").textContent = `${$("pMotivo").value.length}/${MAX_MOTIVO}`;
});
$("paraAceitarBtn").addEventListener("click", abrirAceitar);
$("aceitarFechar").addEventListener("click", fecharAceitar);

/* --------------------------------------------------------------------------
   10. Ligacoes de eventos + boot
   -------------------------------------------------------------------------- */

$("saveBtn").onclick = salvarTarefa;
$("deleteBtn").onclick = () => {
  if ($("deleteBtn").dataset.acao === "finalizar") finalizarTarefa();
  else cancelarTarefa();
};
$("pegarBtn").onclick = pegarTarefaParaMim;
$("cancelBtn").onclick = fecharModal;

// O modal so fecha pelos botoes (Cancelar / Salvar / Excluir / Pegar) - clicar
// fora ou apertar Esc nao fecha, para nao perder o que foi digitado sem querer.
document.addEventListener("keydown", (e) => {
  if (!overlay.classList.contains("show") || overlayPassar.classList.contains("show")) return;
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) salvarTarefa();
});

// Aviso imediato: o campo fica vermelho assim que o texto deixa de bater com
// alguem cadastrado, em vez de so reclamar na hora de salvar.
$("fAssignee").addEventListener("input", () => {
  const campo = $("fAssignee");
  const original = editando.cardId ? (cardPorId(editando.cardId)?.responsavel || "") : "";
  const ok = responsavelValido(campo.value, original);
  campo.classList.toggle("invalido", !ok);
  $("hintResponsavel").textContent = ok
    ? "Comece a digitar para ver quem está cadastrado. Pode ser outra pessoa."
    : "Nome não cadastrado — escolha alguém da lista.";
  $("hintResponsavel").classList.toggle("erro", !ok);
});

// Trocar o departamento no modal refaz as sugestoes de responsavel (so as
// pessoas daquele departamento) e limpa o nome se ele nao faz parte do novo.
$("fDepartamento").addEventListener("change", () => {
  const nome = $("fAssignee").value.trim();
  const dep = $("fDepartamento").value;
  const aindaVale = !nome || PESSOAS.some(
    (p) => p.nome.toLowerCase() === nome.toLowerCase() && (p.departamentos || []).includes(dep)
  );
  if (!aindaVale) $("fAssignee").value = "";
  montarSugestoes($("fAssignee").value.trim());
  montarSugestoesSub();
});

filtroSel.addEventListener("change", () => {
  pedidoUrl = { departamento: "", responsavel: "", cardId: "" }; // a pessoa escolheu outro
  filtroDepartamento = filtroSel.value;
  filtroResponsavel = "";            // novo departamento = outras pessoas
  aplicarFluxoDoDepartamento();
  lembrarDepartamento();
  preencherSelectResponsavel();
  escutarQuadro();   // re-assina os cards do novo departamento
  render();
});

// Filtro de responsavel: afina o que o quadro mostra (no cliente). Para o
// usuario comum o seletor fica travado nele, entao este handler nem dispara.
filtroRespSel.addEventListener("change", () => {
  filtroResponsavel = filtroRespSel.value;
  render();
});

// Auto-scroll da janela durante o arraste de um card: quando o cursor chega
// perto do topo ou do rodape da tela, a pagina rola junto, para alcancar
// colunas/tarefas fora da vista. So vale enquanto um card esta sendo arrastado.
let autoScrollRAF = null;
let autoScrollVel = 0;

function pararAutoScroll() {
  if (autoScrollRAF) { cancelAnimationFrame(autoScrollRAF); autoScrollRAF = null; }
  autoScrollVel = 0;
}

function loopAutoScroll() {
  if (!autoScrollVel) { autoScrollRAF = null; return; }
  window.scrollBy(0, autoScrollVel);
  autoScrollRAF = requestAnimationFrame(loopAutoScroll);
}

document.addEventListener("dragover", (e) => {
  if (!arrastando) return;
  const margem = 90;   // zona sensivel no topo/rodape (px)
  const velMax = 22;   // velocidade maxima (px por quadro)
  const y = e.clientY;
  const h = window.innerHeight;

  if (y < margem) {
    autoScrollVel = -Math.ceil(velMax * (1 - y / margem));
  } else if (y > h - margem) {
    autoScrollVel = Math.ceil(velMax * (1 - (h - y) / margem));
  } else {
    autoScrollVel = 0;
  }

  if (autoScrollVel && !autoScrollRAF) autoScrollRAF = requestAnimationFrame(loopAutoScroll);
  else if (!autoScrollVel) pararAutoScroll();
});

document.addEventListener("dragend", pararAutoScroll);
document.addEventListener("drop", pararAutoScroll);

// O contador de dias muda com o tempo, nao com os dados: sem isto uma aba
// deixada aberta mostraria "sai em 3 dias" para sempre.
setInterval(agendarRender, 60 * 60 * 1000);

// O atalho para a area administrativa aparece para quem e administrador e
// tambem enquanto NENHUM administrador existir - senao o primeiro acesso nao
// teria por onde entrar para se cadastrar.
function mostrarAtalhoAdmin(logado) {
  // Link para o Levantamento: so para admin e quem e da MIGRACAO.
  const linkLev = $("linkLevantamento");
  if (linkLev && (logado.permissao.admin || (logado.permissao.departamentos || []).includes("MIGRACAO"))) {
    linkLev.style.display = "";
  }

  const link = $("linkAdmin");
  if (!link) return;

  // Admin e supervisor abrem a Configuracao (o supervisor numa versao limitada).
  // Em modo aberto (setup inicial), qualquer logado abre, para cadastrar o
  // primeiro administrador. O dono entra sempre, pois e admin pela regra.
  const abreConfig = logado.permissao.admin || logado.permissao.supervisor || ADMIN_ABERTO;

  if (abreConfig) {
    link.style.display = "inline-flex";
    if (ADMIN_ABERTO && !logado.permissao.admin && !logado.permissao.supervisor) {
      link.classList.add("primeiro-acesso");
      link.title = "Área administrativa (modo aberto — cadastre o primeiro administrador)";
    }
    return;
  }

  // Usuario comum: o atalho leva direto ao Relatorio (so Relatorio e Auditoria,
  // a aba Configuracao fica oculta la dentro).
  link.href = "relatorio.html";
  link.title = "Relatórios e auditoria";
  link.setAttribute("aria-label", "Relatórios e auditoria");
  link.style.display = "inline-flex";
}

// Nada roda antes do login: protegerPagina() so resolve com alguem autenticado.
protegerPagina().then((logado) => {
  usuario = logado;

  montarBarraUsuario($("barraUsuario"), logado);
  mostrarAtalhoAdmin(logado);

  recuperarDepartamento();
  // Link do Levantamento: ?dep=&resp=&card=. Limpa a URL para um F5 voltar ao normal.
  pedidoUrl = filtrosDaUrl(location.search, { soVeProprias: soVeProprias() });
  if (pedidoUrl.departamento || pedidoUrl.cardId) {
    history.replaceState(null, "", location.pathname + location.hash);
  }
  preencherSelectsDepartamento();
  preencherSelectResponsavel();
  escutarDepartamentos();
  escutarPessoas();
  escutarQuadro();
  escutarParaAceitar();
});
