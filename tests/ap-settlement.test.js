'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const FB = require('../lib/index.js');
const E = require('../lib/engine.js');

const samples = () => ({
  invoices: JSON.parse(fs.readFileSync(path.join(__dirname, '../docs/sample-invoices.json'), 'utf8')),
  flows: JSON.parse(fs.readFileSync(path.join(__dirname, '../docs/sample-bankflows.json'), 'utf8')),
});

test('P0-01 发票挂应付、次月平账、凭证平衡', () => {
  const s = samples(); const l = FB.createLedger('AP', 'X');
  l.invoices = s.invoices; l.bankFlows = s.flows;
  const r = FB.autoPost(l);
  const march = r.vouchers.find(v => v.period === '2026-03' && v.source.kind === 'invoice');
  assert.ok(march.entries.some(e => e.accountCode === '2202' && E.CENTS(e.credit) === 10159));
  assert.ok(!march.entries.some(e => e.accountCode.startsWith('1002')));
  assert.ok(march.source.apLink && march.source.apLink.amountCents === 10159);
  assert.equal(r.stat.apSettled, 2);
  assert.equal(r.stat.apBalanceEnd, 0);
});

test('P0-01 部分平账 100+50=150', () => {
  const l = FB.createLedger('PART', 'X');
  l.invoices = [{ number: 'P1', date: '2026-01-10', period: '2026-01', totalCents: 10000, amountCents: 10000, taxCents: 0, posted: true }];
  l.bankFlows = [{ id: 'pf', txnDate: '2026-02-01', period: '2026-02', direction: 'out', amountCents: 15000, memo: '付款' }];
  const r = FB.autoPost(l);
  assert.equal(E.CENTS(r.vouchers.find(v => v.source.apSettlement).entries[0].debit), 10000);
  assert.equal(E.CENTS(r.vouchers.find(v => v.source.kind === 'bankflow' && !v.source.apSettlement).entries[0].debit), 5000);
  assert.equal(r.stat.apPartial, 1);
});

test('P0-01 一般纳税人拆分进项税 + --no-ap 旧口径', () => {
  const l = FB.createLedger('GEN', 'X', { taxpayerType: '一般纳税人' });
  l.invoices = [{ number: 'G1', date: '2026-01-10', period: '2026-01', totalCents: 11300, amountCents: 10000, taxCents: 1300, posted: true }];
  const r = FB.autoPost(l);
  const v = r.vouchers[0];
  assert.ok(v.entries.some(e => e.accountCode === '22210101' && E.CENTS(e.debit) === 1300));
  const legacy = FB.autoPost(l, { noAp: true, mode: 'replace' });
  assert.ok(legacy.vouchers[0].entries.some(e => e.accountCode.startsWith('1002')));
});
