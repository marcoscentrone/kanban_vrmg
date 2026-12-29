// Levantamento: regras de negocio puras (sem Firebase), usadas pelas telas, pelo
// Kanban (card ligado) e pelos testes.
import { DEPARTAMENTO, RESP_SIM, RESP_NAO, RESP_VERIFICAR, tituloCard, SISTEMA_PADRAO } from "./modelo.js";
import { colunasDe } from "../../js/colunas.js";
import { lerPadroes, subtarefasIniciais } from "../../js/subtarefas.js";

// O que ainda impede finalizar o projeto (e o card ligado). Lista vazia = pode.
//   itens:    { [itemId]: { descricao, possui?, migrado, validado, atualizado } } (a lista do projeto)
//   subitens: nao contam para finalizar (ficam so como anotacao do que foi migrado)
//   catalogo: { [itemId]: { descricao, temAtualizado, subitens: { [subId]: { descricao } } } }
// So contam as linhas ativas (item ainda no catalogo).
export function pendenciasFinalizacao({ subtarefas, itens, catalogo, colunaCard, colunaFinal }) {
  const lista = [];
  if (colunaCard !== colunaFinal) lista.push("Mova o card para a última coluna do Kanban primeiro");

  for (const s of subtarefas || []) {
    if (s.estado !== "feito") lista.push(`Subtarefa "${s.nome}" não está feita`);
  }

  const ativos = Object.entries(itens || {}).filter(([itemId]) => linhaAtiva(itemId, null, catalogo));
  if (!ativos.length) lista.push("Escolha o sistema do cliente para trazer os itens");

  for (const [itemId, item] of ativos) {
    const cat = catalogo[itemId];
    const nome = cat.descricao ?? item.descricao ?? itemId;
    if (item.possui === RESP_VERIFICAR) {
      lista.push(`${nome}: possui está VERIFICAR`);
    } else if (item.possui === RESP_SIM) {
      const falta = faltando(item, cat.temAtualizado !== false);
      if (falta.length) lista.push(`${nome}: falta ${falta.join(", ")}`);
    } else if (item.possui !== RESP_NAO) {
      lista.push(`${nome}: possui não respondido`);
    }
  }
  return lista;
}

// A linha do projeto vale (conta e pode ser mexida) enquanto o item, e o
// subitem quando for subitem, existem no catalogo. Excluido = inativa.
export function linhaAtiva(itemId, subId, catalogo) {
  const cat = (catalogo || {})[itemId];
  if (!cat) return false;
  return subId == null || !!(cat.subitens || {})[subId];
}

// Linhas a acrescentar na lista do projeto ao escolher (ou trocar) o sistema:
// so o que ainda nao esta na lista; o que ja esta nunca muda.
//   padrao: { itens: Set<itemId>, subitens: Map<subId, itemId> }
//   possui: resposta que as linhas novas recebem (sem ela, fica vazio: "Incluir item").
//   obs: observacao do sistema (Obs); a linha nova leva o texto dela.
export function listaDoSistema({ catalogo, padrao, possui, obs, itensAtuais, subitensAtuais }) {
  const itens = {}, subitens = {};
  const resp = possui == null ? {} : { possui };
  const linhaItem = (itemId) => {
    if ((itensAtuais || {})[itemId] || itens[itemId] || !linhaAtiva(itemId, null, catalogo)) return;
    const cat = catalogo[itemId];
    itens[itemId] = { descricao: cat.descricao, temAtualizado: cat.temAtualizado !== false, ...resp,
      migrado: false, validado: false, atualizado: false, observacao: obs?.itens?.get(itemId) || "" };
  };
  for (const itemId of padrao?.itens || []) linhaItem(itemId);
  for (const [subId, itemId] of padrao?.subitens || []) {
    if ((subitensAtuais || {})[subId] || !linhaAtiva(itemId, subId, catalogo)) continue;
    linhaItem(itemId); // subitem marcado traz o item dele junto
    subitens[subId] = { itemId, descricao: catalogo[itemId].subitens[subId].descricao, ...resp,
      migrado: false, validado: false, observacao: obs?.subitens?.get(subId)?.texto || "" };
  }
  return { itens, subitens };
}

// Botao "Trazer os itens do sistema": projeto com sistema e nenhuma linha ativa
// (sistema escolhido pela tela antiga, gravacao que parou no meio, catalogo que nao carregou).
export function oferecerTrazer({ sistemaId, itens, catalogo }) {
  return !!sistemaId && !Object.keys(itens || {}).some((id) => linhaAtiva(id, null, catalogo));
}

// "Virar sistema novo": subitem migrado (e ativo) entra; item ativo entra se
// estiver migrado ou tiver algum subitem migrado.
export function sistemaDoProjeto({ itens, subitens, catalogo }) {
  const subs = Object.entries(subitens || {})
    .filter(([subId, s]) => s.migrado && linhaAtiva(s.itemId, subId, catalogo))
    .map(([subId, s]) => [subId, s.itemId]);
  const comSub = new Set(subs.map(([, itemId]) => itemId));
  const lista = Object.entries(itens || {})
    .filter(([itemId, i]) => linhaAtiva(itemId, null, catalogo) && (i.migrado || comSub.has(itemId)))
    .map(([itemId]) => itemId);
  return { itens: lista, subitens: subs.filter(([, itemId]) => lista.includes(itemId)) };
}

