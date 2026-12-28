// Levantamento: gravacoes que envolvem projeto + card, montadas como listas de
// operacoes { tipo: "set" | "update" | "delete", caminho, dados }.
// Modulo puro: a tela grava a lista num lote (executar.js) e os testes de
// regras executam a mesma lista no emulador.
import {
  SIT_CADASTRADO, SIT_LIBERADO, SIT_CONCLUIDO, SIT_CANCELADO,
  caminhoProjeto, caminhoAuditoria, caminhoItemProjeto, caminhoSubitemProjeto, caminhoChecklistProjeto, caminhoSenha, tituloCard,
  caminhoSistema, caminhoPadraoItem, caminhoPadraoSubitem, caminhoObsItem, caminhoObsSubitem, caminhoCatalogoItem, caminhoCatalogoSubitem,
  SISTEMA_PADRAO, NOME_SISTEMA_PADRAO
} from "./modelo.js";
import { montarCard } from "./negocio.js";
import { dadosParaArquivo } from "../../js/arquivo.js";

// Marca "hora do servidor": o executor troca por serverTimestamp().
export const AGORA = Object.freeze({ agora: true });

const set = (caminho, dados) => ({ tipo: "set", caminho, dados });
const update = (caminho, dados) => ({ tipo: "update", caminho, dados });
const del = (caminho) => ({ tipo: "delete", caminho });

function auditoria(auditId, { projetoId, projeto, acao, usuario }) {
  return set(caminhoAuditoria(auditId), {
    projetoId,
    projetoNome: projeto.razaoSocial || "",
    responsavelEmail: projeto.responsavelEmail || "",
    acao,
    alvo: "projeto",
    campo: "",
    de: "",
    para: "",
    porNome: usuario.nome || "",
    porEmail: usuario.email,
    em: AGORA
  });
}

// Projeto novo. Com responsavel: nasce liberado, com o card no mesmo lote.
// Sem responsavel (so supervisor/admin): aguarda liberacao, sem card.
export function opsCriarProjeto({ projetoId, cardId, auditId, dados, responsavel, departamento, usuario, col }) {
  const projeto = {
    razaoSocial: dados.razaoSocial,
    cnpj: dados.cnpj,
    situacao: responsavel ? SIT_LIBERADO : SIT_CADASTRADO,
    responsavelEmail: responsavel ? responsavel.email : "",
    responsavelNome: responsavel ? responsavel.nome : "",
    criadoPor: usuario.email,
    dataCadastro: AGORA,
    origem: { tipo: "manual", id: "" },
    dataInicio: dados.dataInicio || "",
    dataPrevista: dados.dataPrevista || ""
  };
  const ops = [];
  if (responsavel) {
    projeto.kanbanCardId = cardId;
    ops.push(set(caminhoProjeto(projetoId), projeto));
    ops.push(set(`${col.cards}/${cardId}`, montarCard({
      projetoId, razaoSocial: projeto.razaoSocial, responsavel,
      dataInicio: projeto.dataInicio, dataPrevista: projeto.dataPrevista,
      departamento, criadoPor: usuario.email, AGORA
    })));
  } else {
    ops.push(set(caminhoProjeto(projetoId), projeto));
  }
  ops.push(auditoria(auditId, { projetoId, projeto, acao: "criar", usuario }));
  return ops;
}

// Liberar = escolher o responsavel; o card nasce neste momento.
export function opsLiberar({ projetoId, projeto, cardId, responsavel, departamento, usuario, col }) {
  return [
    update(caminhoProjeto(projetoId), {
      situacao: SIT_LIBERADO, responsavelEmail: responsavel.email, responsavelNome: responsavel.nome,
      kanbanCardId: cardId, atualizadoEm: AGORA
    }),
    set(`${col.cards}/${cardId}`, montarCard({
      projetoId, razaoSocial: projeto.razaoSocial, responsavel,
      dataInicio: projeto.dataInicio, dataPrevista: projeto.dataPrevista,
      departamento, criadoPor: usuario.email, AGORA
    }))
  ];
}

// Campos que a edicao nunca regrava.
const FIXOS = new Set(["criadoPor", "dataCadastro", "origem", "kanbanCardId", "situacao", "atualizadoEm"]);

// Edicao do projeto: so os campos que mudaram (para nao apagar a edicao de
// outra pessoa). Projeto liberado leva titulo, datas e responsavel ao card.
export function opsEditarProjeto({ projetoId, antes, depois, col }) {
  const mudou = {};
  for (const k of Object.keys(depois)) {
    if (FIXOS.has(k)) continue;
    if (JSON.stringify(depois[k]) !== JSON.stringify(antes[k])) mudou[k] = depois[k];
  }
  if (!Object.keys(mudou).length) return [];
  const ops = [update(caminhoProjeto(projetoId), { ...mudou, atualizadoEm: AGORA })];

  if (antes.situacao === SIT_LIBERADO && antes.kanbanCardId) {
    const noCard = {};
    if ("razaoSocial" in mudou) noCard.titulo = tituloCard(mudou.razaoSocial);
    if ("dataInicio" in mudou) noCard.inicioPrevisto = mudou.dataInicio;
    if ("dataPrevista" in mudou) noCard.fimPrevisto = mudou.dataPrevista;
    if ("responsavelEmail" in mudou || "responsavelNome" in mudou) {
      noCard.responsavel = depois.responsavelNome || "";
      noCard.responsavelEmail = depois.responsavelEmail;
    }
    if (Object.keys(noCard).length) {
      ops.push(update(`${col.cards}/${antes.kanbanCardId}`, { ...noCard, atualizadoEm: AGORA }));
    }
  }
  return ops;
}

