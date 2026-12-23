// Cria os 23 sistemas escolhidos pelo Marcos (23/12/2026) com todos os itens e
// subitens do cadastro (catalogoPronto/atual) marcados. Nada vem do banco do Ruan.
//   - nome ja existente (sem acento e sem caixa): aproveita o sistema e so
//     acrescenta as marcas que faltam; rodar de novo nao faz nada;
//   - o sistema Padrao nunca e tocado; os outros sistemas (Siad...) tambem nao.
// Rodar: node efetivacao/criar-sistemas.mjs [--teste | --producao] [--gravar]
//   sem --gravar: so mostra o que faria (nada grava); sem destino: site de teste;
//   --teste: site de teste (colecoes teste_); --producao: PRODUCAO;
//   --gravar exige dizer o destino e pede SIM antes de gravar.
//   Gravar so com o OK do Marcos.
import crypto from "node:crypto";
import readline from "node:readline/promises";
import { PROJETO, clienteDeLeitura, tokenDoCli, docDoRest, camposParaRest, ehPrincipal } from "./firestore-rest.mjs";

export const NOMES_SISTEMAS = [
  "Alterdata WShop", "Avance", "Avanço", "Contec", "Diamante", "Fácil", "Ganso", "Getway",
  "VRMaster", "Intersolid", "JMaster", "Linear", "MAC Sistemas", "Mobne", "Profit",
  "RCA PDV Itaocara", "SIG", "Sambanet", "Senior", "Sia Criare", "Softcom", "Telluria", "Uniplus"
];

const RAIZ_DOCS = `projects/${PROJETO}/databases/(default)/documents`;
const LOTE = 500;
const SISTEMA_PADRAO = "padrao";

export const chaveDoNome = (nome) => String(nome).trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase();
export const raizDe = (teste) => `${teste ? "teste_" : ""}levantamento/dados`;
const col = (teste, nome) => (teste ? "teste_" : "") + nome;

// existentes: [{ id, nome }]; catalogo: [{ id, subitens: [{ id }] }];
// marcas: { [sistemaId]: { itens: Set, subitens: Set } } -> { criar: [{ id, nome }], marcar: [{ caminho, dados }] }
export function planoDeSistemas({ nomes, existentes, catalogo, marcas, novoId, teste = false }) {
  const porChave = new Map(existentes.map((s) => [chaveDoNome(s.nome), s]));
  const criar = [], marcar = [], vistos = new Set();
  const base = `${raizDe(teste)}/${col(teste, "sistemas")}`;
  for (const nome of nomes) {
    const chave = chaveDoNome(nome);
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    let sistema = porChave.get(chave);
    if (sistema && sistema.id === SISTEMA_PADRAO) continue;
    if (!sistema) { sistema = { id: novoId(), nome }; criar.push(sistema); }
    const ja = marcas[sistema.id] || { itens: new Set(), subitens: new Set() };
    for (const item of catalogo) {
      if (!ja.itens.has(item.id)) marcar.push({ caminho: `${base}/${sistema.id}/${col(teste, "padraoItens")}/${item.id}`, dados: {} });
      for (const s of item.subitens || []) {
        if (!ja.subitens.has(s.id)) marcar.push({ caminho: `${base}/${sistema.id}/${col(teste, "padraoSubitens")}/${s.id}`, dados: { itemId: item.id } });
      }
    }
  }
  return { criar, marcar };
}

// Gravacoes do :commit do REST. Sistema novo so se ainda nao existir.
export function loteDeCriacao({ criar, marcar }, raizDocs = RAIZ_DOCS, teste = false) {
  const base = `${raizDe(teste)}/${col(teste, "sistemas")}`;
  return [
    ...criar.map((s) => ({
      update: { name: `${raizDocs}/${base}/${s.id}`, fields: camposParaRest({ nome: s.nome, padrao: false }) },
      currentDocument: { exists: false } })),
    ...marcar.map(({ caminho, dados }) => ({ update: { name: `${raizDocs}/${caminho}`, fields: camposParaRest(dados) } }))
  ];
}

// Argumentos -> { gravar, teste } ou { erro }. Gravar exige o destino explicito.
export function destinoDe(argv) {
  const gravar = argv.includes("--gravar"), teste = argv.includes("--teste"), producao = argv.includes("--producao");
  if (teste && producao) return { erro: "Use um só destino: --teste ou --producao." };
  if (gravar && !teste && !producao) return { erro: "Para gravar, diga onde: --teste ou --producao." };
  return { gravar, teste: !producao };
}

