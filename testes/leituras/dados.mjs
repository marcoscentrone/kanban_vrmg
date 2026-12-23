// Dados ficticios para o medidor de leituras. Os volumes sao suposicoes (ver
// docs/leituras.md), nao os do site no ar.
const D = "@vrbelohorizonte.com.br";
const PROJ = "levantamento/dados/projetos";
const dia = (n) => new Date(Date.UTC(2026, 11, 21) - n * 86400000).toISOString();

export const VOLUME = {
  departamentos: 4, pessoas: 25, cardsQuadro: 300, finalizados: 1000, cancelados: 300, auditoria: 800,
  catalogoItens: 60, catalogoSubitens: 30, sistemas: 10, projetosAbertos: 20, projetosEncerrados: 80
};

export function gerarDados() {
  const db = {};
  const deps = ["MIGRACAO", "COMERCIAL", "SUPORTE", "FINANCEIRO"];
  deps.forEach((nome, i) => { db[`kanban_departamentos/d${i}`] = { nome }; });
  const pessoas = ["ana", "beto", "caio", "dani", "eva"];
  db[`kanban_acessos/admin${D}`] = { email: "admin" + D, admin: true, supervisor: false, departamentos: [] };
  db[`kanban_acessos/sup${D}`] = { email: "sup" + D, admin: false, supervisor: true, departamentos: ["MIGRACAO"] };
  for (let i = 0; i < VOLUME.pessoas - 2; i++) {
    const nome = i < pessoas.length ? pessoas[i] : `p${i}`;
    db[`kanban_acessos/${nome}${D}`] = { email: nome + D, admin: false, supervisor: false, departamentos: [deps[i % 4]] };
  }
  const resp = (i) => (i % 4 === 0 ? pessoas[i % 5] : `p${(i % 18) + 5}`);
  const card = (i, extra) => ({
    titulo: `Tarefa ${i}`, descricao: "", coluna: ["demanda", "fazendo", "validacao", "finalizado"][i % 4],
    departamento: deps[i % 4], responsavel: resp(i), responsavelEmail: resp(i) + D, prioridade: "media",
    subtarefas: [], criadoPor: "sup" + D, criadoEm: dia(i % 200), atualizadoEm: dia(i % 30), ...extra
  });
  for (let i = 0; i < VOLUME.cardsQuadro; i++) db[`kanban_cards/k${i}`] = card(i);
  db["kanban_cards/solta"] = card(1, { responsavel: "Ze", responsavelEmail: "" });
  for (let i = 0; i < VOLUME.finalizados; i++) db[`cards_finalizados/f${i}`] = card(i, { status: "finalizado", arquivadoEm: dia(i % 720) });
  for (let i = 0; i < VOLUME.cancelados; i++) db[`cards_cancelados/c${i}`] = card(i, { status: "cancelado", arquivadoEm: dia(i % 720) });
  for (let i = 0; i < VOLUME.auditoria; i++) {
    db[`kanban_auditoria/a${i}`] = { tarefaId: `k${i % 300}`, tarefaTitulo: `Tarefa ${i}`, departamento: deps[i % 4],
      responsavelEmail: resp(i) + D, acao: "editar", campo: "titulo", de: "a", para: "b", porNome: "Sup", porEmail: "sup" + D, em: dia(i % 90) };
  }
  const R = "levantamento/dados";
  for (let i = 0; i < VOLUME.catalogoItens; i++) {
    db[`${R}/catalogoItens/i${i}`] = { descricao: `ITEM ${String(i).padStart(2, "0")}`, tipoItem: 1, temAtualizado: true, observacao: "" };
    if (i < VOLUME.catalogoSubitens) db[`${R}/catalogoItens/i${i}/catalogoSubitens/s${i}`] = { descricao: `SUB ${i}` };
  }
  db[`${R}/catalogoPronto/atual`] = { atualizadoEm: dia(0), itens: Array.from({ length: VOLUME.catalogoItens }, (_, i) => ({
    id: `i${i}`, descricao: `ITEM ${String(i).padStart(2, "0")}`, tipoItem: 1, temAtualizado: true, observacao: "",
    subitens: i < VOLUME.catalogoSubitens ? [{ id: `s${i}`, descricao: `SUB ${i}` }] : []
  })) };
  for (let s = 0; s < VOLUME.sistemas; s++) {
    db[`${R}/sistemas/sis${s}`] = { nome: `SISTEMA ${s}`, padrao: s === 0 };
    for (let i = 0; i < VOLUME.catalogoItens; i++) db[`${R}/sistemas/sis${s}/padraoItens/i${i}`] = {};
    for (let i = 0; i < VOLUME.catalogoSubitens; i++) db[`${R}/sistemas/sis${s}/padraoSubitens/s${i}`] = { itemId: `i${i}` };
  }
  const total = VOLUME.projetosAbertos + VOLUME.projetosEncerrados;
  for (let i = 0; i < total; i++) {
    const aberto = i < VOLUME.projetosAbertos;
    const situacao = aberto ? (i < 5 ? 0 : 1) : (i % 2 ? 2 : 3);
    const dono = situacao === 0 ? "" : pessoas[i % 2] + D;
    const id = `pr${i}`;
    const kid = `kl${i}`;
    db[`${PROJ}/${id}`] = { razaoSocial: `CLIENTE ${i}`, cnpj: String(11222333000100 + i).padStart(14, "0"), situacao,
      responsavelEmail: dono, responsavelNome: dono ? pessoas[i % 2] : "", criadoPor: "sup" + D, dataCadastro: dia(i),
      origem: { tipo: "manual", id: "" }, sistemaId: "sis1", ...(situacao ? { kanbanCardId: kid } : {}) };
    if (situacao === 1) db[`kanban_cards/${kid}`] = card(i, { departamento: "MIGRACAO", responsavelEmail: dono, responsavel: pessoas[i % 2], levantamentoId: id });
    if (situacao === 2) db[`cards_finalizados/${kid}`] = card(i, { departamento: "MIGRACAO", responsavelEmail: dono, levantamentoId: id });
    if (situacao === 3) db[`cards_cancelados/${kid}`] = card(i, { departamento: "MIGRACAO", responsavelEmail: dono, levantamentoId: id });
    if (situacao) {
      for (let j = 0; j < VOLUME.catalogoItens; j++) db[`${PROJ}/${id}/itens/i${j}`] = { projetoId: id, descricao: `ITEM ${String(j).padStart(2, "0")}`, temAtualizado: true, possui: 1, migrado: false, validado: false, atualizado: false };
      for (let j = 0; j < VOLUME.catalogoSubitens; j++) db[`${PROJ}/${id}/subitens/s${j}`] = { projetoId: id, itemId: `i${j}`, descricao: `SUB ${j}`, possui: 1, migrado: false, validado: false };
    }
    db[`${R}/resumosCnpj/${id}`] = { cnpj: db[`${PROJ}/${id}`].cnpj, razaoSocial: `CLIENTE ${i}`, responsavelNome: dono ? pessoas[i % 2] : "", situacao };
  }
  return db;
}