// Padrao do sistema a partir dos documentos lidos (existir = marcado).
//   itens: [{ id }], subitens: [{ id, itemId }] -> { itens: Set, subitens: Map<subId, itemId> }
// Sistema Padrao: nao guarda marcas; e todo o cadastro (formato de catalogoComoMapa),
// entao item ou subitem novo ja entra sozinho. Traz com o possui vazio.
export const ehSistemaPadrao = (sistemaId) => sistemaId === SISTEMA_PADRAO;
export function padraoDoCatalogo(catalogo) {
  const itens = new Set(), subitens = new Map();
  for (const [itemId, it] of Object.entries(catalogo || {})) {
    itens.add(itemId);
    for (const subId of Object.keys(it.subitens || {})) subitens.set(subId, itemId);
  }
  return { itens, subitens };
}
export const ordenarSistemas = (lista) => [...lista].sort((a, b) =>
  (ehSistemaPadrao(b.id) - ehSistemaPadrao(a.id)) || a.nome.localeCompare(b.nome, "pt-BR"));
export const faltaSistemaPadrao = (sistemas) => !sistemas.some((s) => ehSistemaPadrao(s.id));

// Editar projeto: "Padrão do sistema" (modo "padrao") traz os marcados com SIM;
// "Tudo" (modo "tudo") traz o cadastro todo com VERIFICAR. O sistema Padrao sempre
// traz tudo com VERIFICAR.
// "Incluir item": quais subitens ja vem marcados. Sistema comum: os do padrao dele;
// sistema Padrao (todo o cadastro) ou projeto sem sistema: todos.
export function marcadosAoIncluir(sistemaId, todos, doPadrao) {
  if (!sistemaId || ehSistemaPadrao(sistemaId)) return new Set(todos);
  return new Set(todos.filter((s) => doPadrao.has(s)));
}

export function comoTrazer(sistemaId, modo) {
  if (ehSistemaPadrao(sistemaId) || modo === "tudo") return { todoCadastro: true, possui: RESP_VERIFICAR };
  return { todoCadastro: false, possui: RESP_SIM };
}

// Ao salvar o editar: "sim" traz, "perguntar" confirma antes (trocou de sistema),
// "nao" nao traz. Mesmo sistema so traz com "Tudo" (o que falta do cadastro) ou
// quando da ultima vez parte dos itens nao veio (pendente).
export function quandoTrazer({ anterior, novo, modo, pendente }) {
  if (!novo) return "nao";
  if (pendente === novo) return "sim";
  if (novo !== anterior) return anterior ? "perguntar" : "sim";
  return modo === "tudo" && !ehSistemaPadrao(novo) ? "sim" : "nao";
}

// Observacao por sistema: { itens: Map<itemId, texto>, subitens: Map<subId, { itemId, texto }> }.
export const OBS_VAZIA = () => ({ itens: new Map(), subitens: new Map() });
const temTexto = (t) => typeof t === "string" && t.trim() !== "";
export function obsDosDocs(itens, subitens) {
  const o = OBS_VAZIA();
  for (const d of itens || []) if (temTexto(d.observacao)) o.itens.set(d.id, d.observacao);
  for (const d of subitens || []) if (temTexto(d.observacao)) o.subitens.set(d.id, { itemId: d.itemId, texto: d.observacao });
  return o;
}

export function padraoDosDocs(itens, subitens) {
  return { itens: new Set((itens || []).map((d) => d.id)), subitens: new Map((subitens || []).map((d) => [d.id, d.itemId])) };
}

// Uma caixa da tela Sistemas. Marcar subitem marca o item; desmarcar o item
// desmarca os subitens dele. Devolve um padrao novo.
export function marcarNoPadrao(padrao, { itemId, subId, marcado }) {
  const itens = new Set(padrao.itens), subitens = new Map(padrao.subitens);
  if (subId) {
    if (marcado) { subitens.set(subId, itemId); itens.add(itemId); } else subitens.delete(subId);
  } else if (marcado) {
    itens.add(itemId);
  } else {
    itens.delete(itemId);
    for (const [s, i] of padrao.subitens) if (i === itemId) subitens.delete(s);
  }
  return { itens, subitens };
}

// Mensagem de erro do nome do sistema, ou "" se ele serve.
export function nomeDeSistemaValido(nome, sistemas) {
  const n = String(nome ?? "").trim();
  if (!n) return "Informe o nome do sistema.";
  if (n.length > 60) return "O nome do sistema pode ter até 60 letras.";
  const igual = (x) => String(x ?? "").trim().toLocaleUpperCase("pt-BR") === n.toLocaleUpperCase("pt-BR");
  if ((sistemas || []).some((s) => igual(s.nome))) return "Já existe um sistema com este nome.";
  return "";
}

