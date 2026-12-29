// Gerador de .xlsx sem biblioteca (levantamento/js/xlsx.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { crc32, montarXlsx, nomeDeAba } from "../../levantamento/js/xlsx.js";

// Le um zip "stored" (sem compressao): { nome: texto }.
function lerZip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const dec = new TextDecoder();
  const arquivos = {};
  let i = 0;
  while (v.getUint32(i, true) === 0x04034b50) {
    const metodo = v.getUint16(i + 8, true);
    const crc = v.getUint32(i + 14, true);
    const tam = v.getUint32(i + 18, true);
    const nLen = v.getUint16(i + 26, true);
    const xLen = v.getUint16(i + 28, true);
    const nome = dec.decode(bytes.subarray(i + 30, i + 30 + nLen));
    const dados = bytes.subarray(i + 30 + nLen + xLen, i + 30 + nLen + xLen + tam);
    assert.equal(metodo, 0, "sem compressao");
    assert.equal(crc32(dados), crc, `crc de ${nome}`);
    arquivos[nome] = dec.decode(dados);
    i += 30 + nLen + xLen + tam;
  }
  assert.equal(v.getUint32(i, true), 0x02014b50, "diretorio central depois dos arquivos");
  return arquivos;
}

test("crc32 conhecido", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});

test("xlsx: as partes do pacote e uma planilha por aba", () => {
  const z = lerZip(montarXlsx([
    { nome: "Dados", linhas: [["Campo", "Valor"], ["CNPJ", "05.279.067/0001-20"]] },
    { nome: "Checklist", linhas: [["Etapa"]] }
  ]));
  assert.deepEqual(Object.keys(z).sort(), [
    "[Content_Types].xml", "_rels/.rels", "docProps/app.xml", "xl/_rels/workbook.xml.rels",
    "xl/styles.xml", "xl/workbook.xml", "xl/worksheets/sheet1.xml", "xl/worksheets/sheet2.xml"
  ]);
  assert.match(z["xl/workbook.xml"], /<sheet name="Dados" sheetId="1" r:id="rId1"\/>/);
  assert.match(z["xl/workbook.xml"], /<sheet name="Checklist" sheetId="2" r:id="rId2"\/>/);
  assert.match(z["[Content_Types].xml"], /\/xl\/worksheets\/sheet2\.xml/);
  // texto fica texto (o CNPJ nao vira numero) e a primeira linha e negrito (s="1")
  assert.match(z["xl/worksheets/sheet1.xml"], /<c r="A1" t="inlineStr" s="1"><is><t>Campo<\/t><\/is><\/c>/);
  assert.match(z["xl/worksheets/sheet1.xml"], /<c r="B2" t="inlineStr"><is><t>05\.279\.067\/0001-20<\/t><\/is><\/c>/);
});

test("xlsx: escapa XML, tira caracteres de controle e guarda espacos", () => {
  const z = lerZip(montarXlsx([{ nome: "A", linhas: [["t"], ["<a & \"b\">\u0001 fim ", null, 12]] }]));
  const s = z["xl/worksheets/sheet1.xml"];
  assert.match(s, /<t xml:space="preserve">&lt;a &amp; &quot;b&quot;&gt; fim <\/t>/);
  assert.doesNotMatch(s, /\u0001/);
  assert.match(s, /<c r="C2" t="inlineStr"><is><t>12<\/t><\/is><\/c>/);
  assert.doesNotMatch(s, /r="B2"/, "celula vazia nao entra");
});

test("xlsx: colunas depois da Z e acentos", () => {
  const linha = Array.from({ length: 28 }, (_, i) => `c${i}`);
  const z = lerZip(montarXlsx([{ nome: "Itens", linhas: [linha, ["Situação"]] }]));
  assert.match(z["xl/worksheets/sheet1.xml"], /r="AB1"/);
  assert.match(z["xl/worksheets/sheet1.xml"], /Situação/);
});

test("nome de aba: sem caracteres proibidos, ate 31 e sem repetir", () => {
  assert.equal(nomeDeAba("Itens: do [sistema]/x?", []), "Itens do sistemax");
  assert.equal(nomeDeAba("a".repeat(40), []).length, 31);
  assert.equal(nomeDeAba("Dados", ["Dados"]), "Dados (2)");
  assert.equal(nomeDeAba("  ", []), "Planilha");
});

test("xlsx: celula com estilo, celula vazia com borda, mesclagem e aba sem cabecalho automatico", () => {
  const z = lerZip(montarXlsx([{
    nome: "Checklist", semCabecalho: true, mesclar: ["A1:D1"],
    linhas: [
      [{ v: "Antes da Virada", s: "titulo" }, { v: "", s: "titulo" }],
      [{ v: "Atividade", s: "cabecalho" }],
      [{ v: "AJUSTAR", s: "borda" }, { v: "", s: "borda" }]
    ]
  }]));
  const s = z["xl/worksheets/sheet1.xml"];
  assert.match(s, /<c r="A1" t="inlineStr" s="4"><is><t>Antes da Virada<\/t><\/is><\/c><c r="B1" s="4"\/>/);
  assert.match(s, /<c r="A2" t="inlineStr" s="3">/);
  assert.match(s, /<c r="A3" t="inlineStr" s="2">.*<c r="B3" s="2"\/>/);
  assert.match(s, /<\/sheetData><mergeCells count="1"><mergeCell ref="A1:D1"\/><\/mergeCells>/);
  assert.doesNotMatch(s, /<pane /, "sem cabecalho: nada congelado");
  assert.match(z["xl/styles.xml"], /<cellXfs count="5">/);
  assert.match(z["xl/styles.xml"], /<fills count="3">/);
});
