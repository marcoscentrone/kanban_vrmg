// Dados de exemplo da simulacao (gravados sem passar pelas regras).
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";

const D = "@vrbelohorizonte.com.br";
const R = "levantamento/dados";
let env;

const projeto = (extra) => ({
  razaoSocial: "SUPERMERCADO EXEMPLO LTDA", cnpj: "11222333000181", situacao: 1, tipoProjetoId: "1",
  responsavelEmail: "ana" + D, responsavelNome: "Ana", criadoPor: "sueli" + D,
  dataCadastro: new Date("2026-12-10T12:00:00Z"), origem: { tipo: "manual", id: "" },
  sistemaId: "1", dataInicio: "2026-12-10", dataPrevista: "2027-01-20", observacao: "", ...extra
});
const card = (titulo, resp, nome, pid) => ({
  titulo, departamento: "MIGRACAO", responsavel: nome, responsavelEmail: resp + D, coluna: "",
  prioridade: "media", criadoPor: "sueli" + D, subtarefas: [], levantamentoId: pid
});
const atividade = (pid, descricao, situacao, ordem) => ({
  projetoId: pid, descricao, situacao, ordem, dataInicio: "", dataTermino: "", observacao: "", modeloId: ""
});

export async function semear(regras) {
  env ??= await initializeTestEnvironment({ projectId: "demo-kanban", firestore: { rules: regras } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const docs = {
      [`kanban_acessos/admin${D}`]: { email: "admin" + D, admin: true, supervisor: false, departamentos: [] },
      [`kanban_acessos/sueli${D}`]: { email: "sueli" + D, admin: false, supervisor: true, departamentos: ["MIGRACAO"] },
      [`kanban_acessos/ana${D}`]: { email: "ana" + D, admin: false, supervisor: false, departamentos: ["MIGRACAO"] },
      [`kanban_acessos/beto${D}`]: { email: "beto" + D, admin: false, supervisor: false, departamentos: ["MIGRACAO"] },
      [`kanban_acessos/carla${D}`]: { email: "carla" + D, admin: false, supervisor: false, departamentos: ["COMERCIAL"] },
      [`kanban_acessos/caio${D}`]: { email: "caio" + D, admin: false, supervisor: true, departamentos: ["COMERCIAL"] },
      [`kanban_acessos/novo${D}`]: { email: "novo" + D, admin: false, supervisor: false, departamentos: [], departamentoSolicitado: "MIGRACAO" },

      [`${R}/projetos/p1`]: projeto({ kanbanCardId: "k1" }),
      "kanban_cards/k1": card("Migração - SUPERMERCADO EXEMPLO LTDA", "ana", "Ana", "p1"),
      [`${R}/projetos/p1/atividades/a1`]: atividade("p1", "Produtos", 2, 0),
      [`${R}/projetos/p1/atividades/a2`]: atividade("p1", "Clientes", 1, 1),
      [`${R}/projetos/p1/atividades/a3`]: atividade("p1", "Fornecedores", 0, 2),
      [`${R}/projetos/p1/itens/1`]: { projetoId: "p1", possui: 1, migrado: true, validado: false, atualizado: false, observacao: "" },
      [`${R}/projetos/p1/privado/senhaBanco`]: { valor: "senha-de-exemplo" },

      [`${R}/projetos/p2`]: projeto({
        razaoSocial: "PADARIA MODELO ME", cnpj: "11444777000161", situacao: 0,
        responsavelEmail: "beto" + D, responsavelNome: "Beto", criadoPor: "beto" + D, kanbanCardId: "k2"
      }),
      "kanban_cards/k2": { ...card("Migração - PADARIA MODELO ME", "beto", "Beto", "p2"), criadoPor: "beto" + D },
      [`${R}/projetos/p2/atividades/b1`]: atividade("p2", "Produtos", 0, 0),

      [`${R}/tiposProjeto/1`]: { descricao: "MIGRACAO PADRAO" },
      [`${R}/tiposProjeto/1/atividadesModelo/m1`]: { descricao: "Produtos", sql: "select 1", mensagem: "", nomeRelatorio: "", observacao: "", ordem: 0 },
      [`${R}/sistemas/1`]: { nome: "SIAD" },
      [`${R}/catalogoItens/1`]: { descricao: "Produtos", tipoItem: 1, observacao: "" }
    };
    for (const [caminho, d] of Object.entries(docs)) await db.doc(caminho).set(d);
  });
}
