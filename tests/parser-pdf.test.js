'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const PDF = require('../lib/pdf-parser.js');

test('PDF 数电票：号码/日期/金额/销方与进项判定', async () => {
  const r = await PDF.fromPdf('docs/fixtures/sample-invoice.pdf', { taxNo: '91440300MADEMO1234', batchId: 4 });
  assert.equal(r.batch.totalCount, 1);
  const row = r.rows[0];
  assert.equal(row.number, '25120100000012345020');
  assert.equal(row.date, '2026-08-19');
  assert.equal(row.totalCents, 100000);
  assert.equal(row.amountCents, 97087);
  assert.equal(row.taxCents, 2913);
  assert.equal(row.counterparty, '深圳市云图软件有限公司');
  assert.equal(row.type, 'vat_in');
  assert.equal(row.confidence, 95);
  assert.equal(r.needsReview.length, 0);
});

test('PDF 税号不匹配进入待核对，不静默判定', async () => {
  const r = await PDF.fromPdf('docs/fixtures/sample-invoice.pdf', { taxNo: '91440300WRONG0000', batchId: 5 });
  assert.ok(r.needsReview.some(n => /税号不一致/.test(n.reason)));
});
