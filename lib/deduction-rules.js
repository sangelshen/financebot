'use strict';

function sum(bal, prefix) {
  let n = 0;
  for (const [code, cents] of Object.entries(bal || {})) if (String(code).startsWith(prefix)) n += Math.abs(Number(cents) || 0);
  return n / 100;
}

function calcDeductionLimits(gross, opts = {}) {
  const revenue = Number(opts.revenue) || 0;
  const salary = Number(opts.salary) || 0;
  const industry = String(opts.industry || 'general');
  const adRate = industry === 'special30' ? 0.30 : industry === 'tobacco' ? 0 : 0.15;
  const actual = {
    entertainment: sum(gross, '560205'),
    advertising: sum(gross, '560207') + sum(gross, '560206'),
    welfare: sum(gross, '560201'),
    education: sum(gross, '560208'),
    union: sum(gross, '560209'),
  };
  const rows = [
    { item: '业务招待费', law: '实施条例第四十三条', form: 'A105000 第15行',
      actual: actual.entertainment, limit: Math.min(actual.entertainment * 0.6, revenue * 0.005) },
    { item: '广告费和业务宣传费', law: '实施条例第四十四条', form: 'A105000 第16行 / A105060',
      actual: actual.advertising, limit: Math.min(actual.advertising, revenue * adRate) },
    { item: '职工福利费', law: '实施条例第四十条', form: 'A105050 第3行',
      actual: actual.welfare, limit: Math.min(actual.welfare, salary * 0.14) },
    { item: '职工教育经费', law: '财税〔2018〕51号', form: 'A105050 第4行',
      actual: actual.education, limit: Math.min(actual.education, salary * 0.08) },
    { item: '工会经费', law: '实施条例第四十一条', form: 'A105050 第7行',
      actual: actual.union, limit: Math.min(actual.union, salary * 0.02) },
  ];
  for (const r of rows) r.adjustment = Math.max(0, Number((r.actual - r.limit).toFixed(2)));
  const totalAdjustment = Number(rows.reduce((n, r) => n + r.adjustment, 0).toFixed(2));
  return { rows, totalAdjustment, basis: { revenue, salary, industry } };
}

module.exports = { calcDeductionLimits };
