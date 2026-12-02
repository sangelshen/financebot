'use strict';

const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { makeBatch, money } = require('./parsers.js');

const VENDOR = path.join(__dirname, '..', 'vendor');

async function loadPdf() {
  const pdfjs = await import(pathToFileURL(path.join(VENDOR, 'pdf.mjs')).href);
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(path.join(VENDOR, 'pdf.worker.mjs')).href;
  return pdfjs;
}

function flatten(text) {
  return String(text || '')
    .replace(/[｜|]/g, ' ')
    .replace(/[\u3000\s]+/g, ' ')
    .trim();
}

function parsePage(text, opts = {}) {
  const s = flatten(text);
  const needsReview = [];
  const num20 = (s.match(/发票号码[：:]\s*(\d{20})/) || [])[1];
  const chain = (s.match(/发票号码[：:]\s*(\d{12})[\s-]*(\d{8})/) || []);
  const number = num20 || (chain[1] && chain[1] + chain[2]) || '';
  const dm = s.match(/开票日期[：:]\s*(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/)
    || s.match(/开票日期[：:]\s*(\d{4})-(\d{1,2})-(\d{2})/);
  const date = dm ? `${dm[1]}-${String(dm[2]).padStart(2, '0')}-${String(dm[3]).padStart(2, '0')}` : '';
  const totalM = s.match(/价税合计[\s\S]*?[（(]\s*小写\s*[)）]\s*[¥￥]?\s*([\d,]+\.\d{2})/)
    || s.match(/价税合计[\s\S]*?[¥￥]\s*([\d,]+\.\d{2})/);
  const total = totalM ? money(totalM[1]) : 0;
  const sumM = s.match(/合\s*计[\s\S]*?[¥￥]\s*([\d,]+\.\d{2})[\s\S]*?[¥￥]\s*([\d,]+\.\d{2})/);
  const amount = sumM ? money(sumM[1]) : 0;
  const tax = sumM ? money(sumM[2]) : 0;
  const names = [...s.matchAll(/名称[：:]\s*(.*?)\s*统一社会信用代码/g)].map(m => m[1].trim());
  const taxNos = [...s.matchAll(/统一社会信用代码\/纳税人识别号[：:]\s*([0-9A-Z]+)/g)].map(m => m[1].trim());
  const myTaxNo = String(opts.taxNo || '').trim().toUpperCase();
  const buyerIdx = myTaxNo ? taxNos.findIndex(t => t.toUpperCase() === myTaxNo) : 0;
  const buyer = buyerIdx >= 0 ? names[buyerIdx] || '' : '';
  const sellerIdx = buyerIdx === 0 ? 1 : 0;
  const seller = names[sellerIdx] || '';
  const isInput = buyerIdx >= 0;

  if (!number) needsReview.push({ reason: '未识别发票号码' });
  if (!date) needsReview.push({ reason: '未识别开票日期' });
  if (!total) needsReview.push({ reason: '未识别价税合计' });
  if (!seller) needsReview.push({ reason: '未识别销方名称' });
  if (myTaxNo && buyerIdx < 0) needsReview.push({ reason: '购方税号与本公司税号不一致，无法判定进项/销项' });

  const found = [number, date, total, seller].filter(Boolean).length;
  const confidence = needsReview.length ? Math.max(0, found * 20 - needsReview.length * 10) : 95;
  return {
    number, date, period: date.slice(0, 7),
    type: isInput ? 'vat_in' : 'vat_out',
    counterparty: seller,
    amountCents: amount, taxCents: tax, totalCents: total,
    items: [], posted: true, isVoid: /作废|红冲/.test(s),
    confidence, categorySource: 'auto', sourceEmployee: null,
    needsReview,
  };
}

async function fromPdf(file, opts = {}) {
  const origWarn = console.warn;
  console.warn = (...args) => {
    const msg = args.join(' ');
    if (/Cannot polyfill|fetchStandardFontData/.test(msg)) return;
    origWarn(...args);
  };
  try { return await fromPdfInner(file, opts); } finally { console.warn = origWarn; }
}

async function fromPdfInner(file, opts = {}) {
  const pdfjs = await loadPdf();
  const data = new Uint8Array(fs.readFileSync(path.resolve(String(file))));
  const vendorUrl = pathToFileURL(VENDOR + path.sep).href;
  const doc = await pdfjs.getDocument({
    data, useWorkerFetch: false, isEvalSupported: false,
    cMapUrl: vendorUrl, cMapPacked: true, standardFontDataUrl: vendorUrl,
  }).promise;
  const batch = makeBatch(file, opts);
  const rows = [], needsReview = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const tc = await page.getTextContent();
    const text = tc.items.map(i => i.str || '').join(' ');
    const row = parsePage(text, opts);
    row.batchId = batch.id; row.batchRow = n;
    for (const r of row.needsReview) needsReview.push(Object.assign({ batchRow: n }, r));
    rows.push(row);
  }
  batch.totalCount = rows.length;
  batch.insertedCount = rows.filter(r => !r.needsReview.length).length;
  batch.skippedCount = rows.length - batch.insertedCount;
  if (!batch.period && rows.length) batch.period = rows[0].period;
  return { batch, rows, needsReview };
}

module.exports = { fromPdf, parsePage, flatten };
