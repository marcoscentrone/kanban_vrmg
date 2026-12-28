// Checklist da migracao: cadastro (etapas e tarefas) e as respostas de cada projeto.
// Modulo puro (sem Firebase): usado pelas telas e pelos testes.
import { moverItem } from "./catalogo.js";

export const MAX_ETAPAS = 30;
export const MAX_TEXTO = 255;
export const MAX_OBS = 5000;

const ETAPAS_INICIAIS = [
  ["Após Importar | Antes de Validar", [
    "TOTAIS DE PRODUTO",
    "TOTAIS DE CLIENTE PREFERENCIAL",
    "TOTAIS DE CLIENTE EVENTUAL",
    "TOTAIS DE CONVENIADO",
    "TOTAIS DE CREDITO ROTATIVO",
    "TOTAIS DE CONTAS A PAGAR",
    "TOTAIS DE CONTAS A RECEBER",
    "TOTAIS DE TRANSACAO CONVENIADO",
    "CODIGO ATUAL NULL PRODUTO",
    "CODIGO ATUAL NULL FORNECEDOR",
    "CODIGO ATUAL NULL CLIENTE PREFERENCIAL",
    "CODIGO ATUAL NULL CLIENTE EVENTUAL",
    "CODIGO ATUAL NULL CONVENIADO",
    "CODIGO ATUAL NULL CREDITO ROTATIVO",
    "CODIGO ATUAL NULL CONTAS A PAGAR",
    "CODIGO ATUAL NULL CONTAS A RECEBER",
    "CODIGO ATUAL NULL TRANSACAO CONVENIADO",
    "VERIFICAR [EANS DUPLICADOS]",
    "VERIFICAR SE MUITOS PRODUTOS TIVERAM ALTERACAO NO CODIGO DE BALANCA",
    "VERIFICAR DATA PRIMEIRA ENTRADA PRODUTO, CUSTO MEDIO COM E SEM IMPOSTO E CUSTO COM OU SEM IMPOSTO ZERADOS",
    "VERIFICAR SE TEM PRECO POR EAN - [PRECO ATACAREJO]",
    "VERIFICAR SE VEIO PRODUTOS SEM NCM, CEST OU NATUREZA RECEITA"
  ]],
  ["Após Validar | Antes de Atualizar", [
    "ENVIAR PLANILHAS DE PRODUTOS BALANCA",
    "ENVIAR PLANILHAS DE CLIENTE PREFERENCIAL COM LIMITE ZERADO",
    "ENVIAR PLANILHAS DE PRODUTOS SEM NCM, CEST OU NATUREZA RECEITA",
    "ENVIAR PLANILHAS DE PRODUTOS QUE TIVERAM CODIGO DE BALANCA ALTERADOS",
    "ENVIAR ACEITE DE MIGRACAO (MVR004)",
    "CONFIGURAR SERVIDOR DO BANCO DE DADOS DO CLIENTE: INSTALAR E CONFIGURAR POSTGRESQL, RESTAURAR BACKUP E CONFIGURAR AGENDA DE BACKUP",
    "REALIZAR UPDATE NA TABELA DATAPROCESSAMENTO",
    "COLOCAR ID DO FORNECEDOR NA LOJA",
    "COMPILAR VRIMPLANTACAO E TESTAR UMA ATUALIZACAO",
    "DELETAR CREDITO ROTATIVO",
    "DELETAR CHEQUE",
    "DELETAR TRANSACAO CONVENIDADO",
    "DELETAR TRANSACAO CONTAS A PAGAR",
    "DELETAR TRANSACAO CONTAS A RECEBER"
  ]],
  ["Antes da Virada", [
    "CONFIRMAR ASSINATURA DO MVR004",
    "CONFIRMAR RETORNO A PLANILHA DE PRODUTO DE BALANCA",
    "CONFIRMAR RETORNO A PLANILHA DE CLIENTE PREFERENCIAL COM LIMITE ZERADO",
    "AJUSTAR PRODUTOS BALANCA",
    "AJUSTAR PRODUTOS LIMITES DOS CLIENTES PREFERENCIAIS"
  ]],
  ["Durante a Virada", [
    "GERAR BACKUP E GUARDAR NO DRIVE DO PROJETO",
    "ATUALIZAR BASE DE DADOS",
    "VERIFICAR NOVAMENTE CODIGO ATUAL NULL DE CADA ITEM",
    "REALIZAR UPDATE PADRAO NA TABELA DE PRODUTO",
    "REALIZAR UPDATE PADRAO NA TABELA DE PRODUTOCOMPLEMENTO REFERENTE A FLAG EMITE ETIQUETA",
    "REALIZAR UPDATE PADRAO NA TABELA DE FORNECEDOR",
    "REALIZAR UPDATE PADRAO NA TABELA DE CLIENTE PREFERENCIAL",
    "VERIFICAR A COLUNA DATAALTERACAO NA TABELA IMPLANTACAO.LOG_ATUALIZACAO",
    "VERIFICAR TABELA SPED",
    "FAZER UPDATE NO PRECO POR EAN"
  ]],
  ["Após Virada", [
    "ANEXAR MVR004 NO ARTIA",
    "REPROCESSAR VENDAS NA CONSISTENCIA"
  ]]
];

// As 53 atividades do sistema do Ruan (tipoprojetoatividade), na ordem dele
// (trocadas em 28/12/2026). Ids fixos: e1..e5, a01..a53.
export const CHECKLIST_INICIAL = (() => {
  let n = 0;
  return {
    etapas: ETAPAS_INICIAIS.map(([nome, tarefas], i) => ({
      id: `e${i + 1}`,
      nome,
      tarefas: tarefas.map((descricao) => ({ id: `a${String(++n).padStart(2, "0")}`, descricao }))
    }))
  };
})();

