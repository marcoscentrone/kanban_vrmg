// Resumo por CNPJ no Firestore (ver resumo.js). Nenhuma falha daqui pode impedir
// a gravacao do projeto: o resumo so serve para o aviso de CNPJ repetido, e a
// lista de Projetos (supervisao/admin) conserta o que ficar para tras.
import {
  doc, collection, query, where, getDoc, getDocs, setDoc, deleteDoc
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { RAIZ, colecao, caminhoProjeto } from "./modelo.js";
import { resumoDoProjeto, projetosDasOps, corrigirResumos, avisoCnpjRepetido, resumoNasOps } from "./resumo.js";

const COLECAO = `${RAIZ}/${colecao("resumosCnpj")}`;
const ref = (db, id) => doc(db, `${COLECAO}/${id}`);
const lista = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

async function gravarDoProjeto(db, id, tentativas = 2) {
  const snap = await getDoc(doc(db, caminhoProjeto(id)));
  if (!snap.exists()) return;
  try {
    await setDoc(ref(db, id), resumoDoProjeto(snap.data()));
  } catch (e) {
    // A regra exige o resumo igual ao projeto: se ele mudou no meio, le de novo.
    if (tentativas <= 1) throw e;
    await gravarDoProjeto(db, id, tentativas - 1);
  }
}

// Todas de uma vez; quem falhar so vai para o console.
async function semParar(tarefas) {
  for (const r of await Promise.allSettled(tarefas)) {
    if (r.status === "rejected") console.error("[levantamento] resumo por CNPJ:", r.reason);
  }
}

// Chamada por executarOps depois que o lote principal ja foi gravado.
export async function sincronizarResumos(db, ops) {
  const { gravar, apagar } = projetosDasOps(ops);
  await semParar([
    ...gravar.map((id) => {
      // Projeto gravado inteiro: o resumo sai do lote, sem ler de novo. Se a
      // regra recusar (projeto mudou no meio), le e tenta de novo.
      const pronto = resumoNasOps(ops, id);
      return pronto ? setDoc(ref(db, id), pronto).catch(() => gravarDoProjeto(db, id)) : gravarDoProjeto(db, id);
    }),
    ...apagar.map((id) => deleteDoc(ref(db, id)))
  ]);
}

// Cria os resumos que faltam e corrige os desatualizados. `projetos`: TODOS.
export async function conferirResumos(db, projetos) {
  const { gravar, apagar } = corrigirResumos(projetos, lista(await getDocs(collection(db, COLECAO))));
  await semParar([
    ...gravar.map(({ id, dados }) => setDoc(ref(db, id), dados)),
    ...apagar.map((id) => deleteDoc(ref(db, id)))
  ]);
}

// Pergunta antes de usar um CNPJ que ja tem projeto. true = pode continuar.
export async function confirmarCnpj(db, cnpj, ignorarId = "") {
  let aviso;
  try {
    const snap = await getDocs(query(collection(db, COLECAO), where("cnpj", "==", cnpj)));
    aviso = avisoCnpjRepetido(lista(snap), cnpj, ignorarId);
  } catch (e) {
    console.error("[levantamento] consulta do CNPJ:", e);
    aviso = "Não foi possível conferir se este CNPJ já tem projeto.\n\nDeseja continuar?";
  }
  return !aviso || confirm(aviso);
}
