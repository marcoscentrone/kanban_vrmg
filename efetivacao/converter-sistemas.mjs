// Converte na PRODUCAO o padrao dos sistemas para a lista de marcar (itens por sistema):
//   padraoItens    com possui SIM -> documento vazio (marcado); NAO/VERIFICAR -> apagado
//   padraoSubitens com possui SIM -> { itemId };                 NAO/VERIFICAR -> apagado
// So mexe em levantamento/dados/sistemas/*/padrao*. Cada gravacao exige que o documento
// ainda exista (nada e criado). Rodar de novo nao faz nada (o que ja esta convertido fica).
// Rodar: node efetivacao/converter-sistemas.mjs           (padrao: so mostra, nada grava)
//        node efetivacao/converter-sistemas.mjs --gravar  (grava; so com o OK do Marcos)
import { PROJETO, clienteDeLeitura, tokenDoCli, docDoRest, camposParaRest, ehPrincipal } from "./firestore-rest.mjs";

const SISTEMAS = "levantamento/dados/sistemas";
const RAIZ_DOCS = `projects/${PROJETO}/databases/(default)/documents`;
const LOTE = 500;
const SIM = 1;
const PADRAO = new RegExp(`^${SISTEMAS}/[^/]+/(padraoItens|padraoSubitens)/[^/]+$`);

// docs: [{ caminho, dados }] do padrao dos sistemas -> { gravar: [{ caminho, dados }], apagar: [caminho] }
// Subitem so fica marcado se o item dele (no mesmo sistema) ficar marcado; senao, ao
// escolher o sistema, o subitem traria o item de volta como SIM.
export function converterPadrao(docs) {
  const gravar = [], apagar = [];
  const lidos = docs.map(({ caminho, dados }) => {
    const m = caminho.match(PADRAO);
    if (!m) throw new Error(`fora do padrão dos sistemas: ${caminho}`);
    const ehItem = m[1] === "padraoItens";
    const novo = ehItem ? {} : { itemId: dados.itemId };
    const chaves = Object.keys(dados);
    const jaConvertido = chaves.length === Object.keys(novo).length && chaves.every((k) => k in novo);
    const sistema = caminho.split("/").slice(0, 4).join("/");
    return { caminho, dados, ehItem, novo, jaConvertido, sistema, id: caminho.split("/").pop() };
  });
  const itensMarcados = new Set();
  for (const d of lidos.filter((x) => x.ehItem)) {
    if (d.jaConvertido) itensMarcados.add(`${d.sistema}|${d.id}`);
    else if (d.dados.possui === SIM) { itensMarcados.add(`${d.sistema}|${d.id}`); gravar.push({ caminho: d.caminho, dados: d.novo }); }
    else apagar.push(d.caminho);
  }
  for (const d of lidos.filter((x) => !x.ehItem)) {
    const itemFica = typeof d.dados.itemId === "string" && itensMarcados.has(`${d.sistema}|${d.dados.itemId}`);
    if (itemFica && d.jaConvertido) continue;
    if (itemFica && d.dados.possui === SIM) gravar.push({ caminho: d.caminho, dados: d.novo });
    else apagar.push(d.caminho);
  }
  return { gravar, apagar };
}

// Gravacoes do :commit do REST: so documentos que existem (currentDocument.exists = true).
export function loteDeConversao({ gravar, apagar }) {
  return [
    ...gravar.map(({ caminho, dados }) => ({
      update: { name: `${RAIZ_DOCS}/${caminho}`, fields: camposParaRest(dados) }, currentDocument: { exists: true } })),
    ...apagar.map((caminho) => ({ delete: `${RAIZ_DOCS}/${caminho}`, currentDocument: { exists: true } }))
  ];
}

async function principal() {
  const gravar = process.argv.includes("--gravar");
  const token = tokenDoCli();
  const cli = clienteDeLeitura(token);

  const docs = [];
  const sistemas = (await cli.listarDocumentos(SISTEMAS)).map(docDoRest);
  for (const s of sistemas) {
    for (const sub of ["padraoItens", "padraoSubitens"]) {
      for (const d of await cli.listarDocumentos(`${s.caminho}/${sub}`)) if (d.createTime) docs.push(docDoRest(d));
    }
  }
  const r = converterPadrao(docs);
  console.log(`Sistemas: ${sistemas.length}; documentos de padrão: ${docs.length}.`);
  console.log(`  ${String(r.gravar.length).padStart(5)}  ficam marcados (eram SIM)`);
  console.log(`  ${String(r.apagar.length).padStart(5)}  saem (eram NÃO ou VERIFICAR, ou subitem de item que sai)`);
  console.log(`  ${String(docs.length - r.gravar.length - r.apagar.length).padStart(5)}  já estavam no formato novo`);
  for (const c of r.apagar) console.log(`     sai: ${c.slice(SISTEMAS.length + 1)}`);
  console.log("\nConversão conferida.");
  if (!gravar) { console.log("Modo de conferência: nada gravado (para gravar: --gravar)."); return; }

  const writes = loteDeConversao(r);
  for (let i = 0; i < writes.length; i += LOTE) {
    const lote = writes.slice(i, i + LOTE);
    const resp = await fetch(`https://firestore.googleapis.com/v1/${RAIZ_DOCS}:commit`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ writes: lote }),
    });
    if (!resp.ok) {
      console.error(`Lote ${i / LOTE + 1} recusado (${resp.status}): ${await resp.text()}\nGravados antes deste lote: ${i}.`);
      process.exit(1);
    }
  }
  console.log(`Convertidos ${writes.length} documentos.`);
}

if (ehPrincipal(import.meta.url, process.argv[1])) await principal();
