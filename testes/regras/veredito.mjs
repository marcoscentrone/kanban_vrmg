// Le a mensagem de PERMISSION_DENIED do emulador e diz por que a regra negou.
// O emulador lista as avaliacoes separadas por ", "; a ULTIMA e o veredito.
// Uma negativa so prova a logica se o veredito for "false"/erro da regra, e
// nao o limite de 1000 expressoes (isso negaria qualquer coisa).
export function negouPeloLimite(mensagem) {
  const partes = String(mensagem ?? "").split(", ");
  return /maximum of 1000 expressions/.test(partes[partes.length - 1]);
}
