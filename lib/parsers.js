'use strict';

const fs = require('fs');
const path = require('path');
const XLSX = require('./xlsx-reader.js');

function makeBatch(file, opts = {}) {
  const p = path.parse(String(file));
  const st = fs.statSync(path.resolve(String(file)));
  return {
    id: Number(opts.batchId || 1), fileName: p.base, fileExt: p.ext.slice(1).toLowerCase(),
    fileBytes: st.size, accountName: opts.accountName || null,
    period: String(opts.period || ''), totalCount: 0, insertedCount: 0,
    duplicateCount: 0, skippedCount: 0, uploadedAt: new Date().toISOString(),
  };
}

function money(v) {
  const n = Number(String(v == null ? '' : v).replace(/[,￥¥\s]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

function findHeader(rows, keywords) {
  for (const r of rows) {
    const vals = Object.values(r.cells || {}).map(v => String(v));
    if (keywords.some(k => vals.some(v => v.includes(k)))) return r;
  }
  return null;
}

function colOf(header, keywords) {
  for (const [col, v] of Object.entries(header.cells || {})) {
    if (keywords.some(k => String(v).includes(k))) return col;
  }
  return null;
}

const cell = (row, col) => (col && row.cells[col] != null ? String(row.cells[col]).trim() : '');

function fromXlsx(file, kind, opts = {}) {
  const wb = XLSX.readXlsx(file, { sheet: opts.sheet });
  const isInvoice = String(kind) === 'invoices';
  const header = findHeader(wb.rows, isInvoice ? ['发票号码', '开票日期'] : ['交易日期', '收入金额', '支出金额']);
  if (!header) throw new Error('未识别到表头行');
  const h = {
    date: colOf(header, isInvoice ? ['开票日期', '日期'] : ['交易日期', '日期']),
    number: colOf(header, ['数电发票号码', '发票号码', '号码']),
    seller: colOf(header, ['销方名称', '销售方', '销方']),
    item: colOf(header, ['货物或应税劳务', '项目名称', '摘要']),
    amount: colOf(header, ['金额']),
    tax: colOf(header, ['税额']),
    total: colOf(header, ['价税合计', '合计']),
    status: colOf(header, ['发票状态', '状态']),
    income: colOf(header, ['收入金额', '贷方']),
    expense: colOf(header, ['支出金额', '借方']),
    counterparty: colOf(header, ['对方账户名称', '对方户名', '对方名称']),
    memo: colOf(header, ['摘要', '用途']),
  };
  const batch = makeBatch(file, opts);
  const rows = [], needsReview = [];
  for (const r of wb.rows) {
    if (r.batchRow <= header.batchRow) continue;
    const dateRaw = cell(r, h.date);
    if (!dateRaw) continue;
    const date = XLSX.excelDate(dateRaw);
    if (isInvoice) {
      const status = cell(r, h.status);
      const row = {
        number: cell(r, h.number), date, period: date.slice(0, 7),
        counterparty: cell(r, h.seller),
        amountCents: money(cell(r, h.amount)),
        taxCents: money(cell(r, h.tax)),
        totalCents: money(cell(r, h.total)) || money(cell(r, h.amount)) + money(cell(r, h.tax)),
        items: cell(r, h.item) ? [{ name: cell(r, h.item) }] : [],
        posted: !/作废|红冲/.test(status), isVoid: /作废|红冲/.test(status),
        batchId: batch.id, batchRow: r.batchRow,
      };
      if (!row.number || !row.totalCents) needsReview.push({ batchRow: r.batchRow, reason: '发票号码或金额缺失' });
      rows.push(row);
    } else {
      const income = money(cell(r, h.income)), expense = money(cell(r, h.expense));
      const row = {
        id: `${path.basename(String(file))}:${r.batchRow}`,
        txnDate: date, period: date.slice(0, 7),
        direction: income > 0 ? 'in' : 'out',
        amountCents: income > 0 ? income : expense,
        memo: cell(r, h.memo), counterparty: cell(r, h.counterparty),
        batchId: batch.id, batchRow: r.batchRow,
      };
      if (!row.amountCents) needsReview.push({ batchRow: r.batchRow, reason: '流水金额缺失' });
      rows.push(row);
    }
  }
  batch.totalCount = rows.length;
  batch.insertedCount = rows.length - needsReview.length;
  batch.skippedCount = needsReview.length;
  if (!batch.period && rows.length) batch.period = rows[0].period;
  return { batch, rows, needsReview, sheetName: wb.sheetName };
}

module.exports = { makeBatch, fromXlsx, money };
