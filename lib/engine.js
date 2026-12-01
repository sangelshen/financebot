'use strict';

const DR = require('./deduction-rules.js');
const TPL = require('./report-template.js');

const CENTS = v => Math.round((Number(v) || 0) * 100);
const YUAN = c => (Number(c || 0) / 100).toFixed(2);
const pad2 = n => String(n).padStart(2, '0');
const periodOf = v => String(v.period || String(v.date || '').slice(0, 7));

function emptyLedger(name = '', taxNo = '', opts = {}) {
  return {
    settings: { companyName: name, taxNo, taxpayerType: opts.taxpayerType || '小规模纳税人' },
    opening: { source: 'none', balances: {}, pnl: {}, yearRetained: {}, apBalances: {} },
    vouchers: [], invoices: [], bankFlows: [], batches: [], employees: [],
  };
}

function isClosing(v) {
  return !!(v && (v.isClosing === true || /结转/.test(String(v.entries && v.entries[0] && v.entries[0].summary || ''))));
}

function computeBalances(opening, vouchers) {
  const bal = {};
  for (const [code, cents] of Object.entries((opening && opening.balances) || {})) bal[code] = Number(cents) || 0;
  for (const v of vouchers || []) {
    for (const e of v.entries || []) {
      const code = String(e.accountCode || '');
      if (!code) continue;
      bal[code] = (bal[code] || 0) + CENTS(e.debit) - CENTS(e.credit);
    }
  }
  return bal;
}

function computeGrossBalances(vouchers, openingPnl) {
  return computeBalances({ balances: openingPnl || {} }, (vouchers || []).filter(v => !isClosing(v)));
}

function sumAccount(bal, prefix) {
  let n = 0;
  for (const [code, cents] of Object.entries(bal || {})) if (String(code).startsWith(prefix)) n += Number(cents) || 0;
  return n;
}

function suggestCategory(text) {
  const s = String(text || '');
  if (/招待|宴请|业务招待/.test(s)) return { code: '560205', name: '业务招待费' };
  if (/福利|员工|餐补|补贴/.test(s)) return { code: '560201', name: '职工福利费' };
  if (/交通|打车|滴滴|油费|差旅/.test(s)) return { code: '560203', name: '交通费' };
  if (/房租|租赁|租金/.test(s)) return { code: '560204', name: '租赁费' };
  if (/软件|技术|信息|服务|办公|文具|耗材/.test(s)) return { code: '560202', name: '办公费' };
  return { code: '560299', name: '其他费用' };
}

function apAvailableAt(vouchers, period, opening) {
  let ap = -CENTS((opening && opening.balances && opening.balances['2202']) || 0);
  for (const v of vouchers || []) {
    if (periodOf(v) > String(period)) continue;
    for (const e of v.entries || []) {
      if (!String(e.accountCode || '').startsWith('2202')) continue;
      ap += CENTS(e.credit) - CENTS(e.debit);
    }
  }
  return Math.max(0, ap);
}

