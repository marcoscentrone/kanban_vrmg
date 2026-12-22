// Partes puras da tela da auditoria (js/auditoria-tela.js).
// Testado em testes/kanban/auditoria-janela.test.mjs.

// Registros que estavam na janela ao vivo e sairam dela (empurrados por
// registros novos). A trilha nao apaga registros: quem sai so ficou mais antigo.
export function saidosDaJanela(anteriores, atuais) {
  const ficam = new Set(atuais.map((r) => r.id));
  return anteriores.filter((r) => !ficam.has(r.id));
}

// Data do filtro (yyyy-mm-dd) pronta para consultar: vazia, ou com ano >= 2000.
// Enquanto o ano e digitado o campo passa por 0002, 0020, 0202...
export function dataDeFiltroValida(valor) {
  return !valor || Number(String(valor).slice(0, 4)) >= 2000;
}
