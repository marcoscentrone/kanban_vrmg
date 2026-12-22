// Campos do card copiados para a colecao de arquivo (cards_finalizados /
// cards_cancelados). Usado pelo quadro e pelo Levantamento. Modulo puro.
export function dadosParaArquivo(card) {
  const dados = {
    titulo: card.titulo || "",
    descricao: card.descricao || "",
    coluna: card.coluna || "",
    departamento: card.departamento || "",
    responsavel: card.responsavel || "",
    responsavelEmail: card.responsavelEmail || "",
    prioridade: card.prioridade || "media",
    inicioPrevisto: card.inicioPrevisto || "",
    fimPrevisto: card.fimPrevisto || "",
    finalizadoEm: card.finalizadoEm || null,
    criadoPor: card.criadoPor || "",
    criadoEm: card.criadoEm || null,
    subtarefas: card.subtarefas || []
  };
  // Card ligado a um projeto do Levantamento leva o vinculo junto.
  if (card.levantamentoId) dados.levantamentoId = card.levantamentoId;
  return dados;
}