// Andamento de uma linha: caixa marcada ou observacao (o Possui ja vem Sim e nao conta).
const andou = (r) => !!r && (!!r.migrado || !!r.validado || !!r.atualizado
  || !!(r.observacao && String(r.observacao).trim()));

// Excluir do projeto (x): o aviso diz se o item ou algum subitem dele ja tem andamento.
export function temAndamento(itemId, itens, subitens) {
  if (andou((itens || {})[itemId])) return true;
  return Object.values(subitens || {}).some((s) => s.itemId === itemId && andou(s));
}

export function subTemAndamento(sub) {
  return andou(sub);
}

function faltando(r, cobraAtualizado) {
  const falta = [];
  if (!r.migrado) falta.push("migrar");
  if (!r.validado) falta.push("validar");
  if (cobraAtualizado && !r.atualizado) falta.push("atualizar");
  return falta;
}

// Card do Kanban ligado ao projeto (mesmos campos que o quadro grava).
export function montarCard({ projetoId, razaoSocial, responsavel, dataInicio, dataPrevista, departamento, criadoPor, AGORA }) {
  return {
    titulo: tituloCard(razaoSocial),
    descricao: "",
    departamento: DEPARTAMENTO,
    coluna: colunasDe(departamento)[0].id,
    responsavel: responsavel.nome,
    responsavelEmail: responsavel.email,
    prioridade: "media",
    subtarefas: subtarefasIniciais(lerPadroes(departamento)),
    inicioPrevisto: dataInicio || "",
    fimPrevisto: dataPrevista || "",
    finalizadoEm: null,
    levantamentoId: projetoId,
    criadoPor,
    criadoEm: AGORA,
    atualizadoEm: AGORA
  };
}

// Divide gravacoes em lotes pequenos (limite de acessos das regras por lote).
export function emLotes(lista, tamanho = 6) {
  const lotes = [];
  for (let i = 0; i < (lista || []).length; i += tamanho) lotes.push(lista.slice(i, i + tamanho));
  return lotes;
}

// Nome a partir do e-mail, igual ao quadro ("marcos.centrone@..." -> "Marcos Centrone").
export { nomeDoEmail } from "../../js/util.js";

// Situacao mostrada na lista de projetos: a coluna onde o card esta no quadro,
// ou a situacao do projeto quando ele nao esta no quadro.
export function situacaoNaLista(projeto, card, departamento) {
  if (projeto.situacao === 0) return "Cadastrado";
  if (projeto.situacao === 2) return "Finalizado";
  if (projeto.situacao === 3) return "Cancelado";
  if (!card) return "—";
  const col = colunasDe(departamento).find((c) => c.id === card.coluna);
  return col ? col.nome : "—";
}

// "11222333000181" -> "11.222.333/0001-81" (outros valores voltam como vieram).
export function formatarCnpj(cnpj) {
  const d = String(cnpj || "");
  return /^\d{14}$/.test(d) ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : d;
}

// "AAAA-MM-DD" -> "DD/MM/AAAA"; vazio vira "—".
export function dataBr(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "—";
  const [a, m, d] = iso.split("-");
  return `${d}/${m}/${a}`;
}

// Lista de liberados: projeto finalizado ou cancelado sai dela. Ele so aparece
// quando a situacao dele e escolhida no filtro.
const ENCERRADOS = ["Finalizado", "Cancelado"];
export function mostrarNosLiberados(textoSituacao, filtroSituacao) {
  if (filtroSituacao) return textoSituacao === filtroSituacao;
  return !ENCERRADOS.includes(textoSituacao);
}

// Opcoes fixas do filtro de situacao das listas: as colunas do departamento e
// os encerrados (que so sao lidos quando escolhidos).
export function opcoesSituacao(departamento) {
  return [...colunasDe(departamento).map((c) => c.nome), ...ENCERRADOS];
}

// Onde procurar o card ligado, pela situacao do projeto (2 finalizado, 3 cancelado).
export function ondeProcurarCard(situacao) {
  if (situacao === 2) return ["finalizado", "quadro", "cancelado"];
  if (situacao === 3) return ["cancelado", "quadro", "finalizado"];
  return ["quadro", "finalizado", "cancelado"];
}

// Conferencia dos resumos por CNPJ: so se ainda nao rodou hoje ("AAAA-MM-DD").
export function conferirHoje(ultima, hoje) {
  return ultima !== hoje;
}

// Itens e subitens chegam por duas escutas. Devolve uma funcao que guarda cada
// chegada e so entrega { itens, subitens } depois que as duas chegaram (null antes).
export function juntarItens() {
  const atual = {};
  return (chave, mapa) => {
    atual[chave] = mapa;
    return "itens" in atual && "subitens" in atual ? { itens: atual.itens, subitens: atual.subitens } : null;
  };
}

// Migrado, validado e atualizado so podem ser marcados com Possui SIM. No subitem,
// o item tambem precisa estar SIM (possuiDoItem). NAO, VERIFICAR ou sem resposta travam.
export function marcasLiberadas(possui, possuiDoItem = RESP_SIM) {
  return possui === RESP_SIM && possuiDoItem === RESP_SIM;
}
