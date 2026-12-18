/* ==========================================================================
   filtros-url.js - Filtros do quadro vindos da URL
   --------------------------------------------------------------------------
   O Levantamento abre o quadro ja filtrado:
     index.html?dep=MIGRACAO&resp=<email>&card=<id>
   Modulo puro (sem Firebase), testado em testes/kanban/.
   ========================================================================== */

// Le os filtros pedidos. O departamento so vale se a pessoa o tiver (o quadro
// confere quando a lista de departamentos chega). Usuario comum ja fica travado
// nele mesmo, entao o responsavel da URL nao se aplica a ele.
export function filtrosDaUrl(search, { soVeProprias = false } = {}) {
  const p = new URLSearchParams(search || "");
  return {
    departamento: (p.get("dep") || "").trim(),
    responsavel: soVeProprias ? "" : (p.get("resp") || "").trim().toLowerCase(),
    cardId: (p.get("card") || "").trim()
  };
}

// Link do Levantamento para o quadro filtrado.
export function linkDoQuadro({ departamento, responsavelEmail = "", cardId = "" }, base = "../index.html") {
  const partes = [`dep=${encodeURIComponent(departamento)}`];
  if (responsavelEmail) partes.push(`resp=${encodeURIComponent(responsavelEmail)}`);
  if (cardId) partes.push(`card=${encodeURIComponent(cardId)}`);
  return `${base}?${partes.join("&")}`;
}
