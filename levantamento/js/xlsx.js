// Gera um arquivo .xlsx (Excel) no navegador, sem biblioteca de fora: um zip sem
// compressao com o XML minimo que o Excel e o Google Planilhas abrem.
// Tudo vai como texto (o CNPJ e as datas nao viram numero). A primeira linha de
// cada aba fica em negrito e congelada. Modulo puro: usado pela tela e pelos testes.

const TABELA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABELA_CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Zip "stored": cada arquivo como esta, nomes em UTF-8.
function zip(arquivos) {
  const enc = new TextEncoder();
  const partes = [];
  const central = [];
  let pos = 0;
  for (const { nome, texto } of arquivos) {
    const n = enc.encode(nome);
    const d = enc.encode(texto);
    const crc = crc32(d);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // nome em UTF-8
    local.setUint16(8, 0, true);
    local.setUint16(10, 0, true);
    local.setUint16(12, 0x21, true); // 01/01/1980
    local.setUint32(14, crc, true);
    local.setUint32(18, d.length, true);
    local.setUint32(22, d.length, true);
    local.setUint16(26, n.length, true);
    local.setUint16(28, 0, true);
    partes.push(new Uint8Array(local.buffer), n, d);
    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, 0, true);
    cen.setUint16(12, 0, true);
    cen.setUint16(14, 0x21, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, d.length, true);
    cen.setUint32(24, d.length, true);
    cen.setUint16(28, n.length, true);
    cen.setUint32(42, pos, true);
    central.push(new Uint8Array(cen.buffer), n);
    pos += 30 + n.length + d.length;
  }
  const tamCentral = central.reduce((s, p) => s + p.length, 0);
  const fim = new DataView(new ArrayBuffer(22));
  fim.setUint32(0, 0x06054b50, true);
  fim.setUint16(8, arquivos.length, true);
  fim.setUint16(10, arquivos.length, true);
  fim.setUint32(12, tamCentral, true);
  fim.setUint32(16, pos, true);
  const todas = [...partes, ...central, new Uint8Array(fim.buffer)];
  const saida = new Uint8Array(todas.reduce((s, p) => s + p.length, 0));
  let i = 0;
  for (const p of todas) { saida.set(p, i); i += p.length; }
  return saida;
}

// Caracteres que o XML nao aceita (controle, menos tab e quebra de linha).
// eslint-disable-next-line no-control-regex
const CONTROLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
const xml = (s) => String(s).replace(CONTROLE, "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function letraDaColuna(i) {
  let s = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function celula(valor, ref, negrito) {
  const t = xml(valor);
  const espaco = /^\s|\s$|\n|\s\s/.test(t) ? ' xml:space="preserve"' : "";
  return `<c r="${ref}" t="inlineStr"${negrito ? ' s="1"' : ""}><is><t${espaco}>${t}</t></is></c>`;
}

function planilha(linhas) {
  const larguras = [];
  const rows = linhas.map((linha, r) => {
    const cels = linha.map((v, c) => {
      if (v == null || v === "") return "";
      const texto = String(v);
      const maior = Math.max(...texto.split("\n").map((p) => p.length));
      larguras[c] = Math.max(larguras[c] || 8, Math.min(60, maior + 2));
      return celula(texto, `${letraDaColuna(c)}${r + 1}`, r === 0);
    }).join("");
    return `<row r="${r + 1}">${cels}</row>`;
  }).join("");
  const cols = larguras.length
    ? `<cols>${Array.from(larguras, (w, c) => `<col min="${c + 1}" max="${c + 1}" width="${w || 8}" customWidth="1"/>`).join("")}</cols>`
    : "";
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
    + '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
    + `${cols}<sheetData>${rows}</sheetData></worksheet>`;
}

/** Nome valido de aba: sem []:*?/\, ate 31 caracteres e sem repetir os ja usados. */
export function nomeDeAba(nome, usados) {
  let base = String(nome || "").replace(/[[\]:*?/\\]/g, "").replace(/^'+|'+$/g, "").trim() || "Planilha";
  base = base.slice(0, 31);
  let n = base;
  for (let k = 2; usados.includes(n); k++) {
    const sufixo = ` (${k})`;
    n = base.slice(0, 31 - sufixo.length) + sufixo;
  }
  return n;
}

/** abas: [{ nome, linhas: [[texto, ...], ...] }] (a primeira linha e o cabecalho). Devolve os bytes. */
export function montarXlsx(abas) {
  const nomes = [];
  for (const a of abas) nomes.push(nomeDeAba(a.nome, nomes));
  const ns = 'xmlns="http://schemas.openxmlformats.org/package/2006/relationships"';
  const cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const arquivos = [
    { nome: "[Content_Types].xml", texto: cab
      + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
      + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
      + '<Default Extension="xml" ContentType="application/xml"/>'
      + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
      + '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
      + '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>'
      + nomes.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")
      + "</Types>" },
    { nome: "_rels/.rels", texto: `${cab}<Relationships ${ns}>`
      + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
      + '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>'
      + "</Relationships>" },
    { nome: "docProps/app.xml", texto: `${cab}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Levantamento de Migração</Application></Properties>` },
    { nome: "xl/workbook.xml", texto: `${cab}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>`
      + nomes.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")
      + "</sheets></workbook>" },
    { nome: "xl/_rels/workbook.xml.rels", texto: `${cab}<Relationships ${ns}>`
      + nomes.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")
      + `<Relationship Id="rId${nomes.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`
      + "</Relationships>" },
    { nome: "xl/styles.xml", texto: `${cab}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">`
      + '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
      + '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
      + '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
      + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
      + '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>'
      + '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>'
      + "</styleSheet>" },
    ...abas.map((a, i) => ({ nome: `xl/worksheets/sheet${i + 1}.xml`, texto: planilha(a.linhas || []) }))
  ];
  return zip(arquivos);
}
