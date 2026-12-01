'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../lib/engine.js');

const vouchers = () => [
  { period: '2026-01', entries: [{ accountCode: '10020101', debit: '0.00', credit: '100.00' }] },
  { period: '2026-10', entries: [{ accountCode: '10020101', debit: '0.00', credit: '200.00' }] },
];

test('P0-03 本年累计按期间过滤', () => {
  assert.equal(E.buildCashFlow(vouchers(), '2026-01', {}, {}).year.net, '-100.00');
  assert.equal(E.buildCashFlow(vouchers(), '2026-10', {}, {}).year.net, '-300.00');
});

test('P0-03 yearOverrides 优先', () => {
  const r = E.buildCashFlow(vouchers(), '2026-10', {}, {}, { net: 88800, opIn: 0, opOut: 0 });
  assert.equal(r.year.net, '888.00');
});
