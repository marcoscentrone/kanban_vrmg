// Firebase falso para medir leituras (testes/leituras/medir.mjs). Responde as
// mesmas funcoes do SDK que o site usa e conta cada documento entregue, como o
// Firestore cobra: 1 por documento, 1 por consulta vazia, 1 por getDoc e 1 por
// 1000 documentos contados. Os dados vem de /dados.json.
const DB = await (await fetch("/dados.json")).json();
const U = new URLSearchParams(location.search).get("u") || "ana";
const EMAIL = U + "@vrbelohorizonte.com.br";
const MEU = DB["kanban_acessos/" + EMAIL] || {};
const LEITURAS = (window.__leituras = {});
const ESCRITAS = (window.__escritas = []);

const nomeColecao = (caminho) => { const s = caminho.split("/"); return s[s.length % 2 ? s.length - 1 : s.length - 2]; };
const contar = (caminho, n) => { const c = nomeColecao(caminho); LEITURAS[c] = (LEITURAS[c] || 0) + n; };

function ts(v) {
  if (typeof v === "string" && /^\d{4}-\d\d-\d\dT/.test(v)) {
    const d = new Date(v);
    return { toDate: () => d, toMillis: () => +d, seconds: Math.floor(d / 1000), nanoseconds: 0, valueOf: () => +d };
  }
  if (Array.isArray(v)) return v.map(ts);
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ts(x)]));
  return v;
}
const snapDoc = (p) => ({ id: p.split("/").pop(), ref: { path: p, id: p.split("/").pop() }, exists: () => p in DB, data: () => (p in DB ? ts(DB[p]) : undefined), get: (k) => ts(DB[p] && DB[p][k]) });

// Regras, so o que muda a contagem: usuario comum nao lista acessos nem cards
// fora do proprio filtro; supervisor so lista cards com filtro de departamento.
function negado(q) {
  if (MEU.admin) return false;
  const f = (campo) => q.w.find((w) => w.f === campo);
  const c = nomeColecao(q.path);
  const comum = !MEU.supervisor;
  if (c === "kanban_acessos" && comum && !f("departamentos")) return true;
  if (["kanban_cards", "cards_finalizados", "cards_cancelados", "kanban_auditoria"].includes(c)) {
    if (!f("departamento") && !f("responsavelEmail") && !f("cardId")) return true;
    if (comum && c !== "kanban_auditoria" && !f("responsavelEmail")) return true;
  }
  return false;
}

const OPS = {
  "==": (a, v) => a === v, "!=": (a, v) => a !== v, "in": (a, v) => v.includes(a),
  ">=": (a, v) => a >= v, "<=": (a, v) => a <= v, ">": (a, v) => a > v, "<": (a, v) => a < v,
  "array-contains": (a, v) => (a || []).includes(v), "array-contains-any": (a, v) => (a || []).some((x) => v.includes(x))
};
const valor = (x) => (x && typeof x === "object" && "seconds" in x ? new Date(x.seconds * 1000).toISOString() : x && x.toISOString ? x.toISOString() : x);

function executar(q) {
  const filhos = (p) => q.grupo ? nomeColecao(p) === q.path && p.split("/").length % 2 === 0
    : p.startsWith(q.path + "/") && !p.slice(q.path.length + 1).includes("/");
  let docs = Object.keys(DB).filter((p) => filhos(p) && q.w.every((w) => (OPS[w.o] || (() => true))(DB[p][w.f], valor(w.v))));
  for (const o of [...q.ordem].reverse()) {
    docs.sort((a, b) => (DB[a][o.f] > DB[b][o.f] ? 1 : DB[a][o.f] < DB[b][o.f] ? -1 : 0) * (o.d === "desc" ? -1 : 1));
  }
  if (q.depois) docs = docs.slice(docs.indexOf(q.depois) + 1);
  if (q.max != null) docs = docs.slice(0, q.max);
  return docs;
}
function lista(q) {
  if (negado(q)) { const e = new Error("Missing or insufficient permissions."); e.code = "permission-denied"; throw e; }
  const docs = executar(q).map(snapDoc);
  contar(q.path, Math.max(1, docs.length));
  return { docs, size: docs.length, empty: !docs.length, forEach: (f) => docs.forEach(f), docChanges: () => docs.map((d) => ({ type: "added", doc: d })), metadata: { fromCache: false, hasPendingWrites: false } };
}

