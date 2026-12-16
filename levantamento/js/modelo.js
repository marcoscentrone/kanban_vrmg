// Levantamento: constantes, caminhos no Firestore e validacoes.
// Modulo puro (sem Firebase): usado pelas telas e pelos testes.

export const DEPARTAMENTO = "MIGRACAO";
export const RAIZ = "levantamento/dados";

// ---- Tabelas fixas (mesmos ids e descricoes do sistema antigo) ----
export const SIT_NAO_INICIADO = 0;
export const SIT_EM_ANDAMENTO = 1;
export const SIT_CONCLUIDO = 2;
export const SIT_CANCELADO = 3;

export const RESP_SIM = 1;
export const RESP_NAO = 2;
export const RESP_VERIFICAR = 3;

export const SITUACOES_PROJETO = [
  { id: SIT_NAO_INICIADO, descricao: "NAO INICIADO" },
  { id: SIT_EM_ANDAMENTO, descricao: "EM ANDAMENTO" },
  { id: SIT_CONCLUIDO, descricao: "CONCLUIDO" },
  { id: SIT_CANCELADO, descricao: "CANCELADO" }
];
export const SITUACOES_ATIVIDADE = SITUACOES_PROJETO.slice(0, 3);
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
export const caminhoProjeto = (id) => `${RAIZ}/projetos/${id}`;
export const caminhoAtividade = (pid, aid) => `${caminhoProjeto(pid)}/atividades/${aid}`;
export const caminhoItemProjeto = (pid, itemId) => `${caminhoProjeto(pid)}/itens/${itemId}`;
export const caminhoSubitemProjeto = (pid, subId) => `${caminhoProjeto(pid)}/subitens/${subId}`;
export const caminhoSenha = (pid) => `${caminhoProjeto(pid)}/privado/senhaBanco`;
export const caminhoTipo = (id) => `${RAIZ}/tiposProjeto/${id}`;
export const caminhoModelo = (tipoId, mid) => `${caminhoTipo(tipoId)}/atividadesModelo/${mid}`;
export const caminhoSistema = (id) => `${RAIZ}/sistemas/${id}`;
export const caminhoPadraoItem = (sid, itemId) => `${caminhoSistema(sid)}/padraoItens/${itemId}`;
export const caminhoPadraoSubitem = (sid, subId) => `${caminhoSistema(sid)}/padraoSubitens/${subId}`;
export const caminhoCatalogoItem = (id) => `${RAIZ}/catalogoItens/${id}`;
export const caminhoCatalogoSubitem = (itemId, subId) => `${caminhoCatalogoItem(itemId)}/catalogoSubitens/${subId}`;
export const caminhoAuditoria = (id) => `${RAIZ}/auditoria/${id}`;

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
