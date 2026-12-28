// Troca o cadastro do checklist (levantamento/dados/checklist/atual) pelo padrao
// do codigo (CHECKLIST_INICIAL: as 53 atividades do Ruan, 28/12/2026).
//   - substitui as etapas e tarefas inteiras; as respostas ja marcadas nos
//     projetos nao sao tocadas: as das tarefas antigas ficam inativas;
//   - rodar de novo, ja igual, nao grava nada.
// Rodar: node efetivacao/trocar-checklist.mjs [--teste | --producao] [--gravar]
//   sem --gravar: so mostra o que faria; sem destino: site de teste;
//   --gravar exige dizer o destino e pede SIM antes de gravar.
//   Gravar so com o OK do Marcos.
import readline from "node:readline/promises";
import { PROJETO, clienteDeLeitura, tokenDoCli, docDoRest, camposParaRest, ehPrincipal } from "./firestore-rest.mjs";
import { destinoDe, raizDe } from "./criar-sistemas.mjs";
import { validarCadastro } from "../levantamento/js/checklist-modelo.js";
import { CHECKLIST_INICIAL } from "../levantamento/js/checklist-padrao.js";

const RAIZ_DOCS = `projects/${PROJETO}/databases/(default)/documents`;
const col = (teste, nome) => (teste ? "teste_" : "") + nome;
const contar = (cad) => cad && Array.isArray(cad.etapas)
  ? { etapas: cad.etapas.length, tarefas: cad.etapas.reduce((n, e) => n + (e.tarefas || []).length, 0) }
  : null;

export function resumoDaTroca(atual, novo) {
  const so = (cad) => JSON.stringify(cad ? cad.etapas : null);
  return { antes: contar(atual), depois: contar(novo), igual: so(atual) === so(novo) };
}

// Escrita do :commit do REST. atualizadoEm = hora do servidor.
export function escritaDoChecklist(cad, raizDocs = RAIZ_DOCS, teste = false) {
  return {
    update: { name: `${raizDocs}/${raizDe(teste)}/${col(teste, "checklist")}/atual`, fields: camposParaRest({ etapas: cad.etapas }) },
    updateTransforms: [{ fieldPath: "atualizadoEm", setToServerValue: "REQUEST_TIME" }]
  };
}

async function principal() {
  const destino = destinoDe(process.argv.slice(2));
  if (destino.erro) { console.error(destino.erro); process.exit(1); }
  const { gravar, teste } = destino;
  const erros = validarCadastro(CHECKLIST_INICIAL);
  if (erros.length) throw new Error(`Checklist padrão inválido: ${erros[0]}`);
  const token = tokenDoCli();
  const cli = clienteDeLeitura(token);
  const doc = (await cli.listarDocumentos(`${raizDe(teste)}/${col(teste, "checklist")}`)).map(docDoRest)
    .find((d) => d.caminho.endsWith("/atual"));
  const atual = doc ? { etapas: doc.dados.etapas || [] } : null;
  const r = resumoDaTroca(atual, CHECKLIST_INICIAL);
  const txt = (c) => (c ? `${c.etapas} etapas e ${c.tarefas} tarefas` : "ainda não cadastrado");
  console.log(`Ambiente: ${teste ? "SITE DE TESTE (teste_)" : "PRODUÇÃO"}.`);
  console.log(`Cadastro hoje: ${txt(r.antes)}.`);
  console.log(`Fica: ${txt(r.depois)}.`);
  if (r.igual) { console.log("Já está igual. Nada a gravar."); return; }
  if (!gravar) { console.log(`Modo de conferência: nada gravado (para gravar: ${teste ? "--teste" : "--producao"} --gravar).`); return; }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const resp = (await rl.question(`\nTrocar o checklist no ${teste ? "SITE DE TESTE" : "PRODUÇÃO"}? Digite SIM para seguir: `)).trim();
  rl.close();
  if (resp !== "SIM") { console.log("Parado a seu pedido. Nada foi gravado."); return; }
  const http = await fetch(`https://firestore.googleapis.com/v1/${RAIZ_DOCS}:commit`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ writes: [escritaDoChecklist(CHECKLIST_INICIAL, RAIZ_DOCS, teste)] })
  });
  if (!http.ok) { console.error(`Recusado (${http.status}): ${await http.text()}`); process.exit(1); }
  console.log("Checklist trocado.");
}

if (ehPrincipal(import.meta.url, process.argv[1])) await principal();
