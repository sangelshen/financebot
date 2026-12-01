#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const FB = require('../lib/index.js');

const HELP = `financebot — 本地小微企业记账引擎

用法:
  node scripts/cli.js <command> [options]

命令:
  build       建账套（应付挂账/平账、幂等防重）
  report      输出三大报表
  selfcheck   五项账表自检
  tax-adjust  企业所得税扣除限额测算
  tax-prepare 季度申报数据准备（不出结论）
  reconcile   发票与流水对账
  tune-invoices 发票用途/来源员工微调（P1）
  list-batches  列出上传批次（P1）

通用:
  --help      显示本帮助
`;

function args(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    let a = argv[i];
    if (/^-[a-zA-Z]$/.test(a)) a = `--${a.slice(1)}`;
    if (a.startsWith('--')) {
      const k = a.slice(2);
      const n = argv[i + 1];
      if (n === undefined || n.startsWith('--')) out[k] = true;
      else { out[k] = n; i++; }
    } else out._.push(a);
  }
  return out;
}

const readJson = f => f ? JSON.parse(fs.readFileSync(path.resolve(String(f)), 'utf8')) : null;
const writeJson = (f, o) => fs.writeFileSync(path.resolve(String(f)), JSON.stringify(o, null, 2) + '\n', 'utf8');
const loadLedger = f => readJson(f);

function main() {
  const a = args(process.argv.slice(2));
  const cmd = a._[0];
  if (!cmd || a.help || cmd === '--help') { process.stdout.write(HELP); return; }

  if (cmd === 'build') {
    const ledger = FB.createLedger(String(a.name || ''), String(a['tax-no'] || ''), { taxpayerType: String(a['taxpayer-type'] || '小规模纳税人') });
    const inv = readJson(a.invoices), flow = readJson(a.bankflows);
    if (inv) ledger.invoices = Array.isArray(inv) ? inv : (inv.rows || []);
    if (flow) ledger.bankFlows = Array.isArray(flow) ? flow : (flow.rows || []);
    if (a.opening) ledger.opening = Object.assign(ledger.opening, readJson(a.opening));
    if (a.vouchers) ledger.vouchers = readJson(a.vouchers).vouchers || readJson(a.vouchers);
    const r = FB.autoPost(ledger, { mode: String(a.mode || 'replace') });
    ledger.vouchers = r.vouchers;
    if (a.preview) {
      console.log(JSON.stringify({ stat: r.stat, vouchers: r.vouchers }, null, 2));
      return;
    }
    writeJson(a.o || 'ledger.json', ledger);
    console.log(`✓ 已生成 ${r.vouchers.length} 张凭证；挂应付 ${r.stat.apPosted}，平账 ${r.stat.apSettled}，直接费用 ${r.stat.directExpense}，防重跳过 ${r.stat.manualSkipped}`);
    return;
  }

  const ledger = loadLedger(a._[1]);
  if (!ledger) throw new Error(`无法读取账套：${a._[1]}`);

  if (cmd === 'report') {
    const r = FB.computeReports(ledger, String(a.period || '2026-01'), String(a.scope || 'month'));
    if (a.format === 'json') console.log(JSON.stringify(r, null, 2));
    else {
      console.log(`【${r.period} · ${r.scope}】`);
      for (const x of r.balanceSheet.rows) console.log(`${x.name.padEnd(14, ' ')} ${x.cur}`);
      console.log('--- 利润表 ---');
      for (const x of r.incomeStatement.rows) console.log(`${x.name.padEnd(14, ' ')} ${x.cur} / 本月 ${x.month}`);
      console.log('--- 现金流量表 ---');
      console.log(`本年累计净额 ${r.cashFlow.year.net}；本月净额 ${r.cashFlow.month.net}`);
    }
    return;
  }
  if (cmd === 'selfcheck') {
    const r = FB.selfCheck(ledger, a.period);
    console.log(r.passed ? '✓ 五项自检通过' : '✗ 自检未通过');
    for (const i of r.items) console.log(` ${i.passed ? '✓' : '✗'} ${i.name} ${i.detail}`);
    process.exitCode = r.passed ? 0 : 1;
    return;
  }
  if (cmd === 'tax-adjust') {
    console.log(JSON.stringify(FB.taxAdjust(ledger, a.year || String(new Date().getFullYear()), { revenue: a.revenue, salary: a.salary, industry: a.industry }), null, 2));
    return;
  }
  if (cmd === 'tax-prepare') {
    console.log(JSON.stringify(FB.taxPrepare(ledger, a.year || String(new Date().getFullYear()), Number(a.quarter || 1)), null, 2));
    return;
  }
  if (cmd === 'reconcile') {
    const r = FB.reconcile(ledger, a.period);
    console.log(JSON.stringify({ matched: r.flowToInvoices.size, unmatchedInvoices: r.unmatchedInvoices.map(i => i.number) }, null, 2));
    return;
  }
  if (cmd === 'tune-invoices') {
    const list = ledger.invoices || [];
    const target = list.find(i => String(i.number) === String(a.number));
    if (!target) throw new Error('未找到发票');
    if (a.category) {
      if ((ledger.vouchers || []).some(v => (v.source && v.source.invoiceNumbers || []).includes(String(a.number))))
        throw new Error('该发票已生成凭证，禁止改科目');
      target.category = String(a.category);
      target.categorySource = 'manual';
    }
    if (a.employee) target.sourceEmployee = String(a.employee);
    writeJson(a.o || a._[1], ledger);
    console.log('✓ 发票微调已保存');
    return;
  }
  if (cmd === 'list-batches') {
    console.log(JSON.stringify(ledger.batches || [], null, 2));
    return;
  }
  throw new Error(`未知命令：${cmd}`);
}

try { main(); } catch (e) { console.error('✗ ' + e.message); process.exit(1); }