const textoOk = (t) => typeof t === "string" && t.trim().length >= 1 && t.length <= MAX_TEXTO;

// Lista de problemas; vazia = pode gravar.
export function validarCadastro(cad) {
  const erros = [];
  const etapas = cad && Array.isArray(cad.etapas) ? cad.etapas : null;
  if (!etapas) return ["Cadastro sem etapas."];
  if (etapas.length > MAX_ETAPAS) erros.push(`No máximo ${MAX_ETAPAS} etapas.`);
  const ids = new Set();
  const novoId = (id) => {
    if (typeof id !== "string" || !id || id.includes("/") || ids.has(id)) return false;
    ids.add(id);
    return true;
  };
  for (const e of etapas) {
    if (!novoId(e.id)) erros.push("Etapa com id inválido ou repetido.");
    if (!textoOk(e.nome)) erros.push(`O nome da etapa precisa ter de 1 a ${MAX_TEXTO} caracteres.`);
    for (const t of e.tarefas || []) {
      if (!novoId(t.id)) erros.push("Tarefa com id inválido ou repetido.");
      if (!textoOk(t.descricao)) erros.push(`A tarefa precisa ter de 1 a ${MAX_TEXTO} caracteres.`);
    }
  }
  return erros;
}

/* ---- Edicoes: sempre devolvem um cadastro novo ---- */

const etapasDe = (cad) => (cad && cad.etapas ? cad.etapas : []);
const comEtapas = (cad, etapas) => ({ ...(cad || {}), etapas });
const mudarEtapa = (cad, id, fn) => comEtapas(cad, etapasDe(cad).map((e) => (e.id === id ? fn(e) : e)));

export const comEtapa = (cad, id, nome) => comEtapas(cad, [...etapasDe(cad), { id, nome: nome.trim(), tarefas: [] }]);
export const renomearEtapa = (cad, id, nome) => mudarEtapa(cad, id, (e) => ({ ...e, nome: nome.trim() }));
export const semEtapa = (cad, id) => comEtapas(cad, etapasDe(cad).filter((e) => e.id !== id));
export const comTarefa = (cad, etapaId, id, descricao) =>
  mudarEtapa(cad, etapaId, (e) => ({ ...e, tarefas: [...e.tarefas, { id, descricao: descricao.trim() }] }));
export const renomearTarefa = (cad, etapaId, id, descricao) =>
  mudarEtapa(cad, etapaId, (e) => ({ ...e, tarefas: e.tarefas.map((t) => (t.id === id ? { ...t, descricao: descricao.trim() } : t)) }));
export const semTarefa = (cad, etapaId, id) =>
  mudarEtapa(cad, etapaId, (e) => ({ ...e, tarefas: e.tarefas.filter((t) => t.id !== id) }));

const reordenar = (lista, de, para, depois) => {
  const porId = new Map(lista.map((x) => [x.id, x]));
  return moverItem(lista.map((x) => x.id), de, para, depois).map((id) => porId.get(id));
};
export const moverEtapa = (cad, de, para, depois) => comEtapas(cad, reordenar(etapasDe(cad), de, para, depois));
// So dentro da etapa: se "para" nao esta nela, nada muda.
export const moverTarefa = (cad, etapaId, de, para, depois) =>
  mudarEtapa(cad, etapaId, (e) => ({ ...e, tarefas: reordenar(e.tarefas, de, para, depois) }));

/* ---- Aba do projeto ---- */

const linha = (tarefaId, descricao, r, inativa) => ({
  tarefaId,
  descricao,
  feito: !!(r && r.feito),
  data: (r && r.data) || "",
  observacao: (r && r.observacao) || "",
  inativa
});

// Blocos na ordem do cadastro. Resposta de tarefa que saiu do cadastro continua
// a mostra (inativa): no fim da etapa de mesmo nome ou num bloco com o nome copiado.
export function linhasDoChecklist(cad, respostas) {
  const resp = respostas || {};
  const usadas = new Set();
  const blocos = etapasDe(cad).map((e) => ({
    nome: e.nome,
    linhas: e.tarefas.map((t) => { usadas.add(t.id); return linha(t.id, t.descricao, resp[t.id], false); })
  }));
  for (const [id, r] of Object.entries(resp)) {
    if (usadas.has(id)) continue;
    const nome = r.etapa || "";
    let bloco = blocos.find((b) => b.nome === nome);
    if (!bloco) { bloco = { nome, linhas: [] }; blocos.push(bloco); }
    bloco.linhas.push(linha(id, r.descricao || "", r, true));
  }
  return blocos;
}

// Documento da resposta depois de mudar um campo (sem atualizadoEm, que e do servidor).
// Marcar SIM sem data preenche com hoje; voltar para NAO mantem a data.
export function respostaNova({ projetoId, etapa, descricao, antes, campo, valor, hoje }) {
  const r = {
    projetoId, etapa, descricao,
    feito: !!(antes && antes.feito),
    data: (antes && antes.data) || "",
    observacao: (antes && antes.observacao) || ""
  };
  if (campo === "feito") {
    r.feito = !!valor;
    if (r.feito && !r.data) r.data = hoje;
  } else if (campo === "data") {
    r.data = valor || "";
  } else if (campo === "observacao") {
    r.observacao = (valor || "").trim();
  }
  return r;
}

export function hojeISO(d = new Date()) {
  const dois = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
}

// A pessoa esta num campo de digitar (texto ou data) dentro da area? Entao o
// redesenho espera ela sair do campo: redesenhar no meio faria o navegador nao
// gravar o que foi digitado.
export function digitandoEm(area, ativo) {
  return !!ativo && ativo.tagName === "INPUT" && area.contains(ativo);
}
