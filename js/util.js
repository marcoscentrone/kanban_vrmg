// Funcoes comuns das telas. Sem Firebase: testadas em testes/kanban/util.test.mjs.

export const $ = (id) => document.getElementById(id);

// Escapa tambem " e ' de proposito: o texto vai para dentro de atributos
// (title="...", value="...", data-x="..."), e uma aspa nao escapada quebraria
// o atributo e abriria espaco para XSS armazenado.
export function escapeHtml(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// "marcos.centrone@..." -> "Marcos Centrone".
export function nomeDoEmail(email) {
  return (email || "")
    .split("@")[0]
    .split(/[._-]+/)
    .filter(Boolean)
    .map((p) => p[0].toUpperCase() + p.slice(1))
    .join(" ");
}

// Linha de status da tela: setStatus(msg, isErro). esconderVazio: some sem texto.
export function criarStatus(el, { esconderVazio = false } = {}) {
  return (msg, isErro = false) => {
    el.textContent = msg;
    el.classList.toggle("error", !!isErro);
    if (esconderVazio) el.style.display = msg ? "" : "none";
  };
}
