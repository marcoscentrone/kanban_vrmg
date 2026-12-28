// Levantamento: constantes, caminhos no Firestore e validacoes.
// Modulo puro (sem Firebase): usado pelas telas e pelos testes.

export const DEPARTAMENTO = "MIGRACAO";
// Prefixo das colecoes: "" em producao. O ambiente de teste (ambiente-teste/gerar.mjs)
// troca esta linha por "teste_", e todas as colecoes passam a ser teste_<nome>.
export const PREFIXO = "";
const c = (nome) => PREFIXO + nome;
// Nome de uma colecao/subcolecao com o prefixo do ambiente (use nas consultas).
export const colecao = c;

export const RAIZ = `${c("levantamento")}/dados`;

// ---- Tabelas fixas (mesmos ids e descricoes do sistema antigo) ----
// 0: aguardando liberacao (sem responsavel e sem card); 1: liberado (com card).
export const SIT_CADASTRADO = 0;
export const SIT_LIBERADO = 1;
export const SIT_CONCLUIDO = 2;
export const SIT_CANCELADO = 3;

export const RESP_SIM = 1;
export const RESP_NAO = 2;
export const RESP_VERIFICAR = 3;

export const SITUACOES_PROJETO = [
  { id: SIT_CADASTRADO, descricao: "CADASTRADO" },
  { id: SIT_LIBERADO, descricao: "LIBERADO" },
  { id: SIT_CONCLUIDO, descricao: "CONCLUIDO" },
  { id: SIT_CANCELADO, descricao: "CANCELADO" }
];
// Atividades (sem uso na fase 2: o roteiro vem das subtarefas do card).
export const SITUACOES_ATIVIDADE = [
  { id: 0, descricao: "NAO INICIADO" },
  { id: 1, descricao: "EM ANDAMENTO" },
  { id: 2, descricao: "CONCLUIDO" }
];
export const RESPOSTAS = [
  { id: RESP_SIM, descricao: "SIM" },
  { id: RESP_NAO, descricao: "NAO" },
  { id: RESP_VERIFICAR, descricao: "VERIFICAR" }
];
export const MODELOS_BANCO = [
  { id: 1, descricao: "LOCAL" },
  { id: 2, descricao: "NUVEM" }
];
export const PERIODOS = [
  { id: 1, descricao: "MANHA" },
  { id: 2, descricao: "TARDE" },
  { id: 3, descricao: "NOITE" },
  { id: 4, descricao: "SOBRE AGENDAMENTO" }
];
export const REGIMES = [
  { id: 1, descricao: "SIMPLES NACIONAL" },
  { id: 2, descricao: "LUCRO REAL" },
  { id: 3, descricao: "LUCRO PRESUMIDO" }
];
export const TIPOS_ITEM = [
  { id: 1, descricao: "PADRAO" },
  { id: 2, descricao: "PERSONALIZADA" }
];

// ---- Caminhos ----
export const caminhoProjeto = (id) => `${RAIZ}/${c("projetos")}/${id}`;
export const caminhoAtividade = (pid, aid) => `${caminhoProjeto(pid)}/${c("atividades")}/${aid}`;
export const caminhoItemProjeto = (pid, itemId) => `${caminhoProjeto(pid)}/${c("itens")}/${itemId}`;
export const caminhoSubitemProjeto = (pid, subId) => `${caminhoProjeto(pid)}/${c("subitens")}/${subId}`;
export const caminhoChecklistProjeto = (pid, tid) => `${caminhoProjeto(pid)}/${c("checklist")}/${tid}`;
export const caminhoChecklist = () => `${RAIZ}/${c("checklist")}/atual`;
export const caminhoSenha = (pid) => `${caminhoProjeto(pid)}/${c("privado")}/senhaBanco`;
export const caminhoTipo = (id) => `${RAIZ}/${c("tiposProjeto")}/${id}`;
export const caminhoModelo = (tipoId, mid) => `${caminhoTipo(tipoId)}/${c("atividadesModelo")}/${mid}`;
export const caminhoSistema = (id) => `${RAIZ}/${c("sistemas")}/${id}`;
// Sistema "Padrão": todo o cadastro de Itens e Subitens; ninguem exclui (regra).
export const SISTEMA_PADRAO = "padrao";
export const NOME_SISTEMA_PADRAO = "Padrão";
export const caminhoPadraoItem = (sid, itemId) => `${caminhoSistema(sid)}/${c("padraoItens")}/${itemId}`;
export const caminhoPadraoSubitem = (sid, subId) => `${caminhoSistema(sid)}/${c("padraoSubitens")}/${subId}`;
// Observacao do item/subitem naquele sistema (so existe com texto).
export const caminhoObsItem = (sid, itemId) => `${caminhoSistema(sid)}/${c("obsItens")}/${itemId}`;
export const caminhoObsSubitem = (sid, subId) => `${caminhoSistema(sid)}/${c("obsSubitens")}/${subId}`;
export const caminhoCatalogoItem = (id) => `${RAIZ}/${c("catalogoItens")}/${id}`;
export const caminhoCatalogoSubitem = (itemId, subId) => `${caminhoCatalogoItem(itemId)}/${c("catalogoSubitens")}/${subId}`;
export const caminhoAuditoria = (id) => `${RAIZ}/${c("auditoria")}/${id}`;

// ---- CNPJ ----
export function normalizarCnpj(valor) {
  return valor == null ? "" : String(valor).replace(/\D/g, "");
}

function digitoCnpj(base, pesoInicial) {
  let total = 0;
  let peso = pesoInicial;
  for (const d of base) {
    total += Number(d) * peso;
    peso -= 1;
    if (peso === 1) peso = 9;
  }
  const resto = total % 11;
  return resto < 2 ? 0 : 11 - resto;
}

export function validarCnpj(valor) {
  const d = normalizarCnpj(valor);
  if (d.length !== 14 || new Set(d).size === 1) return false;
  return Number(d[12]) === digitoCnpj(d.slice(0, 12), 5)
    && Number(d[13]) === digitoCnpj(d.slice(0, 13), 6);
}

// ---- Card do Kanban ----
export const LIMITE_TITULO_CARD = 200;
export function tituloCard(razaoSocial) {
  return `Migração - ${String(razaoSocial ?? "").trim()}`.slice(0, LIMITE_TITULO_CARD);
}

// ---- Datas de calendario: "AAAA-MM-DD" ou "" ----
export function dataTexto(valor) {
  if (valor == null || valor === "") return "";
  if (typeof valor === "string" && /^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor;
  throw new Error(`Data inválida: ${valor}`);
}
