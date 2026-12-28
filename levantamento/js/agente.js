// Conversa com o agente local (agente/): o programa Java que executa o SELECT das
// tarefas do checklist no PostgreSQL deste computador e grava as planilhas.
// Sem Firebase. O fetch vem de fora para os testes.

export const URL_AGENTE = "http://127.0.0.1:47811";
const TEMPO_CONSULTA_MS = 130000; // o agente para o SQL em 2 min
const TEMPO_EXPORTAR_MS = 610000; // e a exportacao em 10 min
const TEMPO_CURTO_MS = 20000;

export const nomeDaPlanilha = (linha) => (linha.nomeRelatorio || "").trim() || linha.descricao;

// Banco escolhido, guardado no navegador por projeto: os nomes mudam de um computador para outro.
export const chaveDoBanco = (projetoId) => `lev-agente-banco:${projetoId}`;

// Banco conectado neste projeto. Vai no sessionStorage: vale para esta aba (trocar de aba
// ou recarregar mantem), e fechar a aba desconecta. Sem armazem, lembra so enquanto a pagina vive.
export function conexaoDoBanco(armazem, projetoId) {
  const chave = chaveDoBanco(projetoId);
  let memoria = "";
  return {
    ler() {
      try { const v = armazem && armazem.getItem(chave); if (v != null) return v; } catch { /* sem armazem */ }
      return memoria;
    },
    gravar(banco) {
      memoria = banco || "";
      try { if (armazem) armazem.setItem(chave, memoria); } catch { /* sem armazem */ }
    },
    esquecer() {
      memoria = "";
      try { if (armazem) armazem.removeItem(chave); } catch { /* sem armazem */ }
    }
  };
}

export function bancoInicial({ salvo, padrao, bancos }) {
  if (salvo && bancos.includes(salvo)) return salvo;
  if (padrao && bancos.includes(padrao)) return padrao;
  return bancos[0] || "";
}

// So para mostrar: o nome final (limpo) quem decide e o agente.
export function destinoDaPlanilha(pasta, nome) {
  const p = (pasta || "").trim();
  if (!p) return "";
  const barra = p.includes("\\") || /^[A-Za-z]:/.test(p) ? "\\" : "/";
  const base = p.endsWith(barra) ? p.slice(0, -1) : p;
  return [base, "PLANILHAS", "ENVIAR", `${nome}.csv`].join(barra);
}

const desligado = () => Object.assign(
  new Error("O agente não respondeu. Abra o iniciar-agente.bat (e deixe a janela aberta) e tente de novo. "
  + "Se ele já está aberto, o navegador pode estar bloqueando: clique no cadeado ao lado do endereço "
  + "e permita o acesso à rede local."),
  { codigo: "desligado" });

export function criarAgente(fazerFetch = (...a) => fetch(...a)) {
  async function chamar(caminho, corpo, tempoMs) {
    const parar = typeof AbortController === "function" ? new AbortController() : null;
    const relogio = parar ? setTimeout(() => parar.abort(), tempoMs) : null;
    let resp;
    try {
      resp = await fazerFetch(URL_AGENTE + caminho, {
        method: corpo ? "POST" : "GET",
        headers: corpo ? { "Content-Type": "application/json" } : undefined,
        body: corpo ? JSON.stringify(corpo) : undefined,
        signal: parar ? parar.signal : undefined
      });
    } catch (e) {
      if (e && e.name === "AbortError") throw Object.assign(new Error("O agente demorou demais para responder."), { codigo: "tempo" });
      throw desligado();
    } finally {
      if (relogio) clearTimeout(relogio);
    }
    let dados = null;
    try { dados = await resp.json(); } catch { /* resposta sem JSON */ }
    if (!resp.ok) {
      throw Object.assign(new Error((dados && dados.erro) || `O agente recusou o pedido (${resp.status}).`),
        { codigo: dados && dados.codigo, status: resp.status });
    }
    return dados;
  }
  return {
    status: () => chamar("/status", null, TEMPO_CURTO_MS),
    bancos: () => chamar("/bancos", null, TEMPO_CURTO_MS),
    executar: ({ banco, sql }) => chamar("/executar", { banco, sql }, TEMPO_CONSULTA_MS),
    exportar: ({ banco, sql, pasta, nome, seExistir }) =>
      chamar("/exportar", { banco, sql, pasta, nome, ...(seExistir ? { seExistir } : {}) }, TEMPO_EXPORTAR_MS)
  };
}
