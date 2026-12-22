// As gravacoes que o codigo da `main` (o que esta no ar hoje) faz no Firestore,
// transcritas de git show main:js/kanban.js, main:js/relatorio.js, main:js/admin.js,
// main:js/auth.js e main:js/auditoria.js. Usadas pelo ensaio: quem estiver com a
// pagina antiga aberta na hora da efetivacao continua gravando assim.
// Cada gravacao: { nome, fazer(db) }, com db do SDK compat (rules-unit-testing).

const ESTADOS = ["pendente", "fazendo", "feito"]; // main:js/subtarefas.js
const proximoEstado = (e) => ESTADOS[(ESTADOS.indexOf(e) + 1) % ESTADOS.length];
const nomeDoEmail = (email) => (email || "").split("@")[0];
const PRIORIDADES = ["baixa", "media", "alta"];

// main:js/kanban.js dadosParaArquivo
function dadosParaArquivo(c) {
  return {
    titulo: c.titulo || "", descricao: c.descricao || "", coluna: c.coluna || "",
    departamento: c.departamento || "", responsavel: c.responsavel || "",
    responsavelEmail: c.responsavelEmail || "", prioridade: c.prioridade || "media",
    inicioPrevisto: c.inicioPrevisto || "", fimPrevisto: c.fimPrevisto || "",
    finalizadoEm: c.finalizadoEm || null, criadoPor: c.criadoPor || "",
    criadoEm: c.criadoEm || null, subtarefas: c.subtarefas || []
  };
}

// main:js/auditoria.js base() + gravar()
function registroAuditoria(fv, card, id, eu, extra) {
  return {
    tarefaId: id, tarefaTitulo: card.titulo || "", departamento: card.departamento || "",
    responsavelEmail: (card.responsavelEmail || "").toLowerCase(),
    porEmail: eu, porNome: nomeDoEmail(eu), ...extra, em: fv.serverTimestamp()
  };
}

// Gravacoes sobre um card do quadro. colunas: ids das listas do departamento.
export function gravacoesDoCard({ id, card, eu, colunas, fv }) {
  const ref = (db) => db.doc(`kanban_cards/${id}`);
  const final = colunas[colunas.length - 1];
  const carimbo = (antes, depois) =>
    depois === final && antes !== final ? { finalizadoEm: fv.serverTimestamp() }
      : antes === final && depois !== final ? { finalizadoEm: null } : {};
  const arquivar = (colecao, status) => async (db) => {
    const b = db.batch();
    b.set(db.doc(`${colecao}/${id}`), { ...dadosParaArquivo(card), status, arquivadoEm: fv.serverTimestamp(), arquivadoPor: eu });
    b.delete(ref(db));
    await b.commit();
  };
  const lista = [];

  const subs = card.subtarefas || [];
  if (subs.length) {
    lista.push({ nome: "avançar etapa (clique no card)", fazer: (db) => ref(db).update({
      subtarefas: subs.map((s, i) => (i === 0 ? { ...s, estado: proximoEstado(s.estado) } : s)),
      atualizadoEm: fv.serverTimestamp() }) });
  }

  const i = colunas.indexOf(card.coluna);
  const destino = colunas[i + 1] ?? colunas[i - 1];
  if (destino) {
    lista.push({ nome: "mover de lista", fazer: (db) => ref(db).update({
      coluna: destino, atualizadoEm: fv.serverTimestamp(), ...carimbo(card.coluna, destino) }) });
  }

  if (!card.responsavelEmail) {
    lista.push({ nome: "pegar para mim", fazer: (db) => ref(db).update({
      responsavel: nomeDoEmail(eu), responsavelEmail: eu, atualizadoEm: fv.serverTimestamp() }) });
  }

  lista.push({ nome: "salvar o modal (edição)", fazer: (db) => ref(db).update({
    titulo: card.titulo, descricao: (card.descricao || "").trim(), departamento: card.departamento || "",
    responsavel: card.responsavel || "", responsavelEmail: card.responsavelEmail || "",
    prioridade: PRIORIDADES.includes(card.prioridade) ? card.prioridade : "media",
    subtarefas: subs.slice(0, 10), inicioPrevisto: card.inicioPrevisto || "",
    fimPrevisto: card.fimPrevisto || "", atualizadoEm: fv.serverTimestamp() }) });

  lista.push({ nome: "finalizar", fazer: arquivar("cards_finalizados", "finalizado") });
  lista.push({ nome: "cancelar", fazer: arquivar("cards_cancelados", "cancelado") });

  lista.push({ nome: "auditoria: registrar alteração", fazer: (db) => db.collection("kanban_auditoria").add(
    registroAuditoria(fv, card, id, eu, { acao: "alterou", alvo: "tarefa", campo: "titulo", de: card.titulo || "", para: card.titulo || "" })) });
  if (subs.length) {
    lista.push({ nome: "auditoria: registrar etapa", fazer: (db) => db.collection("kanban_auditoria").add(
      registroAuditoria(fv, card, id, eu, { acao: "sub_estado", alvo: "subtarefa", campo: subs[0].nome || "", de: "a fazer", para: "fazendo" })) });
  }
  return lista;
}

