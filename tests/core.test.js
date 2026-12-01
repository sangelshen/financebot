'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const fs = require('fs');
const FB = require('../lib/index.js');
const E = require('../lib/engine.js');

const root = path.join(__dirname, '..');
const samples = () => ({
  invoices: JSON.parse(fs.readFileSync(path.join(root, 'docs/sample-invoices.json'), 'utf8')),
  bankFlows: JSON.parse(fs.readFileSync(path.join(root, 'docs/sample-bankflows.json'), 'utf8')),
});

function balanced(vouchers) {
  return vouchers.every(v => {
    let d = 0, c = 0;
    for (const e of v.entries || []) { d += E.CENTS(e.debit); c += E.CENTS(e.credit); }
    return d === c && d > 0;
  });
}

test('P0-01 应付挂账、跨月平账、部分平账', () => {
  const s = samples();
  const ledger = FB.createLedger('测试公司', '91440300MADEMO1234');
  ledger.invoices = s.invoices;
  ledger.bankFlows = s.bankFlows;
  const r = FB.autoPost(ledger);

  const march = r.vouchers.find(v => v.period === '2026-03' && v.source.kind === 'invoice');
  assert.ok(march, '3 月发票应生成凭证');
  assert.ok(march.entries.some(e => e.accountCode === '2202' && E.CENTS(e.credit) === 10159), '发票贷应付账款');
  assert.ok(!march.entries.some(e => e.accountCode.startsWith('1002')), '发票不直接贷银行');

  const settle = r.vouchers.filter(v => v.source.apSettlement);
  assert.equal(settle.length, 2, '两笔付款应平账');
  assert.equal(r.stat.apBalanceEnd, 0, '应付全部结清');
  assert.equal(balanced(r.vouchers), true, '全部凭证借贷平衡');
});

test('P0-01 部分平账：应付 100 + 无票 50 = 付款 150', () => {
  const ledger = FB.createLedger('部分平账', 'X');
  ledger.invoices = [{ number: 'P1', date: '2026-01-10', period: '2026-01', totalCents: 10000, amountCents: 10000, taxCents: 0, posted: true }];
  ledger.bankFlows = [{ id: 'pf', txnDate: '2026-02-01', period: '2026-02', direction: 'out', amountCents: 15000, memo: '付款' }];
  const r = FB.autoPost(ledger);
  const settle = r.vouchers.find(v => v.source.apSettlement);
  const direct = r.vouchers.find(v => v.source.kind === 'bankflow' && !v.source.apSettlement);
  assert.equal(E.CENTS(settle.entries[0].debit), 10000);
  assert.equal(E.CENTS(direct.entries[0].debit), 5000);
  assert.equal(r.stat.apPartial, 1);
  assert.equal(r.stat.apBalanceEnd, 0);
  assert.equal(balanced(r.vouchers), true);
});

test('P0-02 幂等：发票号去重 + 手工凭证防重唯一性', () => {
  const ledger = FB.createLedger('幂等', 'X');
  ledger.invoices = [{ number: 'DUP', date: '2026-01-05', period: '2026-01', totalCents: 8800, amountCents: 8800, taxCents: 0, posted: true,
    counterparty: '办公用品', items: [] }];
  ledger.vouchers = [{
    no: '202601-手工-001', date: '2026-01-06', period: '2026-01', summary: '手工-办公用品',
    entries: [{ accountCode: '560202', debit: '88.00', credit: '0.00' }, { accountCode: '10020101', debit: '0.00', credit: '88.00' }],
    source: { kind: 'manual', origin: 'manual' },
  }];
  let r = FB.autoPost(ledger);
  assert.equal(r.stat.manualSkipped, 1, '唯一手工凭证命中应跳过');
  assert.equal(r.vouchers.length, 1, '不新增重复凭证');

  // 同日同额两张手工凭证 -> 不跳过（宁可核对，不静默漏记）
  ledger.vouchers.push(JSON.parse(JSON.stringify(ledger.vouchers[0])));
  r = FB.autoPost(ledger);
  assert.equal(r.stat.manualSkipped, 0);
  assert.equal(r.vouchers.length, 3);
});

test('P0-03 现金流本年累计按期间过滤', () => {
  const vouchers = [
    { period: '2026-01', entries: [{ accountCode: '10020101', debit: '0.00', credit: '100.00' }] },
    { period: '2026-10', entries: [{ accountCode: '10020101', debit: '0.00', credit: '200.00' }] },
  ];
  const jan = E.buildCashFlow(vouchers, '2026-01', {}, {});
  const oct = E.buildCashFlow(vouchers, '2026-10', {}, {});
  assert.equal(jan.year.net, '-100.00');
  assert.equal(oct.year.net, '-300.00');
  assert.notEqual(jan.year.net, oct.year.net);
});

test('扣除限额测算', () => {
  const gross = { 560205: 100000, '5001': -20000000 };
  const r = FB.calcDeductionLimits(gross, { revenue: 200000, salary: 100000 });
  const ent = r.rows.find(x => x.item === '业务招待费');
  assert.equal(ent.actual, 1000);
  assert.equal(ent.limit, 600);
  assert.equal(ent.adjustment, 400);
});

test('报表平衡 + 自检 + 申报数据准备', () => {
  const s = samples();
  const ledger = FB.createLedger('报表', 'X');
  ledger.invoices = s.invoices;
  ledger.bankFlows = s.bankFlows;
  ledger.vouchers = FB.autoPost(ledger).vouchers;
  const r = FB.computeReports(ledger, '2026-04', 'month');
  assert.equal(r.balanced.cur, true, `资产负债表应平衡，差额 ${r.balanced.diffCur}`);
  const sc = FB.selfCheck(ledger, '2026-05');
  assert.equal(sc.passed, true, JSON.stringify(sc.items));
  const prep = FB.taxPrepare(ledger, 2026, 2);
  assert.ok(prep.data.quarterlyRevenue >= 0);
  assert.equal(prep.notices.length, 3);
});
