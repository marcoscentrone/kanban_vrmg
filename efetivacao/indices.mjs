// Conferencia de indices compostos: quantos ja estao prontos (READY).
// resposta = GET https://firestore.googleapis.com/v1/projects/<p>/databases/(default)/collectionGroups/-/indexes
export function indicesProntos(resposta) {
  const lista = resposta?.indexes || [];
  const faltam = lista.filter((i) => i.state !== "READY").map((i) => {
    const cg = i.name.split("/collectionGroups/")[1].split("/")[0];
    return `${cg} (${(i.fields || []).map((f) => f.fieldPath).filter((f) => f !== "__name__").join(", ")}) — ${i.state}`;
  });
  return { prontos: lista.length - faltam.length, total: lista.length, faltam };
}