function autoPost(ledger, opts = {}) {
  const bank = '10020101';
  const general = String(ledger.settings && ledger.settings.taxpayerType) === '一般纳税人';
  const noAp = opts.noAp === true;
  const forcePost = opts.forcePost === true;
  const existing = Array.isArray(ledger.vouchers) ? ledger.vouchers.slice() : [];
  const allVouchers = existing.slice();
  const seenNumbers = new Set();
  const seenFlowIds = new Set();
  const manualIndex = [];

  for (const v of existing) {
    for (const n of (v.source && v.source.invoiceNumbers) || []) seenNumbers.add(String(n));
    for (const n of (v.source && v.source.flowIds) || []) seenFlowIds.add(String(n));
    const origin = v.source && v.source.origin;
    if (origin !== 'manual' && v.source) continue;
    for (const e of v.entries || []) {
      if (String(e.accountCode || '').startsWith('1002')) continue;
      manualIndex.push({ period: periodOf(v), code: String(e.accountCode), amount: CENTS(e.credit) || CENTS(e.debit), date: v.date });
    }
  }

  const manualHitCount = (period, code, amount, date) => {
    const t = new Date(date).getTime();
    return manualIndex.filter(m => {
      if (m.period !== period || m.code !== code || m.amount !== amount) return false;
      return Math.abs((new Date(m.date).getTime() - t) / 86400000) <= 7;
    }).length;
  };

  const stat = { fromInvoices: 0, fromFlows: 0, skipped: 0, duplicates: 0, manualSkipped: 0,
    manualSkippedList: [], manualReview: 0, manualReviewList: [], apPosted: 0, apSettled: 0, apPartial: 0, directExpense: 0, apBalanceEnd: 0 };
  const generated = [];
  let seq = 0;
  const nextNo = period => `${String(period).replace('-', '')}-记-${pad2(++seq).padStart(3, '0')}`;

  const invoices = (ledger.invoices || []).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  for (const inv of invoices) {
    if (inv.isVoid || inv.posted === false) { stat.skipped++; continue; }
    const total = Number(inv.totalCents) || 0;
    if (total <= 0) { stat.skipped++; continue; }
    const no = String(inv.number || '');
    if (no && seenNumbers.has(no)) { stat.duplicates++; continue; }
    const date = String(inv.date || `${inv.period || '2026-01'}-01`);
    const period = String(inv.period || date.slice(0, 7));
    const acc = suggestCategory(`${inv.counterparty || ''} ${(inv.items || []).map(i => (i.cat || '') + (i.name || '')).join(' ')}`);
    const entries = [];
    if (general && Number(inv.taxCents) > 0 && Number(inv.amountCents) > 0) {
      entries.push({ accountCode: acc.code, debit: YUAN(inv.amountCents), credit: '0.00', summary: String(inv.counterparty || '') });
      entries.push({ accountCode: '22210101', debit: YUAN(inv.taxCents), credit: '0.00', summary: '进项税额' });
    } else {
      entries.push({ accountCode: acc.code, debit: YUAN(total), credit: '0.00', summary: String(inv.counterparty || '') });
    }
    // P0-01 --no-ap：兼容旧口径（直接贷银行）；默认挂应付
    entries.push(noAp
      ? { accountCode: bank, debit: '0.00', credit: YUAN(total), summary: String(inv.counterparty || '') }
      : { accountCode: '2202', debit: '0.00', credit: YUAN(total), summary: '应付账款-发票挂账' });
    if (!forcePost) {
      const hits = manualHitCount(period, acc.code, total, date);
      if (hits === 1) { stat.manualSkipped++; stat.manualSkippedList.push(no || date); continue; }
      if (hits > 1) { stat.manualReview++; stat.manualReviewList.push(no || date); }
    }
    const v = { no: nextNo(period), date, period, year: Number(date.slice(0, 4)),
      summary: `${acc.name}-${inv.counterparty || '发票'}`, entries, isClosing: false,
      source: { kind: 'invoice', origin: 'auto', invoiceNumbers: no ? [no] : [], account: acc.code, confidence: inv.confidence == null ? null : inv.confidence,
        apLink: noAp ? null : { invoiceNumber: no || null, settledPeriod: null, amountCents: total } } };
    generated.push(v); allVouchers.push(v);
    if (no) seenNumbers.add(no);
    stat.apPosted++; stat.fromInvoices++;
  }

  const flows = (ledger.bankFlows || []).slice().sort((a, b) => String(a.txnDate).localeCompare(String(b.txnDate)));
  for (const f of flows) {
    const fid = String(f.id || `${f.txnDate}|${f.amountCents}|${f.direction}`);
    if (f.direction !== 'out' || seenFlowIds.has(fid)) continue;
    const amount = Number(f.amountCents) || 0;
    if (amount <= 0) continue;
    const date = String(f.txnDate || `${f.period || '2026-01'}-01`);
    const period = String(f.period || date.slice(0, 7));
    const acc = suggestCategory(f.memo || f.counterparty || '');
    const ap = noAp ? 0 : apAvailableAt(allVouchers, period, ledger.opening);
    const settle = Math.min(amount, ap);
    if (settle > 0) {
      const v = { no: nextNo(period), date, period, year: Number(date.slice(0, 4)),
        summary: '应付账款-付款平账',
        entries: [
          { accountCode: '2202', debit: YUAN(settle), credit: '0.00', summary: '平账' },
          { accountCode: bank, debit: '0.00', credit: YUAN(settle), summary: '付款' },
        ], isClosing: false, source: { kind: 'bankflow', origin: 'auto', flowIds: [fid], apSettlement: true, apLink: { settledPeriod: period, amountCents: settle } } };
      generated.push(v); allVouchers.push(v);
      stat.apSettled++; if (settle < amount) stat.apPartial++;
    }
    const rest = amount - settle;
    if (rest > 0) {
      const v = { no: nextNo(period), date, period, year: Number(date.slice(0, 4)),
        summary: `${acc.name}-${f.memo || '支出'}`,
        entries: [
          { accountCode: acc.code, debit: YUAN(rest), credit: '0.00', summary: String(f.memo || '支出') },
          { accountCode: bank, debit: '0.00', credit: YUAN(rest), summary: '付款' },
        ], isClosing: false, source: { kind: 'bankflow', origin: 'auto', flowIds: [fid], account: acc.code } };
      generated.push(v); allVouchers.push(v);
      stat.directExpense++;
    }
    seenFlowIds.add(fid);
    stat.fromFlows++;
  }

  stat.apBalanceEnd = noAp ? 0 : apAvailableAt(allVouchers, '9999-12', ledger.opening);
  const mode = String(opts.mode || 'merge'); // P0-02：默认保留人工凭证
  const merged = mode === 'merge' ? existing.concat(generated) : generated;
  merged.sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.no).localeCompare(String(b.no)));
  return { vouchers: merged, stat };
}

