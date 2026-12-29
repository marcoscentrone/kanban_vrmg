// Abas da planilha "Salvar em Excel" do projeto: Dados, Itens do sistema e Checklist.
// Modulo puro: a tela junta os dados ja carregados e este modulo so arruma as linhas.
import { dataBr } from "./negocio.js";

const simNao = (v) => (v ? "SIM" : "NÃO");
const EXCLUIDO = " (excluído do cadastro)";
const CAB_CHECKLIST = ["Atividade", "Feito", "Data", "Observação"];

/**
 * dados: [[campo, valor]]; itens: [{ item, inativo, subitens: [{ subitem, migrado, inativo }] }]
 * (ja na ordem da tela); checklist: blocos de linhasDoChecklist, ou null se nao ha cadastro.
 */
export function abasDoProjeto({ dados, itens, checklist }) {
  // Uma linha por item: subitens com Migrado marcado numa coluna, todos os outros na outra.
  const linhasItens = [["Item", "Subitem Migrado", "Subitem Não Migrado"]];
  for (const it of itens) {
    const subs = it.subitens || [];
    const nomeSub = (s) => s.subitem + (s.inativo ? EXCLUIDO : "");
    linhasItens.push([it.item + (it.inativo ? EXCLUIDO : ""),
      subs.filter((s) => s.migrado).map(nomeSub).join(", "),
      subs.filter((s) => !s.migrado).map(nomeSub).join(", ")]);
  }
  // Checklist em blocos: titulo da etapa mesclado, cabecalho, atividades com borda
  // e uma linha em branco entre as etapas.
  const linhasCk = [];
  const mesclar = [];
  if (!checklist) linhasCk.push(["O checklist ainda não foi cadastrado."]);
  for (const b of checklist || []) {
    if (linhasCk.length) linhasCk.push([]);
    mesclar.push(`A${linhasCk.length + 1}:D${linhasCk.length + 1}`);
    linhasCk.push([b.nome || "", "", "", ""].map((v) => ({ v, s: "titulo" })));
    linhasCk.push(CAB_CHECKLIST.map((v) => ({ v, s: "cabecalho" })));
    for (const l of b.linhas) {
      linhasCk.push([l.descricao + (l.inativa ? " (saiu do cadastro)" : ""), simNao(l.feito),
        l.data ? dataBr(l.data) : "", l.observacao || ""].map((v) => ({ v, s: "borda" })));
    }
  }
  return [
    { nome: "Dados", linhas: [["Campo", "Valor"], ...dados] },
    { nome: "Itens do sistema", linhas: linhasItens },
    { nome: "Checklist", linhas: linhasCk, semCabecalho: true, mesclar }
  ];
}

/** "Levantamento - <razao social> - dd-mm-aaaa.xlsx", sem caracteres que o Windows recusa. */
export function nomeDoArquivo(razao, quando = new Date()) {
  const nome = String(razao || "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim() || "projeto";
  const d = (n) => String(n).padStart(2, "0");
  return `Levantamento - ${nome} - ${d(quando.getDate())}-${d(quando.getMonth() + 1)}-${quando.getFullYear()}.xlsx`;
}
