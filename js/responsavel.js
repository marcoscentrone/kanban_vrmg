// E-mail do responsavel que vai no card. Funcao pura, testada em
// testes/kanban/responsavel.test.mjs.

const chave = (nome) => String(nome || "").trim().toLowerCase();

// Devolve o e-mail a gravar, "" quando o card fica sem responsavel, ou null
// quando nao da para saber de quem e o nome. Quem chama NAO grava com null: o
// usuario comum nao le a lista de pessoas, e gravar "" soltaria a tarefa dele
// para o departamento inteiro.
// pessoas: [{nome, email}]; usuario: {nome, email} de quem esta logado.
export function emailParaGravar({ nome, card, pessoas, usuario }) {
  const n = chave(nome);
  if (!n) return "";
  const mesmo = !!card && n === chave(card.responsavel);
  if (mesmo && card.responsavelEmail) return card.responsavelEmail;
  const pessoa = pessoas.find((p) => chave(p.nome) === n && p.email.includes("@"));
  if (pessoa) return pessoa.email.toLowerCase();
  if (usuario && n === chave(usuario.nome)) return usuario.email;
  return mesmo ? "" : null;
}

// Campos do modal da tarefa: so eles entram na comparacao (atualizadoEm e os
// demais campos de controle ficam de fora).
const CAMPOS_DO_MODAL = ["titulo", "descricao", "departamento", "responsavel", "responsavelEmail",
  "prioridade", "subtarefas", "inicioPrevisto", "fimPrevisto"];
const igual = (a, b) => JSON.stringify(a ?? "") === JSON.stringify(b ?? "");

// O que mudou entre o card e o que o modal vai gravar: { campo: valorNovo }.
// Vazio = nada a gravar.
export function camposMudados(card, dados) {
  return Object.fromEntries(CAMPOS_DO_MODAL
    .filter((k) => k in dados && !igual(card[k], dados[k]))
    .map((k) => [k, dados[k]]));
}