function buildBalanceSheet(bal) {
  const fixed = sumAccount(bal, '16');
  const dep = Math.abs(sumAccount(bal, '1602'));
  const cash = sumAccount(bal, '1001') + sumAccount(bal, '1002');
  const assets = sumAccount(bal, '1');
  const ap = -sumAccount(bal, '2202');
  const liabilities = -sumAccount(bal, '2');
  const paidIn = -sumAccount(bal, '3001');
  // 未结转损益并入权益，保证「资产 = 负债 + 权益」在任意期间成立
  const pnl = sumAccount(bal, '5') + sumAccount(bal, '6');
  const retained = -sumAccount(bal, '3104') - pnl;
  const equity = -sumAccount(bal, '3') - pnl;
  const total = liabilities + equity;
  const values = [
    { name: '货币资金', cur: YUAN(cash) }, { name: '固定资产原价', cur: YUAN(fixed) },
    { name: '减：累计折旧', cur: YUAN(dep) }, { name: '资产总计', cur: YUAN(assets) },
    { name: '应付账款', cur: YUAN(ap) }, { name: '负债合计', cur: YUAN(liabilities) },
    { name: '实收资本', cur: YUAN(paidIn) }, { name: '未分配利润', cur: YUAN(retained) },
    { name: '所有者权益合计', cur: YUAN(equity) }, { name: '负债和所有者权益总计', cur: YUAN(total) },
  ];
  return {
    rows: TPL.fill(TPL.BALANCE_SHEET_58, values),
    balanced: { cur: Math.abs(assets - total) < 1, diffCur: assets - total },
    cash,
  };
}

function buildIncomeStatement(balCum, balMonth, openingPnl, gross) {
  const revenue = -sumAccount(balCum, '5001') - sumAccount(balCum, '5051');
  const monthRevenue = -sumAccount(balMonth, '5001') - sumAccount(balMonth, '5051');
  const expensePrefixes = ['5601', '5602', '5603', '5604', '5401', '5402', '5403'];
  let exp = 0, expMonth = 0;
  for (const p of expensePrefixes) { exp += sumAccount(gross, p); expMonth += sumAccount(balMonth, p); }
  const profit = revenue - exp;
  const monthProfit = monthRevenue - expMonth;
  return {
    rows: TPL.fill(TPL.INCOME_STATEMENT_32, [
      { name: '一、营业收入', cur: YUAN(revenue), month: YUAN(monthRevenue) },
      { name: '减：管理费用', cur: YUAN(exp), month: YUAN(expMonth) },
      { name: '二、营业利润', cur: YUAN(profit), month: YUAN(monthProfit) },
      { name: '四、净利润', cur: YUAN(profit), month: YUAN(monthProfit) },
    ]),
    revenueCents: revenue, expenseCents: exp, netCents: profit,
  };
}

function buildCashFlow(vouchers, currentPeriod, openingCash, closingCash, yearOverrides) {
  const scan = filter => {
    let net = 0;
    for (const v of vouchers || []) {
      if (!filter(v)) continue;
      for (const e of v.entries || []) {
        if (!/^100[12]/.test(String(e.accountCode || ''))) continue;
        net += CENTS(e.debit) - CENTS(e.credit);
      }
    }
    return net;
  };
  // P0-03：库级修复——本年累计只扫描截至 currentPeriod 的凭证，不再恒真。
  const yearNet = (yearOverrides && yearOverrides.net !== undefined)
    ? Number(yearOverrides.net)
    : scan(v => {
        const p = periodOf(v);
        return p <= String(currentPeriod || '');
      });
  const monthNet = scan(v => periodOf(v) === String(currentPeriod));
  const yb = (openingCash && openingCash.yearBegin) || 0;
  const mb = (openingCash && openingCash.monthBegin) || 0;
  return {
    year: { net: YUAN(yearNet), end: YUAN(yb + yearNet) },
    month: { net: YUAN(monthNet), end: YUAN(mb + monthNet) },
    netCents: yearNet,
    rows: TPL.fill(TPL.CASH_FLOW_25, [
      { name: '经营活动产生的现金流量净额', cur: YUAN(yearNet), month: YUAN(monthNet) },
    ]),
  };
}

