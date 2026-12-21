// Levantamento: regras de negocio puras (sem Firebase), usadas pelas telas, pelo
// Kanban (card ligado) e pelos testes.
import {
  DEPARTAMENTO, RESP_SIM, RESP_VERIFICAR, SIT_CADASTRADO, SIT_LIBERADO, tituloCard, normalizarCnpj
} from "./modelo.js";
import { colunasDe } from "../../js/colunas.js";
import { lerPadroes, subtarefasIniciais } from "../../js/subtarefas.js";

// O que ainda impede finalizar o projeto (e o card ligado). Lista vazia = pode.
//   itens:    { [itemId]: { possui, migrado, validado, atualizado } }
//   subitens: { [subId]: { itemId, possui, migrado, validado } }
//   catalogo: { [itemId]: { descricao, temAtualizado, subitens: { [subId]: { descricao } } } }
export function pendenciasFinalizacao({ subtarefas, itens, subitens, catalogo, colunaCard, colunaFinal }) {
  const lista = [];
  if (colunaCard !== colunaFinal) lista.push("Mova o card para a última coluna do Kanban primeiro");

  for (const s of subtarefas || []) {
    if (s.estado !== "feito") lista.push(`Subtarefa "${s.nome}" não está feita`);
  }

  const subsPorItem = {};
  for (const [subId, s] of Object.entries(subitens || {})) {
    (subsPorItem[s.itemId] ||= []).push([subId, s]);
  }

  for (const [itemId, cat] of Object.entries(catalogo || {})) {
    const item = (itens || {})[itemId];
    if (!item) continue;
    const nome = cat.descricao;
    if (item.possui === RESP_VERIFICAR) {
      lista.push(`${nome}: possui está VERIFICAR`);
    } else if (item.possui === RESP_SIM) {
      const falta = faltando(item, cat.temAtualizado !== false);
      if (falta.length) lista.push(`${nome}: falta ${falta.join(", ")}`);
    } else {
      continue; // item NAO: ele e os subitens dele ficam fora da conta
    }

    for (const [subId, sub] of subsPorItem[itemId] || []) {
      const nomeSub = `${nome} › ${(cat.subitens || {})[subId]?.descricao ?? subId}`;
      if (sub.possui === RESP_VERIFICAR) lista.push(`${nomeSub}: possui está VERIFICAR`);
      else if (sub.possui === RESP_SIM) {
        const falta = faltando(sub, false);
        if (falta.length) lista.push(`${nomeSub}: falta ${falta.join(", ")}`);
      }
    }
  }
  return lista;
}

function faltando(r, cobraAtualizado) {
  const falta = [];
  if (!r.migrado) falta.push("migrar");
  if (!r.validado) falta.push("validar");
  if (cobraAtualizado && !r.atualizado) falta.push("atualizar");
  return falta;
}

// Item ja mexido por alguem: possui diferente do padrao, caixa marcada ou observacao.
export function itemPreenchido(registro, possuiPadraoAnterior) {
  if (!registro) return false;
  return registro.possui !== possuiPadraoAnterior
    || !!registro.migrado || !!registro.validado || !!registro.atualizado
    || !!(registro.observacao && String(registro.observacao).trim());
}

// Itens a gravar ao informar/trocar o sistema: so os ainda nao preenchidos
// recebem o "possui" do padrao novo. Idempotente (id = id do catalogo).
export function aplicarPadraoSistema({ itensAtuais, padraoAnterior, padraoNovo }) {
  const gravar = {};
  for (const [itemId, padrao] of Object.entries(padraoNovo || {})) {
    const atual = (itensAtuais || {})[itemId];
    const anterior = (padraoAnterior || {})[itemId]?.possui;
    if (atual && itemPreenchido(atual, anterior ?? atual.possui)) continue;
    if (atual && atual.possui === padrao.possui) continue;
    gravar[itemId] = { possui: padrao.possui, migrado: false, validado: false, atualizado: false, observacao: "" };
  }
  return gravar;
}

// Card do Kanban ligado ao projeto (mesmos campos que o quadro grava).
export function montarCard({ projetoId, razaoSocial, responsavel, dataInicio, dataPrevista, departamento, criadoPor, AGORA }) {
  return {
    titulo: tituloCard(razaoSocial),
    descricao: "",
    departamento: DEPARTAMENTO,
    coluna: colunasDe(departamento)[0].id,
    responsavel: responsavel.nome,
    responsavelEmail: responsavel.email,
    prioridade: "media",
    subtarefas: subtarefasIniciais(lerPadroes(departamento)),
    inicioPrevisto: dataInicio || "",
    fimPrevisto: dataPrevista || "",
    finalizadoEm: null,
    levantamentoId: projetoId,
    criadoPor,
    criadoEm: AGORA,
    atualizadoEm: AGORA
  };
}

// Divide gravacoes em lotes pequenos (limite de acessos das regras por lote).
export function emLotes(lista, tamanho = 6) {
  const lotes = [];
  for (let i = 0; i < (lista || []).length; i += tamanho) lotes.push(lista.slice(i, i + tamanho));
  return lotes;
}

// Nome a partir do e-mail, igual ao quadro ("marcos.centrone@..." -> "Marcos Centrone").
export function nomeDoEmail(email) {
  return (email || "")
    .split("@")[0]
    .split(/[._-]+/)
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join(" ");
}

// Situacao mostrada na lista de projetos: a coluna onde o card esta no quadro,
// ou a situacao do projeto quando ele nao esta no quadro.
export function situacaoNaLista(projeto, card, departamento) {
  if (projeto.situacao === 0) return "Cadastrado";
  if (projeto.situacao === 2) return "Finalizado";
  if (projeto.situacao === 3) return "Cancelado";
  if (!card) return "—";
  const col = colunasDe(departamento).find((c) => c.id === card.coluna);
  return col ? col.nome : "—";
}

// "11222333000181" -> "11.222.333/0001-81" (outros valores voltam como vieram).
export function formatarCnpj(cnpj) {
  const d = String(cnpj || "");
  return /^\d{14}$/.test(d) ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : d;
}

// "AAAA-MM-DD" -> "DD/MM/AAAA"; vazio vira "—".
export function dataBr(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "—";
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

// Lista de liberados: projeto finalizado ou cancelado sai dela. Ele so aparece
// quando a situacao dele e escolhida no filtro.
const ENCERRADOS = ["Finalizado", "Cancelado"];
export function mostrarNosLiberados(textoSituacao, filtroSituacao) {
  if (filtroSituacao) return textoSituacao === filtroSituacao;
  return !ENCERRADOS.includes(textoSituacao);
}

// Novo projeto com CNPJ de outro em andamento: texto da confirmacao, ou null.
// So avisa (o cliente pode ter uma segunda migracao). `projetos` sao os que a
// pessoa enxerga: usuario comum so ve os dele.
export function avisoCnpjRepetido(projetos, cnpj) {
  const alvo = normalizarCnpj(cnpj);
  if (!alvo) return null;
  const iguais = (projetos || []).filter((p) =>
    (p.situacao === SIT_CADASTRADO || p.situacao === SIT_LIBERADO) && normalizarCnpj(p.cnpj) === alvo);
  if (!iguais.length) return null;
  const linhas = iguais.map((p) => `- ${p.razaoSocial} (${p.responsavelNome ? `responsável: ${p.responsavelNome}` : "aguardando liberação"})`);
  return `Já existe projeto em andamento com este CNPJ:\n${linhas.join("\n")}\n\nCriar mesmo assim?`;
}