// main:js/kanban.js salvar() sem cardId: criar uma tarefa nova no departamento.
export function gravacaoCriar({ departamento, colunas, eu, fv }) {
  return { nome: `criar tarefa em ${departamento}`, fazer: (db) => db.collection("kanban_cards").add({
    titulo: "Tarefa do ensaio", descricao: "", departamento, responsavel: "", responsavelEmail: "",
    prioridade: "media", subtarefas: [], inicioPrevisto: "", fimPrevisto: "",
    atualizadoEm: fv.serverTimestamp(), coluna: colunas[0], criadoEm: fv.serverTimestamp(), criadoPor: eu }) };
}

// main:js/relatorio.js restaurar(): volta um card arquivado para o quadro.
export function gravacaoRestaurar({ colecao, id, card, colunas, fv }) {
  const final = colunas[colunas.length - 1];
  return { nome: `restaurar de ${colecao}`, fazer: async (db) => {
    const b = db.batch();
    b.set(db.doc(`kanban_cards/${id}`), {
      titulo: card.titulo || "", descricao: card.descricao || "", coluna: card.coluna || "",
      departamento: card.departamento || "", responsavel: card.responsavel || "",
      responsavelEmail: card.responsavelEmail || "", prioridade: card.prioridade || "media",
      inicioPrevisto: card.inicioPrevisto || "", fimPrevisto: card.fimPrevisto || "",
      finalizadoEm: card.coluna === final ? fv.serverTimestamp() : null,
      criadoPor: card.criadoPor || "", criadoEm: card.criadoEm || null,
      subtarefas: card.subtarefas || [], atualizadoEm: fv.serverTimestamp() });
    b.delete(db.doc(`${colecao}/${id}`));
    await b.commit();
  } };
}

// main:js/admin.js: aprovar pedido, salvar acesso, listas e etapas-padrao do departamento.
export function gravacoesDeAdmin({ pendente, departamentoId, departamento, dep, fv }) {
  const acesso = (db) => db.doc(`kanban_acessos/${pendente}`);
  return [
    { nome: `aprovar pedido de acesso em ${departamento}`, fazer: (db) => acesso(db).update({
      departamentos: [departamento], departamentoSolicitado: fv.delete(), solicitadoEm: fv.delete(), atualizadoEm: fv.serverTimestamp() }) },
    { nome: `salvar acesso (formulário) em ${departamento}`, fazer: (db) => acesso(db).set({
      email: pendente, departamentos: [departamento], admin: false, supervisor: false, atualizadoEm: fv.serverTimestamp(),
      departamentoSolicitado: fv.delete(), solicitadoEm: fv.delete() }, { merge: true }) },
    { nome: `salvar listas de ${departamento}`, fazer: (db) => db.doc(`kanban_departamentos/${departamentoId}`).update({
      colunas: dep.colunas || [], atualizadoEm: fv.serverTimestamp() }) },
    { nome: `salvar etapas-padrão de ${departamento}`, fazer: (db) => db.doc(`kanban_departamentos/${departamentoId}`).update({
      subtarefasPadrao: dep.subtarefasPadrao || [], atualizadoEm: fv.serverTimestamp() }) },
  ];
}