const novoIdFirestore = () => {
  const letras = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  return Array.from(crypto.randomBytes(20), (b) => letras[b % letras.length]).join("");
};

async function principal() {
  const destino = destinoDe(process.argv.slice(2));
  if (destino.erro) { console.error(destino.erro); process.exit(1); }
  const { gravar, teste } = destino;
  const token = tokenDoCli();
  const cli = clienteDeLeitura(token);
  const raiz = raizDe(teste);

  const pronto = (await cli.listarDocumentos(`${raiz}/${col(teste, "catalogoPronto")}`)).map(docDoRest)
    .find((d) => d.caminho.endsWith("/atual"));
  if (!pronto || !Array.isArray(pronto.dados.itens) || !pronto.dados.itens.length) throw new Error("Cadastro de itens (catálogo pronto) não encontrado.");
  const catalogo = pronto.dados.itens.map((i) => ({ id: i.id, subitens: (i.subitens || []).map((s) => ({ id: s.id })) }));

  const existentes = (await cli.listarDocumentos(`${raiz}/${col(teste, "sistemas")}`))
    .filter((d) => d.createTime).map(docDoRest)
    .map((d) => ({ id: d.caminho.split("/").pop(), nome: d.dados.nome || "" }));
  const alvo = new Set(NOMES_SISTEMAS.map(chaveDoNome));
  const marcas = {};
  for (const s of existentes.filter((x) => alvo.has(chaveDoNome(x.nome)) && x.id !== SISTEMA_PADRAO)) {
    const base = `${raiz}/${col(teste, "sistemas")}/${s.id}`;
    const ids = async (sub) => (await cli.listarDocumentos(`${base}/${col(teste, sub)}`)).filter((d) => d.createTime)
      .map((d) => d.name.split("/").pop());
    marcas[s.id] = { itens: new Set(await ids("padraoItens")), subitens: new Set(await ids("padraoSubitens")) };
  }

  const plano = planoDeSistemas({ nomes: NOMES_SISTEMAS, existentes, catalogo, marcas, novoId: novoIdFirestore, teste });
  const subs = catalogo.reduce((n, i) => n + i.subitens.length, 0);
  console.log(`Ambiente: ${teste ? "SITE DE TESTE (teste_)" : "PRODUÇÃO"}.`);
  console.log(`Cadastro: ${catalogo.length} itens e ${subs} subitens.`);
  const reaproveitados = existentes.filter((x) => alvo.has(chaveDoNome(x.nome)) && x.id !== SISTEMA_PADRAO);
  console.log(`Sistemas já existentes (aproveitados): ${reaproveitados.map((x) => x.nome).join(", ") || "nenhum"}.`);
  console.log(`Sistemas a criar: ${plano.criar.length}${plano.criar.length ? " — " + plano.criar.map((s) => s.nome).join(", ") : ""}.`);
  console.log(`Marcas a gravar: ${plano.marcar.length}.`);
  if (!gravar) { console.log(`Modo de conferência: nada gravado (para gravar: ${teste ? "--teste" : "--producao"} --gravar).`); return; }
  if (!plano.criar.length && !plano.marcar.length) { console.log("Nada a gravar."); return; }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const r = (await rl.question(`\nGravar no ${teste ? "SITE DE TESTE" : "PRODUÇÃO"}? Digite SIM para seguir: `)).trim();
  rl.close();
  if (r !== "SIM") { console.log("Parado a seu pedido. Nada foi gravado."); return; }

  const writes = loteDeCriacao(plano, RAIZ_DOCS, teste);
  for (let i = 0; i < writes.length; i += LOTE) {
    const resp = await fetch(`https://firestore.googleapis.com/v1/${RAIZ_DOCS}:commit`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ writes: writes.slice(i, i + LOTE) }),
    });
    if (!resp.ok) {
      console.error(`Lote ${i / LOTE + 1} recusado (${resp.status}): ${await resp.text()}\nGravados antes deste lote: ${i}. Rodar de novo completa o que falta.`);
      process.exit(1);
    }
  }
  console.log(`Gravados ${writes.length} documentos.`);
}

if (ehPrincipal(import.meta.url, process.argv[1])) await principal();
