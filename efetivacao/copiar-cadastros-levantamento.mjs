// Copia do TESTE para a PRODUCAO so os cadastros do Levantamento:
//   catalogoItens (+ catalogoSubitens), catalogoPronto, sistemas (+ padraoItens, padraoSubitens).
// Projetos, resumos, auditoria e o resto do teste NAO vao.
// Mesmos ids e mesmos dados. Para sem gravar se a producao ja tiver qualquer documento
// num destino, e cada gravacao exige que o documento ainda nao exista (nada e sobrescrito).
// Rodar: node efetivacao/copiar-cadastros-levantamento.mjs           (padrao: so mostra, nada grava)
//        node efetivacao/copiar-cadastros-levantamento.mjs --gravar  (grava; so com o OK do Marcos)
import { fileURLToPath } from "node:url";
import { PROJETO, clienteDeLeitura, tokenDoCli, docDoRest, camposParaRest } from "./firestore-rest.mjs";

const RAIZ_TESTE = "teste_levantamento/dados";
const RAIZ_DOCS = `projects/${PROJETO}/databases/(default)/documents`;
const LOTE = 500;
// Colecao de primeiro nivel -> subcolecoes permitidas dentro de cada documento.
const CADASTROS = { catalogoItens: ["catalogoSubitens"], catalogoPronto: [], sistemas: ["padraoItens", "padraoSubitens"] };

// "teste_levantamento/dados/teste_sistemas/s1" -> "levantamento/dados/sistemas/s1" (ids nao mudam).
export function caminhoDeProducao(caminho) {
  return caminho.split("/").map((s, i) => (i % 2 === 0 && s.startsWith("teste_") ? s.slice(6) : s)).join("/");
}

// Documento de um dos seis cadastros, dentro de teste_levantamento/dados.
export function ehCadastro(caminho) {
  if (!caminho.startsWith(RAIZ_TESTE + "/")) return false;
  const s = caminho.slice(RAIZ_TESTE.length + 1).split("/");
  const col = (x) => (x?.startsWith("teste_") ? x.slice(6) : null);
  const primeira = col(s[0]);
  if (!(primeira in CADASTROS)) return false;
  if (s.length === 2) return true;
  return s.length === 4 && CADASTROS[primeira].includes(col(s[2]));
}

// Gravacoes do :commit do REST: so cria (currentDocument.exists = false).
export function loteDeGravacao(docs) {
  return docs.map(({ caminho, dados }) => ({
    update: { name: `${RAIZ_DOCS}/${caminho}`, fields: camposParaRest(dados) },
    currentDocument: { exists: false },
  }));
}

async function principal() {
  const gravar = process.argv.includes("--gravar");
  const token = tokenDoCli();
  const cli = clienteDeLeitura(token);

  // 1. Le do teste os documentos dos cadastros (com as subcolecoes permitidas).
  const doTeste = [];
  const foraDaCopia = [];
  for (const c of await cli.listarColecoes(RAIZ_TESTE)) {
    if (!(c.startsWith("teste_") && c.slice(6) in CADASTROS)) { foraDaCopia.push(c); continue; }
    for (const doc of await cli.listarDocumentos(`${RAIZ_TESTE}/${c}`)) {
      const d = docDoRest(doc);
      if (doc.createTime) doTeste.push(d);
      for (const sub of await cli.listarColecoes(d.caminho)) {
        for (const s of await cli.listarDocumentos(`${d.caminho}/${sub}`)) {
          const ds = docDoRest(s);
          if (s.createTime && ehCadastro(ds.caminho)) doTeste.push(ds);
        }
      }
    }
  }
  const copiar = doTeste.filter((d) => ehCadastro(d.caminho)).map((d) => ({ caminho: caminhoDeProducao(d.caminho), dados: d.dados }));

  // 2. Conta por colecao de destino e confere que a producao esta vazia em todas.
  const porColecao = {};
  for (const d of copiar) {
    const col = d.caminho.split("/").slice(0, -1).join("/");
    (porColecao[col] ||= []).push(d);
  }
  const grupo = (col) => col.split("/").map((s, i) => (i % 2 ? "*" : s)).join("/");
  const resumo = {};
  for (const col of Object.keys(porColecao)) resumo[grupo(col)] = (resumo[grupo(col)] || 0) + porColecao[col].length;
  console.log("Iriam para a produção:");
  for (const [g, n] of Object.entries(resumo).sort()) console.log(`  ${String(n).padStart(5)}  ${g}`);
  console.log(`  ${String(copiar.length).padStart(5)}  documentos no total`);
  if (foraDaCopia.length) console.log(`Ficam no teste (não são cadastro): ${foraDaCopia.join(", ")}`);

  const ocupadas = [];
  for (const col of Object.keys(porColecao)) {
    if ((await cli.listarDocumentos(col)).length) ocupadas.push(col);
  }
  if (ocupadas.length) {
    console.error(`\nPARADO: a produção já tem documentos em ${ocupadas.join(", ")}. Nada foi gravado.`);
    process.exit(1);
  }
  console.log("\nProdução vazia nesses destinos: pode copiar.");
  if (!gravar) { console.log("Modo de conferência: nada gravado (para gravar: --gravar)."); return; }

  // 3. Grava em lotes de ate 500, so criando.
  for (let i = 0; i < copiar.length; i += LOTE) {
    const writes = loteDeGravacao(copiar.slice(i, i + LOTE));
    const r = await fetch(`https://firestore.googleapis.com/v1/${RAIZ_DOCS}:commit`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ writes }),
    });
    if (!r.ok) {
      console.error(`Lote ${i / LOTE + 1} recusado (${r.status}): ${await r.text()}\nGravados antes deste lote: ${i}.`);
      process.exit(1);
    }
    console.log(`  lote ${i / LOTE + 1}: ${writes.length} gravados`);
  }
  console.log(`Copiados ${copiar.length} documentos.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await principal();
