'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const FB = require('../lib/index.js');

const manual = () => ({
  no: '202601-手工-001', date: '2026-01-06', period: '2026-01', summary: '手工',
  entries: [{ accountCode: '560202', debit: '88.00', credit: '0.00' }, { accountCode: '10020101', debit: '0.00', credit: '88.00' }],
  source: { kind: 'manual', origin: 'manual' },
});

test('P0-02 手工凭证唯一命中跳过；同日多票不误伤；force-post 可覆盖', () => {
  const l = FB.createLedger('IDEM', 'X');
  l.invoices = [{ number: 'DUP', date: '2026-01-05', period: '2026-01', totalCents: 8800, amountCents: 8800, taxCents: 0, posted: true, counterparty: '办公' }];
  l.vouchers = [manual()];
  let r = FB.autoPost(l);
  assert.equal(r.stat.manualSkipped, 1);
  assert.equal(r.vouchers.length, 1);
  r = FB.autoPost(l, { forcePost: true });
  assert.equal(r.stat.manualSkipped, 0);
  l.vouchers.push(JSON.parse(JSON.stringify(manual())));
  r = FB.autoPost(l);
  assert.equal(r.stat.manualReview, 1);
});

test('P0-02 replace 模式不保留人工凭证；merge 保留', () => {
  const l = FB.createLedger('MODE', 'X'); l.vouchers = [manual()];
  assert.equal(FB.autoPost(l, { mode: 'merge' }).vouchers.length, 1);
  assert.equal(FB.autoPost(l, { mode: 'replace' }).vouchers.length, 0);
});
