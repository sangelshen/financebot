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
    warnings: [
      { item: '账税差异', detail: '按开票月与付款月分别核对，收付实现制与权责口径差异单列，不并入错误。', law: '会计核算口径' },
      { item: '应付余额', detail: `期末应付 ${Math.max(0, E.apAvailableAt(ledger.vouchers, period, ledger.opening)) / 100} 元，核对是否已全部平账。`, law: '应付账款管理' },
      { item: '发票合规', detail: '核对作废/红冲票是否已排除，重复号码是否已去重。', law: '发票管理办法' },
      { item: '所得税扣除限额', detail: '业务招待费、广宣费、福利费、教育经费、工会经费需按 A105000/A105050 复核。', law: '企业所得税法实施条例' },
      { item: '增值税免税口径', detail: '小规模季度销售额 30 万元以下免征，普票与专票需分开核对。', law: '增值税优惠政策' },
      { item: '现金流勾稽', detail: `现金流量表净额 ${r.cashFlow.year.net} 应与货币资金变动一致。`, law: '企业会计准则第31号' },
      { item: '往来挂账', detail: '长期挂账的应收应付需核对是否异常。', law: '财务报告条例' },
      { item: '期初余额', detail: '跨年账套期初需确认来源（manual/carry/derived）。', law: '会计基础工作规范' },
      { item: '申报版本', detail: '法规与申报表行次以 docs/tax-rules-version.md 记录的生效版本为准。', law: '规则版本管理' },
    ],
    notices: [
      '本清单仅作申报数据准备，不构成税务意见；最终以电子税务局正式申报为准。',
      '小规模纳税人月度销售额 10 万元以下免征增值税（普票部分），季度判断以 30 万元为参考口径。',
      '工资总额、营业收入等基数建议以申报表口径复核后传入。',
    ],
  };
}

module.exports = { taxPrepare };
