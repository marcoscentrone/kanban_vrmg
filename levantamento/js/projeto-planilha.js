// Abas da planilha "Salvar em Excel" do projeto: Dados, Itens do sistema e Checklist.
// Modulo puro: a tela junta os dados ja carregados e este modulo so arruma as linhas.
import { RESPOSTAS, RESP_NAO } from "./modelo.js";
import { dataBr } from "./negocio.js";

const simNao = (v) => (v ? "SIM" : "NÃO");
const possuiTexto = (p) => {
  const r = RESPOSTAS.find((o) => o.id === p);
  return !r ? "—" : r.descricao === "NAO" ? "NÃO" : r.descricao;
};
const CAB_CHECKLIST = ["Etapa", "Atividade", "Feito", "Data", "Observação"];

/**
 * dados: [[campo, valor]]; itens: [{ item, possui, migrado, validado, atualizado, temAtualizado,
 * observacao, inativo, subitens: [{ subitem, possui, migrado, validado, observacao, inativo }] }]
 * (ja na ordem da tela); checklist: blocos de linhasDoChecklist, ou null se nao ha cadastro.
 */
export function abasDoProjeto({ dados, itens, checklist }) {
  const linhasItens = [["Item", "Subitem", "Possui", "Migrado", "Validado", "Atualizado", "Observação"]];
  for (const it of itens) {
    const nome = it.item + (it.inativo ? " (excluído do cadastro)" : "");
    linhasItens.push([nome, "", possuiTexto(it.possui), simNao(it.migrado), simNao(it.validado),
      it.temAtualizado === false ? "não se aplica" : simNao(it.atualizado), it.observacao || ""]);
    if (it.possui === RESP_NAO) continue; // NAO: a tela tambem nao mostra os subitens
    for (const s of it.subitens || []) {
      linhasItens.push([it.item, s.subitem + (s.inativo ? " (excluído do cadastro)" : ""), possuiTexto(s.possui),
        simNao(s.migrado), simNao(s.validado), "", s.observacao || ""]);
    }
  }
  const linhasCk = [CAB_CHECKLIST];
  if (!checklist) linhasCk.push(["O checklist ainda não foi cadastrado."]);
  else {
    for (const b of checklist) {
      for (const l of b.linhas) {
        linhasCk.push([b.nome, l.descricao + (l.inativa ? " (saiu do cadastro)" : ""), simNao(l.feito),
          l.data ? dataBr(l.data) : "", l.observacao || ""]);
      }
    }
  }
  return [
    { nome: "Dados", linhas: [["Campo", "Valor"], ...dados] },
    { nome: "Itens do sistema", linhas: linhasItens },
    { nome: "Checklist", linhas: linhasCk }
  ];
}

/** "Levantamento - <razao social> - dd-mm-aaaa.xlsx", sem caracteres que o Windows recusa. */
export function nomeDoArquivo(razao, quando = new Date()) {
  const nome = String(razao || "").replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim() || "projeto";
  const d = (n) => String(n).padStart(2, "0");
  return `Levantamento - ${nome} - ${d(quando.getDate())}-${d(quando.getMonth() + 1)}-${quando.getFullYear()}.xlsx`;
}