// main:js/auth.js: quem ainda nao tem cadastro pede acesso (cria o proprio doc);
// quem tem cadastro sem departamento troca o pedido.
export function gravacoesDePedido({ novo, pendente, departamento, fv }) {
  return [
    { nome: "pedir acesso (primeiro login)", quem: novo, fazer: (db) => db.doc(`kanban_acessos/${novo}`).set({
      email: novo, departamentos: [], departamentoSolicitado: departamento, admin: false, supervisor: false,
      autocadastro: true, solicitadoEm: fv.serverTimestamp(), criadoEm: fv.serverTimestamp(), atualizadoEm: fv.serverTimestamp() }) },
    { nome: "trocar o pedido de acesso", quem: pendente, fazer: (db) => db.doc(`kanban_acessos/${pendente}`).update({
      departamentoSolicitado: departamento, solicitadoEm: fv.serverTimestamp(), atualizadoEm: fv.serverTimestamp() }) },
  ];
}

// main:js/kanban.js (escuta do quadro) + main:js/subtarefas.js lerSubtarefas: o card como a
// tela da main o le. E esse objeto que ela regrava ao mover, finalizar, avancar etapa...
export function cardComoAMainLe(d) {
  const subs = (Array.isArray(d.subtarefas) ? d.subtarefas : [])
    .filter((s) => s && typeof s.nome === "string")
    .map((s, i) => ({
      id: typeof s.id === "string" && s.id ? s.id : `s${i + 1}`,
      nome: s.nome.trim(),
      estado: ESTADOS.includes(s.estado) ? s.estado : "pendente",
      comentario: typeof s.comentario === "string" ? s.comentario.slice(0, 100) : "",
    }))
    .filter((s) => s.nome)
    .slice(0, 10);
  return {
    titulo: d.titulo || "", descricao: d.descricao || "", coluna: d.coluna || "",
    departamento: d.departamento || "", responsavel: d.responsavel || "",
    responsavelEmail: (d.responsavelEmail || "").toLowerCase(),
    prioridade: PRIORIDADES.includes(d.prioridade) ? d.prioridade : "media",
    inicioPrevisto: typeof d.inicioPrevisto === "string" ? d.inicioPrevisto : "",
    fimPrevisto: typeof d.fimPrevisto === "string" ? d.fimPrevisto : "",
    finalizadoEm: d.finalizadoEm || null, criadoPor: (d.criadoPor || "").toLowerCase(),
    subtarefas: subs, criadoEm: d.criadoEm || null, atualizadoEm: d.atualizadoEm || null,
  };
}

// main:js/admin.js: cadastrar acesso novo (setDoc merge num e-mail sem cadastro = create),
// remover acesso (deleteDoc) e criar departamento (addDoc).
export function gravacoesDeCadastro({ novoAcesso, membro, departamento, fv }) {
  return [
    { nome: `cadastrar acesso novo em ${departamento}`, fazer: (db) => db.doc(`kanban_acessos/${novoAcesso}`).set({
      email: novoAcesso, departamentos: [departamento], admin: false, supervisor: false, atualizadoEm: fv.serverTimestamp(),
      departamentoSolicitado: fv.delete(), solicitadoEm: fv.delete(), criadoEm: fv.serverTimestamp() }, { merge: true }) },
    { nome: `remover acesso de ${departamento}`, fazer: (db) => db.doc(`kanban_acessos/${membro}`).delete() },
    { nome: `criar departamento (${departamento})`, fazer: (db) => db.collection("kanban_departamentos").add({
      nome: `ENSAIO_${departamento}`, criadoEm: fv.serverTimestamp(), atualizadoEm: fv.serverTimestamp() }) },
  ];
}