let auto = 0;
const juntar = (base, s) => [base && base.path, ...s].filter(Boolean).join("/");
export const doc = (base, ...s) => { const path = s.length ? juntar(base, s) : juntar(base, ["auto" + (++auto)]); return { path, id: path.split("/").pop(), tipo: "doc" }; };
export const collection = (base, ...s) => ({ path: juntar(base, s), id: s[s.length - 1], w: [], ordem: [], tipo: "col" });
export const collectionGroup = (db, nome) => ({ path: nome, w: [], ordem: [], grupo: true, tipo: "col" });
export const where = (f, o, v) => ({ w: { f, o, v } });
export const orderBy = (f, d = "asc") => ({ ordem: { f, d } });
export const limit = (n) => ({ max: n });
export const startAfter = (d) => ({ depois: d && d.ref ? d.ref.path : null });
export const documentId = () => "__name__";
export const query = (c, ...r) => r.filter(Boolean).reduce((q, x) => ({
  ...q, w: x.w ? [...q.w, x.w] : q.w, ordem: x.ordem ? [...q.ordem, x.ordem] : q.ordem,
  max: "max" in x ? x.max : q.max, depois: "depois" in x ? x.depois : q.depois
}), { ...c });
export const getDoc = async (r) => { contar(r.path, 1); return snapDoc(r.path); };
export const getDocFromServer = getDoc;
export const getDocs = async (q) => lista(q);
export const getDocsFromServer = getDocs;
export const getCountFromServer = async (q) => {
  if (negado(q)) { const e = new Error("Missing or insufficient permissions."); e.code = "permission-denied"; throw e; }
  const n = executar(q).length; contar(q.path, Math.max(1, Math.ceil(n / 1000)));
  return { data: () => ({ count: n }) };
};
export const onSnapshot = (r, ...a) => {
  const ok = a.find((x) => typeof x === "function");
  const erro = a.filter((x) => typeof x === "function")[1];
  setTimeout(() => {
    try { ok(r.tipo === "doc" ? (contar(r.path, 1), snapDoc(r.path)) : lista(r)); }
    catch (e) { if (erro) erro(e); else console.error(e); }
  }, 0);
  return () => {};
};
const escrever = (tipo) => async (r, d) => { ESCRITAS.push([tipo, r.path]); return r.tipo === "col" ? doc(r) : undefined; };
export const setDoc = escrever("set"), updateDoc = escrever("update"), deleteDoc = escrever("delete"), addDoc = escrever("add");
export const writeBatch = () => { const ops = []; return {
  set: (r) => ops.push(["set", r.path]), update: (r) => ops.push(["update", r.path]), delete: (r) => ops.push(["delete", r.path]),
  commit: async () => { ESCRITAS.push(...ops); } }; };
export const runTransaction = async (db, fn) => fn({ get: getDoc, set: () => {}, update: () => {}, delete: () => {} });
export const serverTimestamp = () => new Date(), deleteField = () => null, arrayUnion = (...x) => x, arrayRemove = () => [], increment = (n) => n;
export class Timestamp { static fromDate(d) { return d; } static now() { return new Date(); } }
export const initializeFirestore = () => ({ path: "" }), getFirestore = () => ({ path: "" });
export const persistentLocalCache = () => null, persistentMultipleTabManager = () => null, memoryLocalCache = () => null;
export const connectFirestoreEmulator = () => {}, connectAuthEmulator = () => {};
export const initializeApp = () => ({}), getAuth = () => ({ currentUser: null });
const nada = async () => {};
export const signInWithPopup = nada, signOut = nada, setPersistence = nada, browserLocalPersistence = 1;
export class GoogleAuthProvider { setCustomParameters() {} }
export const onAuthStateChanged = (a, cb) => { setTimeout(() => cb({ email: EMAIL, emailVerified: true, displayName: U, photoURL: "" }), 0); return () => {}; };
