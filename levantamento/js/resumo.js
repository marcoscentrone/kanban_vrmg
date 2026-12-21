// Resumo por CNPJ: nome, responsavel e situacao de cada projeto, lido por toda a
// equipe da MIGRACAO para avisar CNPJ repetido. A ficha do projeto continua so
// para o responsavel, a supervisao e o admin. Modulo puro (sem Firebase).
import {
  caminhoProjeto, normalizarCnpj, SIT_CADASTRADO, SIT_LIBERADO, SIT_CONCLUIDO, SIT_CANCELADO
} from "./modelo.js";

const CAMPOS = ["cnpj", "razaoSocial", "responsavelNome", "situacao"];
const SITUACAO = {
  [SIT_CADASTRADO]: "aguardando liberação",
  [SIT_LIBERADO]: "em andamento",
  [SIT_CONCLUIDO]: "finalizado",
  [SIT_CANCELADO]: "cancelado"
};

export function resumoDoProjeto(p) {
  return { cnpj: p.cnpj, razaoSocial: p.razaoSocial, responsavelNome: p.responsavelNome || "", situacao: p.situacao };
}

// Projetos cujo resumo precisa mudar depois de gravar estas operacoes.
export function projetosDasOps(ops) {
  const base = caminhoProjeto("");
  const gravar = new Set();
  const apagar = new Set();
  for (const op of ops) {
    if (!op.caminho.startsWith(base)) continue;
    const id = op.caminho.slice(base.length);
    if (id.includes("/")) continue; // itens, subitens, senha
    if (op.tipo === "delete") apagar.add(id);
    else if (op.tipo === "set" || CAMPOS.some((k) => k in op.dados)) gravar.add(id);
  }
  return { gravar: [...gravar], apagar: [...apagar] };
}

// Compara os projetos com os resumos gravados: o que falta, o que mudou e o que sobrou.
export function corrigirResumos(projetos, resumos) {
  const gravados = new Map(resumos.map((r) => [r.id, r]));
  const existe = new Set(projetos.map((p) => p.id));
  const gravar = projetos.map((p) => ({ id: p.id, dados: resumoDoProjeto(p) }))
    .filter(({ id, dados }) => { const g = gravados.get(id); return !g || CAMPOS.some((k) => g[k] !== dados[k]); });
  return { gravar, apagar: resumos.filter((r) => !existe.has(r.id)).map((r) => r.id) };
}

// Texto da confirmacao, ou null se nenhum outro projeto usa o CNPJ. So avisa: o
// cliente pode ter uma segunda migracao.
export function avisoCnpjRepetido(resumos, cnpj, ignorarId = "") {
  const alvo = normalizarCnpj(cnpj);
  if (!alvo) return null;
  const iguais = resumos.filter((r) => r.id !== ignorarId && normalizarCnpj(r.cnpj) === alvo);
  if (!iguais.length) return null;
  const linhas = iguais.map((r) =>
    `- ${r.razaoSocial} — ${SITUACAO[r.situacao] || "situação desconhecida"}, ${r.responsavelNome ? `com ${r.responsavelNome}` : "sem responsável"}`);
  return `Já existe projeto com este CNPJ:\n${linhas.join("\n")}\n\nDeseja continuar?`;
}