// main:js/admin.js renomearDepartamento e excluirDepartamento: lotes que mexem no
// departamento, em TODAS as tarefas dele e nos acessos que o tem.
export function gravacoesDoDepartamento({ departamentoId, nome, cardIds, vinculos, fv }) {
  const novo = `${nome}X`;
  return [
    { nome: `renomear departamento ${nome} (lote com ${cardIds.length} tarefa(s) e ${vinculos.length} acesso(s))`, fazer: async (db) => {
      const b = db.batch();
      b.update(db.doc(`kanban_departamentos/${departamentoId}`), { nome: novo, atualizadoEm: fv.serverTimestamp() });
      for (const id of cardIds) b.update(db.doc(`kanban_cards/${id}`), { departamento: novo });
      for (const a of vinculos) b.update(db.doc(`kanban_acessos/${a.email}`), {
        departamentos: a.departamentos.map((n) => (n === nome ? novo : n)), atualizadoEm: fv.serverTimestamp() });
      await b.commit();
    } },
    { nome: `excluir departamento ${nome} (lote com ${vinculos.length} acesso(s))`, fazer: async (db) => {
      const b = db.batch();
      b.delete(db.doc(`kanban_departamentos/${departamentoId}`));
      for (const a of vinculos) b.update(db.doc(`kanban_acessos/${a.email}`), {
        departamentos: a.departamentos.filter((n) => n !== nome), atualizadoEm: fv.serverTimestamp() });
      await b.commit();
    } },
  ];
}

// main:levantamento/js/operacoes.js opsSalvarSistema (padrao com possui e observacao)
// e opsSalvarItemCatalogo (subitem com perguntar), gravados pela tela de cadastro.
// Ids proprios do ensaio: nao mexem nos sistemas e itens de verdade.
export function gravacoesDoLevantamento() {
  const R = "levantamento/dados";
  return [
    { nome: "salvar sistema (padrão com possui)", recusaAprovada: "padrão do sistema virou lista de marcar (aprovado em 22/12/2026)",
      preparar: { [`${R}/sistemas/ensaio-sis`]: null, [`${R}/sistemas/ensaio-sis/padraoItens/ensaio-i`]: null,
        [`${R}/sistemas/ensaio-sis/padraoSubitens/ensaio-s`]: null },
      fazer: async (db) => {
        const b = db.batch();
        b.set(db.doc(`${R}/sistemas/ensaio-sis`), { nome: "ENSAIO" });
        b.set(db.doc(`${R}/sistemas/ensaio-sis/padraoItens/ensaio-i`), { possui: 1, observacao: "" });
        b.set(db.doc(`${R}/sistemas/ensaio-sis/padraoSubitens/ensaio-s`), { itemId: "ensaio-i", possui: 2, observacao: "" });
        await b.commit();
      } },
    { nome: "salvar item do catálogo (subitem com perguntar)", recusaAprovada: "",
      preparar: { [`${R}/catalogoItens/ensaio-i`]: null, [`${R}/catalogoItens/ensaio-i/catalogoSubitens/ensaio-s`]: null },
      fazer: async (db) => {
        const b = db.batch();
        b.set(db.doc(`${R}/catalogoItens/ensaio-i`), { descricao: "ENSAIO", tipoItem: 1, temAtualizado: true, observacao: "" });
        b.set(db.doc(`${R}/catalogoItens/ensaio-i/catalogoSubitens/ensaio-s`), { descricao: "ENSAIO SUB", perguntar: true });
        await b.commit();
      } },
  ];
}
