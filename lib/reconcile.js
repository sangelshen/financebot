'use strict';

const CENTS = v => Math.round((Number(v) || 0) * 100);

// 最小可用对账：同月/次月内，支出流水金额与有效发票金额相等即关联；
// 不静默处理金额不闭合的项，留给人工核对。
function reconcile(ledger, period) {
  const invoices = (ledger.invoices || []).filter(i => !i.isVoid && i.posted !== false && CENTS(i.totalCents) > 0);
  const flows = (ledger.bankFlows || []).filter(f => f.direction === 'out' && CENTS(f.amountCents) > 0);
  const flowToInvoices = new Map();
  const used = new Set();
  for (const f of flows) {
    const fp = String(f.period || String(f.txnDate).slice(0, 7));
    if (period && fp > period) continue;
    const match = invoices.find(inv => {
      const ip = String(inv.period || String(inv.date).slice(0, 7));
      return !used.has(inv.number) && CENTS(inv.totalCents) === CENTS(f.amountCents) &&
        (ip === fp || ip < fp);
    });
    if (match) {
      used.add(match.number);
      const key = String(f.id || `${f.txnDate}|${f.amountCents}`);
      flowToInvoices.set(key, [match]);
    }
  }
  return { flowToInvoices, unmatchedInvoices: invoices.filter(i => !used.has(i.number)) };
}

module.exports = { reconcile };