// Arquiva o card e fecha o projeto no mesmo lote.
function opsArquivar({ projetoId, projeto, card, auditId, usuario, col }, colArquivo, status, situacao, acao) {
  return [
    set(`${colArquivo}/${card.id}`, {
      ...dadosParaArquivo(card), status, arquivadoEm: AGORA, arquivadoPor: usuario.email
    }),
    del(`${col.cards}/${card.id}`),
    update(caminhoProjeto(projetoId), { situacao, atualizadoEm: AGORA }),
    auditoria(auditId, { projetoId, projeto, acao, usuario })
  ];
}

export function opsFinalizar(a) {
  return opsArquivar(a, a.col.finalizados, "finalizado", SIT_CONCLUIDO, "finalizar");
}

export function opsCancelar(a) {
  return opsArquivar(a, a.col.cancelados, "cancelado", SIT_CANCELADO, "cancelar");
}

// Restaurar o card (relatorio do Kanban) reabre o projeto no mesmo lote.
// Mesmos campos que o relatorio regrava hoje, mais o vinculo.
export function opsReabrir({ projetoId, cardArquivado: c, colArquivo, colunaFinalId, col }) {
  return [
    set(`${col.cards}/${c.id}`, {
      titulo: c.titulo || "",
      descricao: c.descricao || "",
      coluna: c.coluna || "",
      departamento: c.departamento || "",
      responsavel: c.responsavel || "",
      responsavelEmail: c.responsavelEmail || "",
      prioridade: c.prioridade || "media",
      inicioPrevisto: c.inicioPrevisto || "",
      fimPrevisto: c.fimPrevisto || "",
      finalizadoEm: c.coluna === colunaFinalId ? AGORA : null,
      criadoPor: c.criadoPor || "",
      criadoEm: c.criadoEm || null,
      subtarefas: c.subtarefas || [],
      levantamentoId: projetoId,
      atualizadoEm: AGORA
    }),
    del(`${colArquivo}/${c.id}`),
    update(caminhoProjeto(projetoId), { situacao: SIT_LIBERADO, atualizadoEm: AGORA })
  ];
}

// Responsavel trocado no card (Kanban) vai junto para o projeto.
export function opsTrocarResponsavelCard({ card, novo, col }) {
  return [
    update(`${col.cards}/${card.id}`, { responsavel: novo.nome, responsavelEmail: novo.email, atualizadoEm: AGORA }),
    update(caminhoProjeto(card.levantamentoId), { responsavelEmail: novo.email, responsavelNome: novo.nome, atualizadoEm: AGORA })
  ];
}

// Salvar o modal do Kanban num card ligado: todos os campos do modal num unico
// update do card; responsavel trocado leva o projeto junto, no mesmo lote.
//   dados: campos do modal (sem atualizadoEm; este entra como AGORA).
export function opsSalvarCardLigado({ card, dados, col }) {
  const noCard = { ...dados, atualizadoEm: AGORA };
  if ((dados.responsavelEmail || "") === (card.responsavelEmail || "")) {
    return [update(`${col.cards}/${card.id}`, noCard)];
  }
  const novo = { email: dados.responsavelEmail, nome: dados.responsavel || "" };
  return opsTrocarResponsavelCard({ card, novo, col }).map((op) =>
    op.caminho === `${col.cards}/${card.id}` ? update(op.caminho, { ...op.dados, ...noCard }) : op);
}

// Apagar de verdade so existe para projeto aguardando liberacao (sem card).
export function opsExcluirCadastrado({ projetoId, itemIds = [], subitemIds = [], checklistIds = [] }) {
  return [
    ...itemIds.map((id) => del(caminhoItemProjeto(projetoId, id))),
    ...subitemIds.map((id) => del(caminhoSubitemProjeto(projetoId, id))),
    ...checklistIds.map((id) => del(caminhoChecklistProjeto(projetoId, id))),
    del(caminhoSenha(projetoId)),
    del(caminhoProjeto(projetoId))
  ];
}

// Uma marcacao na aba Itens: so o campo mexido (update). Item ainda sem
// documento nasce com o "possui" escolhido e as caixas desmarcadas.
export function opsMarcarItem({ projetoId, subitem = false, id, itemId, atual, campo, valor }) {
  const caminho = subitem ? caminhoSubitemProjeto(projetoId, id) : caminhoItemProjeto(projetoId, id);
  if (atual) return [update(caminho, { [campo]: valor })];
  if (campo !== "possui") throw new Error("Escolha o 'possui' antes de marcar o item.");
  const dados = subitem
    ? { projetoId, itemId, possui: valor, migrado: false, validado: false, observacao: "" }
    : { projetoId, possui: valor, migrado: false, validado: false, atualizado: false, observacao: "" };
  return [set(caminho, dados)];
}

