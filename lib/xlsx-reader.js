'use strict';

const fs = require('fs');
const zlib = require('zlib');
const path = require('path');

const SIG_EOCD = 0x06054b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

function decodeXml(s) {
  return String(s == null ? '' : s)
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&');
}

function unzip(file) {
  const buf = fs.readFileSync(path.resolve(String(file)));
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === SIG_EOCD) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('不是有效的 xlsx（缺少 EOCD）');
  const count = buf.readUInt16LE(eocd + 10);
  let pos = buf.readUInt32LE(eocd + 16);
  const entries = {};
  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(pos) !== SIG_CENTRAL) throw new Error('xlsx 中央目录损坏');
    const method = buf.readUInt16LE(pos + 10);
    const compSize = buf.readUInt32LE(pos + 20);
    const nameLen = buf.readUInt16LE(pos + 28);
    const extraLen = buf.readUInt16LE(pos + 30);
    const commentLen = buf.readUInt16LE(pos + 32);
    const local = buf.readUInt32LE(pos + 42);
    const name = buf.toString('utf8', pos + 46, pos + 46 + nameLen);
    entries[name] = { method, compSize, local };
    pos += 46 + nameLen + extraLen + commentLen;
  }
  const out = {};
  for (const [name, e] of Object.entries(entries)) {
    if (buf.readUInt32LE(e.local) !== SIG_LOCAL) continue;
    const nameLen = buf.readUInt16LE(e.local + 26);
    const extraLen = buf.readUInt16LE(e.local + 28);
    const start = e.local + 30 + nameLen + extraLen;
    const raw = buf.subarray(start, start + e.compSize);
    out[name] = e.method === 0 ? raw : zlib.inflateRawSync(raw);
  }
  return out;
}

function sharedStrings(xmlBuf) {
  if (!xmlBuf) return [];
  const xml = xmlBuf.toString('utf8');
  return (xml.match(/<si>[\s\S]*?<\/si>/g) || []).map(si =>
    decodeXml((si.match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g) || [])
      .map(t => t.replace(/<t(?:\s[^>]*)?>/, '').replace(/<\/t>/, '')).join('')));
}

function sheetList(files) {
  const wb = (files['xl/workbook.xml'] || Buffer.alloc(0)).toString('utf8');
  const rels = (files['xl/_rels/workbook.xml.rels'] || Buffer.alloc(0)).toString('utf8');
  const relMap = {};
  for (const m of rels.matchAll(/<Relationship[^>]*Id="([^"]+)"[^>]*Target="([^"]+)"/g)) relMap[m[1]] = m[2];
  const sheets = [];
  for (const m of wb.matchAll(/<sheet[^>]*name="([^"]+)"[^>]*r:id="([^"]+)"/g)) {
    let target = relMap[m[2]] || '';
    if (target.startsWith('/')) target = target.slice(1);
    else target = 'xl/' + target;
    sheets.push({ name: decodeXml(m[1]), path: target });
  }
  if (!sheets.length) sheets.push({ name: 'Sheet1', path: 'xl/worksheets/sheet1.xml' });
  return sheets;
}

function excelDate(v) {
  if (!/^\d+(\.\d+)?$/.test(String(v))) return String(v);
  const n = Number(v);
  if (n < 20000 || n > 80000) return String(v);
  const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 86400000);
  return d.toISOString().slice(0, 10);
}

function readSheet(files, sheetPath) {
  const xml = (files[sheetPath] || Buffer.alloc(0)).toString('utf8');
  const strings = sharedStrings(files['xl/sharedStrings.xml']);
  const rows = [];
  for (const rm of xml.matchAll(/<row\b[^>]*\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
    const batchRow = Number(rm[1]);
    const cells = {};
    for (const cm of rm[2].matchAll(/<c\b([^>]*)r="([A-Z]+)\d+"([^>]*)>([\s\S]*?)<\/c>/g)) {
      const attrs = cm[1] + cm[3];
      const col = cm[2];
      const type = (attrs.match(/\bt="([^"]+)"/) || [])[1];
      const body = cm[4];
      let value = '';
      if (type === 'inlineStr') value = decodeXml((body.match(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/) || [])[1] || '');
      else {
        const raw = decodeXml((body.match(/<v>([\s\S]*?)<\/v>/) || [])[1] || '');
        value = type === 's' ? (strings[Number(raw)] || '') : raw;
      }
      cells[col] = value;
    }
    rows.push({ batchRow, cells });
  }
  return rows;
}

function readXlsx(file, opts = {}) {
  const files = unzip(file);
  const sheets = sheetList(files);
  const sheet = opts.sheet ? sheets.find(s => s.name === String(opts.sheet)) : sheets[0];
  if (!sheet) throw new Error(`未找到工作表：${opts.sheet}`);
  return { sheetName: sheet.name, sheets: sheets.map(s => s.name), rows: readSheet(files, sheet.path), excelDate };
}

module.exports = { readXlsx, excelDate, decodeXml };
