'use strict';

const E = require('./engine.js');

// 只输出取数与核对清单，不出税务结论、不代填申报表。
function taxPrepare(ledger, year, quarter) {
  const period = `${String(year)}-${String((quarter - 1) * 3 + 3).padStart(2, '0')}`;
  const r = E.computeReports(ledger, period, 'quarter');
  const revenue = r.incomeStatement.revenueCents / 100;
  const profit = r.incomeStatement.netCents / 100;
  const check = E.selfCheck(ledger, period);
  const smallScale = String(ledger.settings && ledger.settings.taxpayerType) !== '一般纳税人';
  const vatBase = smallScale && revenue <= 300000 ? 0 : revenue;
  return {
    period, taxpayerType: ledger.settings && ledger.settings.taxpayerType,
    data: {
      quarterlyRevenue: Number(revenue.toFixed(2)),
      vatBase: Number(vatBase.toFixed(2)),
      vatReferenceRate: smallScale ? 0.01 : null,
      profitBeforeTax: Number(profit.toFixed(2)),
      cashFlowNet: r.cashFlow.year.net,
    },
    checks: check.items,
    notices: [
      '本清单仅作申报数据准备，不构成税务意见；最终以电子税务局正式申报为准。',
      '小规模纳税人月度销售额 10 万元以下免征增值税（普票部分），季度判断以 30 万元为参考口径。',
      '工资总额、营业收入等基数建议以申报表口径复核后传入。',
    ],
  };
}

module.exports = { taxPrepare };
