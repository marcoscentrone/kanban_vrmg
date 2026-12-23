// Deixa o cadastro de Itens e Subitens da PRODUCAO igual ao do TESTE (23/12/2026):
//   catalogoItens (+ catalogoSubitens) e catalogoPronto/atual, com os mesmos ids.
//   - o que falta ou esta diferente na producao e gravado com os dados do teste;
//   - o que so existe na producao e apagado (mostrado antes, um por um);
//   - sistemas, projetos e o resto nao sao tocados; rodar de novo nao faz nada.
// Rodar: node efetivacao/copiar-catalogo.mjs           (so mostra, nada grava)
//        node efetivacao/copiar-catalogo.mjs --gravar  (pede SIM; so com o OK do Marcos)
import readline from "node:readline/promises";
import { PROJETO, clienteDeLeitura, tokenDoCli, docDoRest, camposParaRest, ehPrincipal } from "./firestore-rest.mjs";

const RAIZ_DOCS = `projects/${PROJETO}/databases/(default)/documents`;
const LOTE = 500;
const P = "levantamento/dados";

// "teste_levantamento/dados/teste_catalogoItens/i1" -> "levantamento/dados/catalogoItens/i1".
const deProducao = (caminho) => caminho.split("/").map((s, i) => (i % 2 === 0 && s.startsWith("teste_") ? s.slice(6) : s)).join("/");

export function ehDoCatalogo(caminho) {
  return new RegExp(`^${P}/(catalogoItens/[^/]+(/catalogoSubitens/[^/]+)?|catalogoPronto/atual)$`).test(caminho);
}

const ordenado = (x) => Array.isArray(x) ? x.map(ordenado)
  : x && typeof x === "object" ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, ordenado(x[k])])) : x;
const igual = (a, b) => JSON.stringify(ordenado(a)) === JSON.stringify(ordenado(b));

// teste, prod: [{ caminho, dados }] -> { gravar: [{ caminho, dados }], apagar: [caminho] } (caminhos de producao)
export function planoDoCatalogo(teste, prod) {
  const alvo = new Map(teste.map(({ caminho, dados }) => {
    const c = deProducao(caminho);
    if (!ehDoCatalogo(c)) throw new Error(`fora do cadastro de itens: ${caminho}`);
    return [c, dados];
  }));
  const atual = new Map(prod.filter((d) => ehDoCatalogo(d.caminho)).map((d) => [d.caminho, d.dados]));
  const gravar = [...alvo].filter(([c, d]) => !atual.has(c) || !igual(atual.get(c), d)).map(([caminho, dados]) => ({ caminho, dados }));
  const apagar = [...atual.keys()].filter((c) => !alvo.has(c));
  return { gravar, apagar };
}

async function lerCatalogo(cli, raiz, p) {
  const docs = [];
  const vivos = async (col) => (await cli.listarDocumentos(col)).filter((d) => d.createTime).map(docDoRest);
  for (const i of await vivos(`${raiz}/${p}catalogoItens`)) {
    docs.push(i);
    docs.push(...await vivos(`${i.caminho}/${p}catalogoSubitens`));
  }
  docs.push(...(await vivos(`${raiz}/${p}catalogoPronto`)).filter((d) => d.caminho.endsWith("/atual")));
  return docs;
}

async function principal() {
  const gravar = process.argv.includes("--gravar");
  const token = tokenDoCli();
  const cli = clienteDeLeitura(token);
  const teste = await lerCatalogo(cli, "teste_levantamento/dados", "teste_");
  const prod = await lerCatalogo(cli, P, "");
  if (!teste.some((d) => d.caminho.endsWith("/atual"))) throw new Error("O teste não tem o catálogo pronto; nada feito.");
  const r = planoDoCatalogo(teste, prod);
  const conta = (l, re) => l.filter((c) => re.test(typeof c === "string" ? c : c.caminho)).length;
  console.log(`Teste: ${conta(teste, /catalogoItens\/[^/]+$/)} itens, ${conta(teste, /catalogoSubitens/)} subitens. Produção: ${conta(prod, /catalogoItens\/[^/]+$/)} itens, ${conta(prod, /catalogoSubitens/)} subitens.`);
  console.log(`Gravar na produção: ${r.gravar.length} (${conta(r.gravar, /catalogoSubitens/)} subitens, ${conta(r.gravar, /catalogoItens\/[^/]+$/)} itens, ${conta(r.gravar, /catalogoPronto/)} catálogo pronto).`);
  console.log(`Apagar da produção: ${r.apagar.length}.`);
  const porCaminho = new Map(prod.map((d) => [d.caminho, d.dados]));
  for (const c of r.apagar) console.log(`   sai: ${c.slice(P.length + 1)} "${porCaminho.get(c)?.descricao ?? ""}"`);
  if (!gravar) { console.log("Modo de conferência: nada gravado (para gravar: --gravar)."); return; }
  if (!r.gravar.length && !r.apagar.length) { console.log("Nada a gravar."); return; }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const resp = (await rl.question("\nGravar na PRODUÇÃO? Digite SIM para seguir: ")).trim();
  rl.close();
  if (resp !== "SIM") { console.log("Parado a seu pedido. Nada foi gravado."); return; }

  const writes = [
    ...r.gravar.map(({ caminho, dados }) => ({ update: { name: `${RAIZ_DOCS}/${caminho}`, fields: camposParaRest(dados) } })),
    ...r.apagar.map((caminho) => ({ delete: `${RAIZ_DOCS}/${caminho}`, currentDocument: { exists: true } }))
  ];
  for (let i = 0; i < writes.length; i += LOTE) {
    const resposta = await fetch(`https://firestore.googleapis.com/v1/${RAIZ_DOCS}:commit`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ writes: writes.slice(i, i + LOTE) }),
    });
    if (!resposta.ok) {
      console.error(`Lote ${i / LOTE + 1} recusado (${resposta.status}): ${await resposta.text()}\nGravados antes deste lote: ${i}. Rodar de novo completa o que falta.`);
      process.exit(1);
    }
  }
  console.log(`Gravados ${writes.length} documentos na produção.`);
}

if (ehPrincipal(import.meta.url, process.argv[1])) await principal();
