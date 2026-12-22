// Ensaio geral da efetivacao, SO no emulador local (projeto demo-kanban; nada vai para a nuvem).
// Carrega a copia da producao (Task 1), roda as mesmas tentativas com as regras de hoje
// (regras-no-ar.rules, salvo na copia) e com as que o dia publica (firestore.rules), e compara.
// Rodar: ENSAIO_COPIA=<pasta da copia> node testes/emulador.mjs testes/efetivacao/ensaio.mjs
// Grava <pasta>/ensaio.txt com as listas:
//   (a) cards que a regra nova recusa na edicao minima da tela nova
//   (b) gravacoes do codigo da main que passam hoje e a regra nova recusa
//   (c) cards com responsavel e sem e-mail do responsavel
//   (d) pessoas que perdem ou ganham acesso (leitura ou gravacao)
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import firebase from "firebase/compat/app";
import "firebase/compat/firestore";
import { gravacoesDoCard, gravacaoCriar, gravacaoRestaurar, gravacoesDeAdmin, gravacoesDePedido,
  gravacoesDeCadastro, gravacoesDoDepartamento, gravacoesDoLevantamento, cardComoAMainLe } from "./gravacoes-main.mjs";

const PASTA = process.env.ENSAIO_COPIA;
const PARALELO = 24;
const D = "@vrbelohorizonte.com.br";
// Pessoas de mentira, UMA por departamento (as tentativas de departamentos diferentes
// rodam ao mesmo tempo e nao podem mexer no mesmo cadastro).
const novoDe = (dep) => `ensaio-novo-${dep.toLowerCase()}${D}`;         // sem cadastro (primeiro login)
const pendenteDe = (dep) => `ensaio-pendente-${dep.toLowerCase()}${D}`; // aguardando liberacao
const fv = firebase.firestore.FieldValue;

// Valor da copia (marcas __ts, __double...) -> valor do SDK.
function paraSdk(v, db) {
  if (Array.isArray(v)) return v.map((x) => paraSdk(x, db));
  if (v && typeof v === "object") {
    const k = Object.keys(v);
    if (k.length === 1) {
      if (k[0] === "__ts") return firebase.firestore.Timestamp.fromDate(new Date(v.__ts));
      if (k[0] === "__double") return v.__double;
      if (k[0] === "__ref") return db.doc(v.__ref.slice(v.__ref.indexOf("/documents/") + 11));
      if (k[0] === "__geo") return new firebase.firestore.GeoPoint(v.__geo.latitude, v.__geo.longitude);
      if (k[0] === "__bytes") return firebase.firestore.Blob.fromBase64String(v.__bytes);
    }
    return Object.fromEntries(Object.entries(v).map(([c, x]) => [c, paraSdk(x, db)]));
  }
  return v;
}

const uid = (email) => email.replace(/[^a-z0-9]/gi, "_");
async function emLotes(itens, fn) {
  const saida = [];
  for (let i = 0; i < itens.length; i += PARALELO) saida.push(...await Promise.all(itens.slice(i, i + PARALELO).map(fn)));
  return saida;
}

// Motivo provavel de recusa pela validacao do card (cardValido das regras novas).
function motivosDoCard(d) {
  const m = [];
  const texto = (c, max) => c in d && !(typeof d[c] === "string" && d[c].length <= max) && m.push(`${c} não é texto de até ${max}`);
  if (!(typeof d.titulo === "string" && d.titulo.length >= 1 && d.titulo.length <= 200)) m.push("título vazio, ausente ou acima de 200");
  texto("descricao", 2000); texto("departamento", 60); texto("responsavel", 60); texto("coluna", 60);
  if ("subtarefas" in d && !(Array.isArray(d.subtarefas) && d.subtarefas.length <= 10)) m.push("mais de 10 etapas");
  if ("prioridade" in d && !["baixa", "media", "alta"].includes(d.prioridade)) m.push(`prioridade "${d.prioridade}" fora da lista`);
  if (!("departamento" in d)) m.push("sem departamento");
  return m;
}