// Cadastro "Itens e Subitens": o item e os subitens dele (id = id do catalogo).
// Subitem excluido sai do catalogo; nos projetos a linha dele fica inativa.
export function opsSalvarItemCatalogo({ itemId, dados, subitens = [], excluidos = [] }) {
  return [
    set(caminhoCatalogoItem(itemId), {
      descricao: dados.descricao, tipoItem: dados.tipoItem,
      temAtualizado: dados.temAtualizado !== false, observacao: dados.observacao || "",
      ...(Number.isInteger(dados.ordem) ? { ordem: dados.ordem } : {})
    }),
    ...subitens.map((s) => set(caminhoCatalogoSubitem(itemId, s.id),
      { descricao: s.descricao, ...(Number.isInteger(s.ordem) ? { ordem: s.ordem } : {}) })),
    ...excluidos.map((id) => del(caminhoCatalogoSubitem(itemId, id)))
  ];
}

// O sistema Padrao (todo o cadastro). A tela Sistemas cria quando ainda nao existe.
export function opsCriarSistemaPadrao() {
  return [set(caminhoSistema(SISTEMA_PADRAO), { nome: NOME_SISTEMA_PADRAO, padrao: true })];
}

// Excluir item do catalogo: os subitens e o item. Nos projetos as linhas ficam inativas.
export function opsExcluirItemCatalogo({ itemId, subitemIds = [] }) {
  return [...subitemIds.map((id) => del(caminhoCatalogoSubitem(itemId, id))), del(caminhoCatalogoItem(itemId))];
}

// Linhas novas da lista do projeto (saida de listaDoSistema ou "Incluir item").
export function opsListaDoProjeto({ projetoId, itens = {}, subitens = {} }) {
  return [
    ...Object.entries(itens).map(([id, r]) => set(caminhoItemProjeto(projetoId, id), { projetoId, ...r })),
    ...Object.entries(subitens).map(([id, r]) => set(caminhoSubitemProjeto(projetoId, id), { projetoId, ...r }))
  ];
}

// Tirar um subitem so do projeto (a tela so oferece se ninguem mexeu nele).
export function opsTirarSubitemDoProjeto({ projetoId, subitemId }) {
  return [del(caminhoSubitemProjeto(projetoId, subitemId))];
}

// Observacao por sistema (Obs antes/depois): texto novo ou mudado grava (sem
// espacos nas pontas); texto que ficou vazio apaga; igual nao mexe.
export function opsObsSistema({ sistemaId, antes, depois }) {
  const ops = [];
  const limpo = (t) => (t || "").trim();
  for (const [id, t] of depois.itens) {
    const novo = limpo(t), velho = limpo(antes.itens.get(id));
    if (novo === velho) continue;
    ops.push(novo ? set(caminhoObsItem(sistemaId, id), { observacao: novo }) : del(caminhoObsItem(sistemaId, id)));
  }
  for (const [id, s] of depois.subitens) {
    const novo = limpo(s.texto), velho = limpo(antes.subitens.get(id)?.texto);
    if (novo === velho) continue;
    ops.push(novo ? set(caminhoObsSubitem(sistemaId, id), { itemId: s.itemId, observacao: novo }) : del(caminhoObsSubitem(sistemaId, id)));
  }
  return ops;
}

// Excluir do projeto (x): o item e os subitens dele.
export function opsTirarDoProjeto({ projetoId, itemId, subitemIds = [] }) {
  return [...subitemIds.map((id) => del(caminhoSubitemProjeto(projetoId, id))), del(caminhoItemProjeto(projetoId, itemId))];
}

// Cadastro "Sistemas": nome, marca de "padrao para sistema novo" e a lista de
// marcar. Marcado grava; desmarcado apaga; o resto nao muda.
//   antes/depois: { itens: Set<itemId>, subitens: Map<subId, itemId> }
export function opsSalvarSistema({ sistemaId, nome, padrao = false, antes = {}, depois = {} }) {
  const ops = [set(caminhoSistema(sistemaId), { nome, padrao: !!padrao })];
  const itensAntes = antes.itens || new Set(), itensDepois = depois.itens || new Set();
  const subsAntes = antes.subitens || new Map(), subsDepois = depois.subitens || new Map();
  for (const id of itensDepois) if (!itensAntes.has(id)) ops.push(set(caminhoPadraoItem(sistemaId, id), {}));
  for (const id of itensAntes) if (!itensDepois.has(id)) ops.push(del(caminhoPadraoItem(sistemaId, id)));
  for (const [id, itemId] of subsDepois) {
    if (subsAntes.get(id) !== itemId) ops.push(set(caminhoPadraoSubitem(sistemaId, id), { itemId }));
  }
  for (const id of subsAntes.keys()) if (!subsDepois.has(id)) ops.push(del(caminhoPadraoSubitem(sistemaId, id)));
  return ops;
}
