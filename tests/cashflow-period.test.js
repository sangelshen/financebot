'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../lib/engine.js');
const TPL = require('../lib/report-template.js');
const FB = require('../lib/index.js');

const vouchers = () => [
  { period: '2026-01', entries: [{ accountCode: '10020101', debit: '0.00', credit: '100.00' }] },
  { period: '2026-10', entries: [{ accountCode: '10020101', debit: '0.00', credit: '200.00' }] },
];

test('P0-03 本年累计按期间过滤', () => {
  assert.equal(E.buildCashFlow(vouchers(), '2026-01', {}, {}).year.net, '-100.00');
  assert.equal(E.buildCashFlow(vouchers(), '2026-10', {}, {}).year.net, '-300.00');
});

test('法定行次模板：资产负债表 58 / 利润表 32 / 现金流量表 25', () => {
  const r = FB.computeReports(FB.createLedger('TPL', 'X'), '2026-01', 'month');
  assert.equal(r.balanceSheet.rows.length, TPL.BALANCE_SHEET_58.length);
  assert.equal(r.incomeStatement.rows.length, TPL.INCOME_STATEMENT_32.length);
  assert.equal(r.cashFlow.rows.length, TPL.CASH_FLOW_25.length);
});

test('P0-03 yearOverrides 优先', () => {
  const r = E.buildCashFlow(vouchers(), '2026-10', {}, {}, { net: 88800, opIn: 0, opOut: 0 });
  assert.equal(r.year.net, '888.00');
});
