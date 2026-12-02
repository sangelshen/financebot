'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../lib/parsers.js');

test('XLSX 发票清单：语义表头、批次与原始行号', () => {
  const r = P.fromXlsx('docs/fixtures/sample-invoices.xlsx', 'invoices', { batchId: 2 });
  assert.equal(r.sheetName, '发票清单');
  assert.equal(r.batch.id, 2);
  assert.equal(r.rows.length, 24);
  assert.equal(r.rows[0].number, '25120100000012345001');
  assert.equal(r.rows[0].batchRow, 4);
  assert.equal(r.rows[0].totalCents, 100000);
  assert.equal(r.needsReview.length, 0);
});

test('XLSX 银行流水：收支方向与金额分列', () => {
  const r = P.fromXlsx('docs/fixtures/sample-bankflows.xlsx', 'bankflows', { batchId: 3 });
  assert.equal(r.sheetName, '交易明细');
  assert.equal(r.rows[0].direction, 'in');
  assert.equal(r.rows[0].amountCents, 10000000);
  assert.equal(r.rows[1].direction, 'out');
  assert.equal(r.rows[1].amountCents, 100000);
  assert.equal(r.rows[1].batchRow, 6);
});
