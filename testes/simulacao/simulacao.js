// Pagina da simulacao: cada pessoa e um app Firebase ligado ao emulador com um
// token de teste (mockUserToken). As regras sao as do firestore.rules.
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import {
  getFirestore, connectFirestoreEmulator, collection, collectionGroup, doc, getDoc, getDocs,
  query, where, writeBatch, updateDoc, deleteDoc, setDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import {
  tituloCard, normalizarCnpj, validarCnpj, SITUACOES_PROJETO, SITUACOES_ATIVIDADE, RAIZ
} from "/levantamento/js/modelo.js";

const D = "@vrbelohorizonte.com.br";
const PROJ = `${RAIZ}/projetos`;
const PESSOAS = [
  { id: "admin", nome: "Admin", papel: "Administrador" },
  { id: "sueli", nome: "Sueli", papel: "Supervisora da MIGRACAO" },
  { id: "ana", nome: "Ana", papel: "Usuária comum da MIGRACAO" },
  { id: "beto", nome: "Beto", papel: "Usuário comum da MIGRACAO" },
  { id: "carla", nome: "Carla", papel: "Usuária do COMERCIAL" },
  { id: "caio", nome: "Caio", papel: "Supervisor do COMERCIAL" },
  { id: "novo", nome: "Novo", papel: "Aguardando acesso" }
];
const nomeDe = (email) => (PESSOAS.find((p) => p.id + D === email) || { nome: email || "—" }).nome;
const $ = (id) => document.getElementById(id);

const bancos = {};
function bancoDe(id) {
  if (!bancos[id]) {
    const app = initializeApp({ projectId: "demo-kanban", apiKey: "demo" }, id);
    const db = getFirestore(app);
    connectFirestoreEmulator(db, "127.0.0.1", 8089, {
      mockUserToken: { user_id: id, sub: id, email: id + D, email_verified: true }
    });
    bancos[id] = db;
  }
  return bancos[id];
}

let atual = PESSOAS[2];
const db = () => bancoDe(atual.id);

// ---- Registro do que aconteceu ----
function registrar(ok, descricao, detalhe) {
  const li = document.createElement("li");
  li.innerHTML = `<div class="quem">${atual.nome} (${atual.papel})</div>
    <span class="${ok ? "ok" : "nao"}">${ok ? "✓ Permitido" : "✗ Negado"}</span> — ${descricao}
    ${detalhe ? `<div class="msg"></div>` : ""}`;
  if (detalhe) li.querySelector(".msg").textContent = detalhe;
  $("log").prepend(li);
}

async function tentar(descricao, fn, { silencioso = false } = {}) {
  try {
    const r = await fn();
    if (!silencioso) registrar(true, descricao);
    return { ok: true, r };
  } catch (e) {
    const negado = e.code === "permission-denied";
    registrar(false, descricao, negado ? "As regras não deixam." : e.message);
    return { ok: false, e };
  }
}

// ---- Pessoas ----
function desenharPessoas() {
  $("pessoas").innerHTML = "";
  for (const p of PESSOAS) {
    const b = document.createElement("button");
    b.className = "pessoa" + (p === atual ? " ativa" : "");
    b.innerHTML = `<strong>${p.nome}</strong><small>${p.papel}</small>`;
    b.onclick = () => { atual = p; desenharPessoas(); $("detalhe").innerHTML = ""; carregarProjetos(); };
    $("pessoas").append(b);
  }
  $("fResp").innerHTML = PESSOAS.filter((p) => p.id !== "admin")
    .map((p) => `<option value="${p.id}${D}" ${p === atual ? "selected" : ""}>${p.nome} — ${p.papel}</option>`).join("");
}

// ---- Projetos ----
// Quem ve todos consegue listar a colecao inteira; os demais so conseguem
// consultar os proprios (responsavel ou criador), como a tela de verdade fara.
async function carregarProjetos() {
  const alvo = $("projetos");
  alvo.innerHTML = `<span class="vazio">carregando…</span>`;
  const col = collection(db(), PROJ);
  let docs = null;
  try {
    docs = (await getDocs(col)).docs;
    registrar(true, "Listar TODOS os projetos");
  } catch {
    registrar(false, "Listar TODOS os projetos", "Só admin e supervisor da MIGRACAO veem todos. Tentando só os seus…");
    const r1 = await tentar("Listar projetos em que sou o Responsável",
      () => getDocs(query(col, where("responsavelEmail", "==", atual.id + D))), { silencioso: true });
    const r2 = await tentar("Listar projetos que eu criei",
      () => getDocs(query(col, where("criadoPor", "==", atual.id + D))), { silencioso: true });
    if (r1.ok || r2.ok) {
      const mapa = new Map();
      for (const r of [r1, r2]) if (r.ok) r.r.docs.forEach((d) => mapa.set(d.id, d));
      docs = [...mapa.values()];
      registrar(true, `Listar os meus projetos (${docs.length})`);
    }
  }
  if (!docs) { alvo.innerHTML = `<span class="vazio">Você não entra no Levantamento.</span>`; return; }
  if (!docs.length) { alvo.innerHTML = `<span class="vazio">Nenhum projeto.</span>`; return; }
  alvo.innerHTML = `<table><thead><tr><th>Razão social</th><th>Responsável</th><th>Situação</th><th></th></tr></thead><tbody></tbody></table>`;
  const corpo = alvo.querySelector("tbody");
  for (const d of docs) {
    const p = d.data();
    const tr = document.createElement("tr");
    tr.innerHTML = `<td><strong></strong><br><span class="msg">CNPJ ${p.cnpj}</span></td>
      <td>${nomeDe(p.responsavelEmail)}</td>
      <td>${(SITUACOES_PROJETO.find((s) => s.id === p.situacao) || {}).descricao || p.situacao}</td>
      <td><div class="acoes">
        <button data-a="abrir">Abrir</button>
        <button data-a="obs">Editar observação</button>
        <select data-a="novoResp">${PESSOAS.filter((x) => x.id !== "admin" && x.id !== "novo").map((x) => `<option value="${x.id}${D}">${x.nome}</option>`).join("")}</select>
        <button data-a="resp">Trocar responsável</button>
        <button data-a="apagar">Apagar</button>
      </div></td>`;
    tr.querySelector("strong").textContent = p.razaoSocial;
    tr.querySelector('[data-a="abrir"]').onclick = () => abrirProjeto(d.id, p);
    tr.querySelector('[data-a="obs"]').onclick = async () => {
      const r = await tentar(`Editar a observação de "${p.razaoSocial}"`,
        () => updateDoc(doc(db(), PROJ, d.id), { observacao: `Editado por ${atual.nome}`, atualizadoEm: serverTimestamp() }));
      if (r.ok) carregarProjetos();
    };
    tr.querySelector('[data-a="resp"]').onclick = async () => {
      const novo = tr.querySelector('[data-a="novoResp"]').value;
      const r = await tentar(`Trocar o responsável de "${p.razaoSocial}" para ${nomeDe(novo)}`,
        () => updateDoc(doc(db(), PROJ, d.id), { responsavelEmail: novo, responsavelNome: nomeDe(novo), atualizadoEm: serverTimestamp() }));
      if (r.ok) carregarProjetos();
    };
    tr.querySelector('[data-a="apagar"]').onclick = async () => {
      const r = await tentar(`Apagar "${p.razaoSocial}"`, () => deleteDoc(doc(db(), PROJ, d.id)));
      if (r.ok) { $("detalhe").innerHTML = ""; carregarProjetos(); }
    };
    corpo.append(tr);
  }
}

async function abrirProjeto(id, p) {
  const caixa = $("detalhe");
  caixa.innerHTML = `<div class="detalhe"><strong></strong><div id="dCard"></div><div id="dAtiv"></div><div id="dSenha"></div></div>`;
  caixa.querySelector("strong").textContent = p.razaoSocial;

  const card = await tentar("Ler o card do Kanban ligado ao projeto", () => getDoc(doc(db(), "kanban_cards", p.kanbanCardId)));
  $("dCard").innerHTML = card.ok && card.r.exists()
    ? `<p>Card no Kanban: <em></em> (departamento ${card.r.data().departamento}, responsável ${nomeDe(card.r.data().responsavelEmail)})</p>`
    : `<p class="vazio">Card do Kanban: sem acesso ou não encontrado.</p>`;
  if (card.ok && card.r.exists()) $("dCard").querySelector("em").textContent = card.r.data().titulo;

  const ativ = await tentar("Ler as atividades do projeto", () => getDocs(collection(db(), PROJ, id, "atividades")));
  if (ativ.ok) {
    const linhas = ativ.r.docs.map((a) => a.data()).sort((a, b) => a.ordem - b.ordem)
      .map((a) => `<li>${a.descricao} — ${(SITUACOES_ATIVIDADE.find((s) => s.id === a.situacao) || {}).descricao}</li>`).join("");
    $("dAtiv").innerHTML = `<p>Atividades:</p><ul>${linhas || "<li class='vazio'>nenhuma</li>"}</ul>
      <button id="avancar">Avançar a primeira atividade não concluída</button>`;
    $("avancar").onclick = async () => {
      const alvo = ativ.r.docs.find((a) => a.data().situacao < 2);
      if (!alvo) return;
      const r = await tentar(`Avançar a atividade "${alvo.data().descricao}"`,
        () => updateDoc(alvo.ref, { situacao: alvo.data().situacao + 1 }));
      if (r.ok) abrirProjeto(id, p);
    };
  }

  $("dSenha").innerHTML = `<button id="verSenha">Ver a senha do banco do cliente</button>`;
  $("verSenha").onclick = async () => {
    const s = await tentar("Ler a senha do banco do cliente", () => getDoc(doc(db(), PROJ, id, "privado", "senhaBanco")));
    if (s.ok) $("dSenha").innerHTML = `<p>Senha: <code>${s.r.exists() ? "••••••••  (lida com sucesso)" : "não cadastrada"}</code></p>`;
  };
}

// ---- Criar projeto + card + atividades-padrao, num lote so ----
$("criar").onclick = async () => {
  const razao = $("fRazao").value.trim();
  const cnpj = normalizarCnpj($("fCnpj").value);
  const resp = $("fResp").value;
  if (!validarCnpj(cnpj)) { registrar(false, "Criar projeto", "CNPJ inválido (a tela barra antes de gravar)."); return; }
  const banco = db();
  const pref = doc(collection(banco, PROJ));
  const cref = doc(collection(banco, "kanban_cards"));
  const lote = writeBatch(banco);
  lote.set(pref, {
    razaoSocial: razao, cnpj, situacao: 0, tipoProjetoId: "1",
    responsavelEmail: resp, responsavelNome: nomeDe(resp), criadoPor: atual.id + D,
    dataCadastro: serverTimestamp(), origem: { tipo: "manual", id: "" }, kanbanCardId: cref.id
  });
  lote.set(cref, {
    titulo: tituloCard(razao), departamento: "MIGRACAO", responsavel: nomeDe(resp), responsavelEmail: resp,
    coluna: "", prioridade: "media", criadoPor: atual.id + D, criadoEm: serverTimestamp(), subtarefas: [],
    levantamentoId: pref.id
  });
  ["Produtos", "Clientes", "Fornecedores"].forEach((descricao, ordem) =>
    lote.set(doc(collection(pref, "atividades")), {
      projetoId: pref.id, descricao, situacao: 0, ordem, dataInicio: "", dataTermino: "", observacao: "", modeloId: ""
    }));
  const r = await tentar(`Criar "${razao}" para ${nomeDe(resp)}, com o card "${tituloCard(razao)}" e 3 atividades`, () => lote.commit());
  if (r.ok) carregarProjetos();
};

// ---- Outras tentativas ----
$("relatorio").onclick = async () => {
  const r = await tentar("Relatório entre projetos (atividades não iniciadas)",
    () => getDocs(query(collectionGroup(db(), "atividades"), where("situacao", "==", 0))));
  if (r.ok) registrar(true, `Relatório: ${r.r.size} atividade(s) não iniciada(s) em todos os projetos`);
};
$("tipo").onclick = () => tentar("Criar o tipo de projeto \"CONVERSAO RAPIDA\"",
  () => setDoc(doc(db(), RAIZ, "tiposProjeto", "rapida"), { descricao: "CONVERSAO RAPIDA" }));
$("lerTipos").onclick = async () => {
  const r = await tentar("Ler os tipos de projeto", () => getDocs(collection(db(), RAIZ, "tiposProjeto")));
  if (r.ok) registrar(true, `Tipos: ${r.r.docs.map((d) => d.data().descricao).join(", ")}`);
};
$("resetar").onclick = async () => {
  await fetch("/resetar", { method: "POST" });
  $("log").innerHTML = "";
  $("detalhe").innerHTML = "";
  carregarProjetos();
};

desenharPessoas();
carregarProjetos();
