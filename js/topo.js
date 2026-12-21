// Barra do topo. No inicio (Quadro e Projetos): abas e o atalho de Configurações.
// Na area de Configurações (admin, relatorio, auditoria e a gestao dos projetos):
// as mesmas duas abas, cada uma com a configuracao da sua parte.
// O usuario logado entra por montarBarraUsuario (auth.js).
import { DEPARTAMENTO } from "../levantamento/js/modelo.js";

// O que a pessoa ve. `aberto`: modo aberto (setup inicial), em que qualquer
// logado abre a Configuração para cadastrar o primeiro administrador.
export function linksDoTopo(permissao, aberto = false) {
  const p = permissao || {};
  const gerencia = !!(p.admin || p.supervisor);
  const abreConfig = gerencia || aberto;
  return {
    projetos: !!(p.admin || (p.departamentos || []).includes(DEPARTAMENTO)),
    // Usuario comum vai direto ao Relatorio (Relatorio e Auditoria).
    atalho: {
      rotulo: abreConfig ? "Configurações" : "Relatórios",
      pagina: abreConfig ? "admin.html" : "relatorio.html",
      primeiroAcesso: aberto && !gerencia
    }
  };
}

// Mostra os links depois do login. `raiz`: caminho ate a pasta do quadro.
export function montarTopo(permissao, { raiz = "", aberto = false } = {}) {
  const { projetos, atalho } = linksDoTopo(permissao, aberto);
  document.getElementById("abaProjetos").style.display = projetos ? "" : "none";
  // Aba Quadros das Configurações: o usuario comum so tem Relatorio e Auditoria.
  const quadros = document.getElementById("abaQuadros");
  if (quadros) quadros.href = raiz + atalho.pagina;

  const link = document.getElementById("linkAdmin"); // so no inicio
  if (!link) return;
  link.href = raiz + atalho.pagina;
  link.textContent = `⚙ ${atalho.rotulo}`;
  link.title = atalho.primeiroAcesso
    ? "Área administrativa (modo aberto — cadastre o primeiro administrador)"
    : atalho.pagina === "admin.html" ? "Departamentos, acessos, relatório e auditoria" : "Relatórios e auditoria";
  link.classList.toggle("primeiro-acesso", atalho.primeiroAcesso);
  link.style.display = "";
}
