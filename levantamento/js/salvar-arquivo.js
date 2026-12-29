// Salvar um arquivo no computador. No Chrome/Edge abre a janela "Salvar como"
// (a pessoa escolhe a pasta); nos outros navegadores, vai para os Downloads.

const TIPO_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Pergunta onde salvar. Tem de ser chamada logo no clique (o navegador exige).
 *  Devolve o destino, null se a pessoa cancelou, ou "baixar" se o navegador nao pergunta. */
export async function escolherDestino(nome) {
  if (typeof window.showSaveFilePicker !== "function") return "baixar";
  try {
    return await window.showSaveFilePicker({
      suggestedName: nome,
      types: [{ description: "Planilha do Excel", accept: { [TIPO_XLSX]: [".xlsx"] } }]
    });
  } catch (e) {
    if (e && e.name === "AbortError") return null;
    return "baixar"; // bloqueado (ex.: dentro de um frame): baixa normal
  }
}

export async function gravarNoDestino(destino, bytes, nome) {
  if (destino !== "baixar") {
    const saida = await destino.createWritable();
    await saida.write(new Blob([bytes], { type: TIPO_XLSX }));
    await saida.close();
    return;
  }
  const url = URL.createObjectURL(new Blob([bytes], { type: TIPO_XLSX }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