test("ensaio geral da efetivação", { timeout: 15 * 60 * 1000 }, async () => {
  assert.ok(PASTA && fs.existsSync(path.join(PASTA, "producao.json")), "defina ENSAIO_COPIA com a pasta da cópia (Task 1)");
  const copia = JSON.parse(fs.readFileSync(path.join(PASTA, "producao.json"), "utf8"));
  const docsDe = (col) => Object.entries(copia).filter(([k]) => k.startsWith(col + "/") && k.split("/").length === 2)
    .map(([k, dados]) => ({ id: k.split("/")[1], dados }));

  const acessos = docsDe("kanban_acessos").map((a) => ({ email: a.id, ...a.dados }));
  const pessoas = acessos.map((a) => a.email);
  const deps = docsDe("kanban_departamentos");
  const depPorNome = Object.fromEntries(deps.map((d) => [d.dados.nome, d]));
  const colunasDe = (nome) => (depPorNome[nome]?.dados.colunas || []).map((c) => c.id);
  const cards = docsDe("kanban_cards");
  const arquivados = ["cards_finalizados", "cards_cancelados"].flatMap((c) => docsDe(c).map((x) => ({ colecao: c, ...x })));
  const supervisoresDe = (dep) => acessos.filter((a) => a.supervisor === true && (a.departamentos || []).includes(dep)).map((a) => a.email);
  const admins = acessos.filter((a) => a.admin === true).map((a) => a.email);

  // ---- Tentativas: cada uma prepara os docs que mexe (regras desligadas) e grava como a pessoa ----
  const tentativas = []; // { grupo, chave, lista, quem, nome, preparar: {caminho: dados|null}, fazer }
  const cardsPorDep = {};
  for (const c of cards) (cardsPorDep[c.dados.departamento ?? "(sem departamento)"] ||= []).push(c);

  // (a) edicao minima da tela nova: responsavel (se tem cadastro), supervisores do departamento e admins.
  for (const c of cards) {
    const quem = new Set([...(pessoas.includes(c.dados.responsavelEmail) ? [c.dados.responsavelEmail] : []),
      ...supervisoresDe(c.dados.departamento), ...admins]);
    for (const q of quem) {
      tentativas.push({ lista: "a", chave: c.id, quem: q, nome: "editar (tela nova)",
        preparar: { [`kanban_cards/${c.id}`]: c.dados },
        fazer: (db) => db.doc(`kanban_cards/${c.id}`).update({ titulo: c.dados.titulo, atualizadoEm: fv.serverTimestamp() }) });
    }
  }

  // (b) gravacoes da main, como cada pessoa, numa amostra por departamento.
  const prepCard = (c) => ({ [`kanban_cards/${c.id}`]: c.dados, [`cards_finalizados/${c.id}`]: null, [`cards_cancelados/${c.id}`]: null });
  for (const lista of Object.values(cardsPorDep)) {
    for (const c of lista) {
      const colunas = colunasDe(c.dados.departamento);
      for (const q of pessoas) {
        // O card vai no formato do SDK (Timestamps), como a main o le e regrava.
        for (const g of gravacoesDoCard({ id: c.id, card: paraSdk(cardComoAMainLe(c.dados)), eu: q, colunas, fv })) {
          tentativas.push({ lista: "b", chave: c.id, quem: q, nome: g.nome, preparar: prepCard(c), fazer: g.fazer });
        }
      }
    }
  }
  for (const a of arquivados) {
    const g = gravacaoRestaurar({ colecao: a.colecao, id: a.id, card: paraSdk(a.dados), colunas: colunasDe(a.dados.departamento), fv });
    for (const q of pessoas) {
      tentativas.push({ lista: "b", chave: a.id, quem: q, nome: g.nome, fazer: g.fazer,
        preparar: { [`${a.colecao}/${a.id}`]: a.dados, [`kanban_cards/${a.id}`]: null } });
    }
  }
  for (const d of deps.filter((x) => x.dados.nome)) {
    const nome = d.dados.nome;
    const colunas = colunasDe(nome);
    const NOVO = novoDe(nome), PENDENTE = pendenteDe(nome);
    const pendenteDoc = { email: PENDENTE, departamentos: [], admin: false, supervisor: false, autocadastro: true, departamentoSolicitado: nome };
    for (const q of pessoas) {
      if (colunas.length) {
        const g = gravacaoCriar({ departamento: nome, colunas, eu: q, fv });
        tentativas.push({ lista: "b", chave: nome, quem: q, nome: g.nome, preparar: {}, fazer: g.fazer });
      }
      for (const g of gravacoesDeAdmin({ pendente: PENDENTE, departamentoId: d.id, departamento: nome, dep: d.dados, fv })) {
        tentativas.push({ lista: "b", chave: nome, quem: q, nome: g.nome, fazer: g.fazer,
          preparar: { [`kanban_acessos/${PENDENTE}`]: pendenteDoc, [`kanban_departamentos/${d.id}`]: d.dados } });
      }
    }
    const MEMBRO = `ensaio-membro-${nome.toLowerCase()}${D}`, ACESSO = `ensaio-acesso-${nome.toLowerCase()}${D}`;
    for (const q of pessoas) {
      for (const g of gravacoesDeCadastro({ novoAcesso: ACESSO, membro: MEMBRO, departamento: nome, fv })) {
        tentativas.push({ lista: "b", chave: nome, quem: q, nome: g.nome, fazer: g.fazer, preparar: {
          [`kanban_acessos/${ACESSO}`]: null,
          [`kanban_acessos/${MEMBRO}`]: { email: MEMBRO, departamentos: [nome], admin: false, supervisor: false } } });
      }
    }
    // Lotes do departamento: mexem em tarefas e acessos reais, entao rodam sozinhos, no fim,
    // e cada um volta antes tudo o que o lote toca.
    const cardsDoDep = cards.filter((c) => c.dados.departamento === nome);
    const vinculos = acessos.filter((a) => (a.departamentos || []).includes(nome)).map((a) => ({ email: a.email, departamentos: a.departamentos }));
    const prepDep = { [`kanban_departamentos/${d.id}`]: d.dados,
      ...Object.fromEntries(cardsDoDep.map((c) => [`kanban_cards/${c.id}`, c.dados])),
      ...Object.fromEntries(docsDe("kanban_acessos").map((a) => [`kanban_acessos/${a.id}`, a.dados])) };
    for (const q of pessoas) {
      for (const g of gravacoesDoDepartamento({ departamentoId: d.id, nome, cardIds: cardsDoDep.map((c) => c.id), vinculos, fv })) {
        tentativas.push({ lista: "b", chave: "__sozinha", sozinha: true, quem: q, nome: g.nome, fazer: g.fazer, preparar: prepDep,
          recusaAprovada: nome === "MIGRACAO" ? "MIGRACAO não é renomeada nem excluída (aprovado em 21/12/2026)" : "" });
      }
    }
    for (const g of gravacoesDePedido({ novo: NOVO, pendente: PENDENTE, departamento: nome, fv })) {
      tentativas.push({ lista: "b", chave: nome, quem: g.quem, nome: g.nome, fazer: g.fazer,
        preparar: { [`kanban_acessos/${NOVO}`]: null, [`kanban_acessos/${PENDENTE}`]: pendenteDoc } });
    }
  }

  // Cadastros do Levantamento (tela antiga aberta): cada pessoa tenta; so a supervisao grava.
  for (const q of pessoas) {
    for (const g of gravacoesDoLevantamento()) {
      tentativas.push({ lista: "b", chave: "levantamento", quem: q, nome: g.nome, preparar: g.preparar, fazer: g.fazer,
        recusaAprovada: g.recusaAprovada });
    }
  }

  // ---- Trava: cada gravação da main entra pelo menos uma vez ----
  const COBERTURA = ["avançar etapa", "mover de lista", "pegar para mim", "salvar o modal", "finalizar", "cancelar",
    "auditoria: registrar alteração", "auditoria: registrar etapa", "criar tarefa", "restaurar de cards_finalizados",
    "restaurar de cards_cancelados", "aprovar pedido", "salvar acesso (formulário)", "cadastrar acesso novo",
    "remover acesso", "criar departamento", "renomear departamento", "excluir departamento", "salvar listas",
    "salvar etapas-padrão", "pedir acesso (primeiro login)", "trocar o pedido de acesso",
    "salvar sistema (padrão com possui)", "salvar item do catálogo (subitem com perguntar)"];
  const semTentativa = COBERTURA.filter((n) => !tentativas.some((t) => t.nome.startsWith(n)));
  assert.deepEqual(semTentativa, [], "gravações da main sem nenhuma tentativa no ensaio");

  // ---- Roda tudo com as regras de hoje e com as novas ----
  const resultados = {}; // regras -> { tentativas: [..], leituras: Map("pessoa|caminho" -> bool) }
  // hoje = o que esta no ar quando a copia foi feita; nova = o que o efetivar.mjs publica.
  const REGRAS = { hoje: fs.readFileSync(path.join(PASTA, "regras-no-ar.rules"), "utf8"), nova: fs.readFileSync("firestore.rules", "utf8") };
  const normal = (t) => t.replace(/\r\n/g, "\n").trimEnd();
  assert.notEqual(normal(REGRAS.hoje), normal(REGRAS.nova),
    "as regras no ar já são iguais às novas: a comparação ficaria vazia (já efetivado? cópia de outra data?)");
  for (const [rotulo, regras] of Object.entries(REGRAS)) {
    const env = await initializeTestEnvironment({ projectId: "demo-kanban", firestore: { rules: regras } });
    await env.clearFirestore();
    const semear = (docs) => env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      const pares = Object.entries(docs);
      for (let i = 0; i < pares.length; i += 400) {
        const b = db.batch();
        for (const [p, d] of pares.slice(i, i + 400)) d === null ? b.delete(db.doc(p)) : b.set(db.doc(p), paraSdk(d, db));
        await b.commit();
      }
    });
    await semear(copia);
    // Uma conexao por pessoa e por grupo de tentativas (abrir uma por tentativa esgota a
    // memoria; dividir uma entre grupos paralelos faz o SDK repetir gravacoes recusadas).
    const conexoes = new Map();
    const dbDe = (email, grupo = "leitura") => {
      const k = `${email}|${grupo}`;
      if (!conexoes.has(k)) conexoes.set(k, env.authenticatedContext(uid(email), { email, email_verified: true }).firestore());
      return conexoes.get(k);
    };

    // (d) leitura doc a doc, com os dados intactos.
    const leituras = new Map();
    const pares = pessoas.flatMap((p) => Object.keys(copia).map((c) => [p, c]));
    await emLotes(pares, async ([p, c]) => {
      try { await dbDe(p).doc(c).get(); leituras.set(`${p}|${c}`, true); } catch { leituras.set(`${p}|${c}`, false); }
    });

    // Gravacoes: as do mesmo card/departamento em sequencia (uma prepara o que a outra mexeu).
    const porChave = {};
    for (const [i, t] of tentativas.entries()) if (!t.sozinha) (porChave[t.chave] ||= []).push(i);
    const saida = new Array(tentativas.length);
    const rodarEmOrdem = async (idx) => {
      for (const i of idx) {
        const t = tentativas[i];
        await semear(t.preparar);
        try { await t.fazer(dbDe(t.quem, t.chave)); saida[i] = "ok"; }
        catch (e) {
          saida[i] = e.code !== "permission-denied" ? `erro: ${e.message}`
            : /maximum of 1000 expressions/.test(e.message) ? "recusado (limite de 1000 expressões)" : "recusado";
        }
      }
    };
    await Promise.all(Object.values(porChave).map(rodarEmOrdem));
    await rodarEmOrdem(tentativas.map((t, i) => (t.sozinha ? i : -1)).filter((i) => i >= 0));
    resultados[rotulo] = { saida, leituras };
    await env.cleanup();
  }

  // ---- Listas ----
  const { hoje, nova } = resultados;
  const desc = (t) => `${t.nome} | ${t.chave} | ${t.quem}`;
  const listaA = tentativas.map((t, i) => ({ t, i })).filter(({ t, i }) => t.lista === "a" && nova.saida[i] !== "ok")
    .map(({ t, i }) => {
      const c = cards.find((x) => x.id === t.chave).dados;
      return `card ${t.chave} "${c.titulo}" (${c.departamento ?? "sem departamento"}) | ${t.quem} | nova: ${nova.saida[i]}, hoje: ${hoje.saida[i]} | motivo provável: ${motivosDoCard(c).join("; ") || "outra regra"}`;
    });
  const listaB = tentativas.map((t, i) => ({ t, i })).filter(({ t, i }) => t.lista === "b" && !t.recusaAprovada && hoje.saida[i] === "ok" && nova.saida[i] !== "ok")
    .map(({ t, i }) => `${desc(t)} | nova: ${nova.saida[i]}`);
  const aprovadas = tentativas.map((t, i) => ({ t, i })).filter(({ t, i }) => t.recusaAprovada && hoje.saida[i] === "ok" && nova.saida[i] !== "ok")
    .map(({ t }) => `${desc(t)} | ${t.recusaAprovada}`);
  const ganhaGravar = tentativas.map((t, i) => ({ t, i })).filter(({ t, i }) => t.lista === "b" && hoje.saida[i] !== "ok" && nova.saida[i] === "ok")
    .map(({ t }) => desc(t));
  const erros = tentativas.map((t, i) => ({ t, i })).filter(({ i }) => String(hoje.saida[i]).startsWith("erro") || String(nova.saida[i]).startsWith("erro"))
    .map(({ t, i }) => `${desc(t)} | hoje: ${hoje.saida[i]} | nova: ${nova.saida[i]}`);
  // Recusa por estouro do limite de expressoes, e nao pela logica da regra.
  // So interessa listar quando a gravacao passa hoje (as recusadas nas duas sao so contadas).
  const noLimite = tentativas.map((t, i) => i).filter((i) => /limite/.test(nova.saida[i]));
  const limite = noLimite.filter((i) => hoje.saida[i] === "ok")
    .map((i) => `${tentativas[i].lista} | ${desc(tentativas[i])} | hoje: ok | nova: ${nova.saida[i]}`);
  const listaC = cards.filter((c) => (c.dados.responsavel || "") !== "" && !c.dados.responsavelEmail)
    .map((c) => `card ${c.id} "${c.dados.titulo}" (${c.dados.departamento ?? "sem departamento"}) | responsável: ${c.dados.responsavel}`);
  const listaD = [];
  for (const p of pessoas) {
    const perde = {}; const ganha = {};
    for (const c of Object.keys(copia)) {
      const h = hoje.leituras.get(`${p}|${c}`), n = nova.leituras.get(`${p}|${c}`);
      const grupo = c.split("/")[0];
      if (h && !n) (perde[grupo] ||= []).push(c.split("/").slice(1).join("/"));
      if (!h && n) (ganha[grupo] ||= []).push(c.split("/").slice(1).join("/"));
    }
    for (const [g, l] of Object.entries(perde)) listaD.push(`${p} PERDE leitura de ${l.length} em ${g}: ${l.slice(0, 5).join(", ")}${l.length > 5 ? "…" : ""}`);
    for (const [g, l] of Object.entries(ganha)) listaD.push(`${p} ganha leitura de ${l.length} em ${g}: ${l.slice(0, 5).join(", ")}${l.length > 5 ? "…" : ""}`);
  }
  listaD.push(...ganhaGravar.map((x) => `ganha gravação: ${x}`));

  const bloco = (titulo, l) => [`${titulo} — ${l.length}`, ...l.map((x) => "  " + x), ""];
  const texto = [
    `Ensaio da efetivação — ${new Date().toLocaleString("pt-BR")}`,
    `Cópia: ${PASTA} (${Object.keys(copia).length} documentos, ${pessoas.length} pessoas, ${cards.length} cards)`,
    `Tentativas de gravação: ${tentativas.length} em cada versão das regras; leituras: ${pessoas.length * Object.keys(copia).length} em cada.`,
    `Passaram: hoje ${hoje.saida.filter((s) => s === "ok").length} gravações e ${[...hoje.leituras.values()].filter(Boolean).length} leituras; ` +
    `nova ${nova.saida.filter((s) => s === "ok").length} gravações e ${[...nova.leituras.values()].filter(Boolean).length} leituras.`, "",
    ...bloco("(a) Cards que a regra nova recusa na edição", listaA),
    ...bloco("(b) Gravações da main que passam hoje e a regra nova recusa", listaB),
    ...bloco("Recusas novas já aprovadas pelo Marcos (não bloqueiam)", aprovadas),
    ...bloco("(c) Cards com responsável e sem e-mail do responsável", listaC),
    ...bloco("(d) Pessoas que perdem ou ganham acesso", listaD),
    ...bloco("Erros que não são de permissão (conferir)", erros),
    ...bloco(`Recusas da regra nova por limite de 1000 expressões que passam hoje (das ${noLimite.length} no limite, as demais são recusadas também hoje)`, limite),
  ].join("\n");
  fs.writeFileSync(path.join(PASTA, "ensaio.txt"), texto);
  console.log(texto);

  assert.equal(listaA.length, 0, "(a) não está vazia: a efetivação para");
  assert.equal(listaB.length, 0, "(b) não está vazia: a efetivação para");
});