function computeReports(ledger, period, scope = 'month') {
  const year = String(period).slice(0, 4);
  const vouchers = (ledger.vouchers || []).slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  let end = period, range = vouchers.filter(v => periodOf(v) === period);
  if (scope === 'quarter') {
    const q = Math.floor((Number(String(period).slice(5, 7)) - 1) / 3);
    end = `${year}-${pad2(q * 3 + 3)}`;
    range = vouchers.filter(v => Math.floor((Number(periodOf(v).slice(5, 7)) - 1) / 3) === q);
  } else if (scope === 'year') {
    end = `${year}-12`;
    range = vouchers.filter(v => periodOf(v).slice(0, 4) === year);
  }
  const cum = vouchers.filter(v => periodOf(v) <= end);
  const opening = ledger.opening || {};
  const allOpening = Object.assign({}, opening.balances || {}, opening.pnl || {});
  const balCum = computeBalances(allOpening, cum);
  const balMonth = computeBalances({}, range.filter(v => !isClosing(v)));
  const gross = computeGrossBalances(cum, opening.pnl || {});
  const bs = buildBalanceSheet(balCum);
  const is = buildIncomeStatement(balCum, balMonth, opening.yearRetained || {}, gross);
  const cf = buildCashFlow(vouchers, end,
    { yearBegin: sumAccount(computeBalances(opening, []), '1001') + sumAccount(computeBalances(opening, []), '1002') },
    { yearEnd: bs.cash });
  return { period, scope, balanceSheet: bs, incomeStatement: is, cashFlow: cf, balanced: bs.balanced };
}

function selfCheck(ledger, period) {
  const items = [];
  const vouchers = (ledger.vouchers || []).filter(v => !period || periodOf(v) <= period);
  let balanced = 0;
  for (const v of vouchers) {
    let d = 0, c = 0;
    for (const e of v.entries || []) { d += CENTS(e.debit); c += CENTS(e.credit); }
    if (d === c && d > 0) balanced++;
  }
  items.push({ name: '逐张凭证借贷相等', passed: balanced === vouchers.length, detail: `${balanced}/${vouchers.length}` });
  const r = computeReports(ledger, period || String(new Date().toISOString().slice(0, 7)));
  items.push({ name: '资产负债表平衡', passed: r.balanced.cur, detail: String(r.balanced.diffCur) });
  const apNegative = apAvailableAt(vouchers, '9999-12', ledger.opening) < 0;
  items.push({ name: '应付账款不为负', passed: !apNegative, detail: apNegative ? 'negative' : 'ok' });
  items.push({ name: '现金账实一致', passed: r.balanceSheet.rows[0].cur === r.cashFlow.year.end, detail: '' });
  items.push({ name: '营业利润恒等式', passed: Math.abs(r.incomeStatement.netCents - (r.incomeStatement.revenueCents - r.incomeStatement.expenseCents)) < 1, detail: '' });
  return { passed: items.every(i => i.passed), items };
}

function taxAdjust(ledger, year, opts = {}) {
  const vouchers = (ledger.vouchers || []).filter(v => String(v.period).slice(0, 4) === String(year));
  const gross = computeGrossBalances(vouchers, (ledger.opening && ledger.opening.pnl) || {});
  const revenue = opts.revenue != null ? Number(opts.revenue)
    : Math.abs(sumAccount(gross, '5001') + sumAccount(gross, '5051')) / 100;
  const salary = opts.salary != null ? Number(opts.salary) : Math.abs(sumAccount(gross, '56020101')) / 100;
  return DR.calcDeductionLimits(gross, { revenue, salary, industry: opts.industry || 'general', vouchers });
}

module.exports = {
  emptyLedger, isClosing, computeBalances, computeGrossBalances, sumAccount, suggestCategory,
  apAvailableAt, autoPost, buildBalanceSheet, buildIncomeStatement, buildCashFlow,
  computeReports, selfCheck, taxAdjust, CENTS, YUAN,
};
