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

// Indices de campo (fieldOverrides, ex.: collection group de atividades.situacao).
// resposta = GET .../collectionGroups/-/fields?filter=indexConfig.usesAncestorConfig:false
export function camposProntos(resposta) {
  const todos = (resposta?.fields || []).flatMap((f) => {
    const [cg, campo] = f.name.split("/collectionGroups/")[1].split("/fields/");
    return (f.indexConfig?.indexes || []).map((i) => ({ nome: `${cg}.${campo} (${i.queryScope})`, state: i.state }));
  });
  const faltam = todos.filter((i) => i.state !== "READY").map((i) => `${i.nome} — ${i.state}`);
  return { prontos: todos.length - faltam.length, total: todos.length, faltam };
}
