#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const FB = require('../lib/index.js');
const { CODES } = require('../lib/errors.js');
const P = require('../lib/parsers.js');
const PDFP = require('../lib/pdf-parser.js');

const HELP = `financebot — 本地小微企业记账引擎

用法:
  node scripts/cli.js <command> [options]

命令:
  build           建账套（应付挂账/平账、幂等防重）
  report          输出三大报表
  selfcheck       五项账表自检
  tax-adjust      企业所得税扣除限额测算
  tax-prepare     季度申报数据准备（Markdown + JSON，不出结论）
  reconcile       发票与流水对账
  parse-csv       CSV 解析（发票/流水，带批次留痕与原始行号）
  parse-xlsx      XLSX 解析（发票清单/银行流水，中文表头语义识别）
  parse-pdf       数电票/区块链票 PDF 解析（要素缺失进待核对）
  tune-invoices   发票二次确认（--list / --set-category / --set-employee）
  list-batches    列出上传批次
  delete-batch    删除批次（已挂凭证拒绝）

通用:
  --help          显示本帮助
  --ledger <file> 加载已有账套（merge 模式）
  --mode merge|replace   replace 需同时传 --force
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

function parseCsvFile(file) {
  const text = fs.readFileSync(path.resolve(String(file)), 'utf8').replace(/^\uFEFF/, '');
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  if (!lines.length) throw new Error('CSV 为空');
  const cells = l => l.split(',').map(x => x.trim().replace(/^"|"$/g, ''));
  const header = cells(lines[0]);
  return { header, rows: lines.slice(1).map((line, i) => {
    const c = cells(line); const o = { batchRow: i + 2 };
    header.forEach((h, j) => { o[h] = c[j] || ''; });
    return o;
  }) };
}

function loadLedgerSafe(f) { try { return readJson(f); } catch { return null; } }

async function main() {
  const a = args(process.argv.slice(2));
  const cmd = a._[0];
  if (!cmd || a.help || cmd === '--help') { process.stdout.write(HELP); return; }

  if (cmd === 'parse-csv') {
    const kind = String(a.kind || 'bankflows');
    const parsed = parseCsvFile(a.file);
    const p = path.parse(String(a.file));
    const st = fs.statSync(path.resolve(String(a.file)));
    const rows = parsed.rows.map(r => {
      if (kind === 'invoices') return {
        number: r.number || r['发票号码'] || '', date: r.date || r['开票日期'] || '',
        period: String(r.date || r['开票日期'] || '').slice(0, 7),
        counterparty: r.counterparty || r['销方名称'] || '',
        totalCents: Math.round(Number(r.total || r['价税合计'] || 0) * 100),
        amountCents: Math.round(Number(r.amount || r['金额'] || 0) * 100),
        taxCents: Math.round(Number(r.tax || r['税额'] || 0) * 100),
        posted: true, isVoid: false, batchId: Number(a['batch-id'] || 1), batchRow: r.batchRow,
      };
      return {
        id: `${p.name}:${r.batchRow}`, txnDate: r.date || r['交易日期'] || '',
        period: String(r.date || r['交易日期'] || '').slice(0, 7),
        direction: /收|in|贷/i.test(r.direction || r['收支'] || '') ? 'in' : 'out',
        amountCents: Math.round(Number(r.amount || r['金额'] || 0) * 100),
        memo: r.memo || r['摘要'] || '', counterparty: r.counterparty || r['对方户名'] || '',
        batchId: Number(a['batch-id'] || 1), batchRow: r.batchRow,
      };
    });
    const batch = {
      id: Number(a['batch-id'] || 1), fileName: p.base, fileExt: p.ext.slice(1), fileBytes: st.size,
      period: String(a.period || rows[0].period || ''), totalCount: rows.length, insertedCount: rows.length,
      duplicateCount: 0, skippedCount: 0, uploadedAt: new Date().toISOString(),
    };
    writeJson(a.o || 'parsed.json', { batch, rows });
    console.log(`✓ 解析 ${rows.length} 行 → ${a.o || 'parsed.json'}（批次 ${batch.id}，原始行号已保留）`);
    return;
  }

  if (cmd === 'parse-xlsx') {
    const r = P.fromXlsx(a.file, String(a.kind || 'invoices'), {
      batchId: a['batch-id'] || 1, sheet: a.sheet, period: a.period, accountName: a['account-name'],
    });
    writeJson(a.o || 'parsed.json', r);
    console.log(`✓ XLSX 解析 ${r.batch.totalCount} 行（工作表 ${r.sheetName}，批次 ${r.batch.id}），待核对 ${r.needsReview.length} 行 → ${a.o || 'parsed.json'}`);
    if (r.needsReview.length) process.exitCode = 2;
    return;
  }

  if (cmd === 'parse-pdf') {
    const r = await PDFP.fromPdf(a.file, { taxNo: a['tax-no'], batchId: a['batch-id'] || 1, period: a.period });
    writeJson(a.o || 'parsed.json', r);
    console.log(`✓ PDF 解析 ${r.batch.totalCount} 页（批次 ${r.batch.id}），待核对 ${r.needsReview.length} 项 → ${a.o || 'parsed.json'}`);
    if (r.needsReview.length) {
      for (const n of r.needsReview.slice(0, 8)) console.log(` 第 ${n.batchRow} 页：${n.reason}`);
      process.exitCode = 2;
    }
    return;
  }

  if (cmd === 'build') {
    let ledger = a.ledger ? readJson(a.ledger) : null;
    if (!ledger) ledger = FB.createLedger(String(a.name || ''), String(a['tax-no'] || ''), { taxpayerType: String(a['taxpayer-type'] || '小规模纳税人') });
    const loadRows = f => {
      const j = readJson(f); if (!j) return null;
      if (j.batch) ledger.batches = (ledger.batches || []).filter(b => b.id !== j.batch.id).concat([j.batch]);
      return j.rows || j;
    };
    const inv = loadRows(a.invoices), flow = loadRows(a.bankflows);
    if (inv) ledger.invoices = (ledger.invoices || []).concat(inv);
    if (flow) ledger.bankFlows = (ledger.bankFlows || []).concat(flow);
    if (a.opening) ledger.opening = Object.assign(ledger.opening, readJson(a.opening));
    if (a['ap-opening'] !== undefined) ledger.opening.balances['2202'] = -Math.round(Number(a['ap-opening']) * 100);
    if (a.vouchers) { const v = readJson(a.vouchers); ledger.vouchers = (v.vouchers || v).slice(); }
    const mode = String(a.mode || 'merge');
    if (mode === 'replace' && !a.force) throw new Error('--mode replace 需同时传 --force');
    const r = FB.autoPost(ledger, { mode, noAp: !!a['no-ap'], forcePost: !!a['force-post'] });
    ledger.vouchers = r.vouchers;
    if (a.preview) {
      console.log(`预览：将生成 ${r.stat.fromInvoices + r.stat.fromFlows} 张 / 防重跳过 ${r.stat.manualSkipped} 张（手工重复）/ 需人工核对 ${r.stat.manualReview} 张`);
      if (r.stat.manualReviewList.length) console.log('需人工核对：' + r.stat.manualReviewList.join(', '));
      console.log(JSON.stringify({ stat: r.stat, vouchers: r.vouchers }, null, 2));
      return;
    }
    writeJson(a.o || 'ledger.json', ledger);
    console.log(`✓ 已生成 ${r.vouchers.length} 张凭证；挂应付 ${r.stat.apPosted}，平账 ${r.stat.apSettled}，直接费用 ${r.stat.directExpense}，防重跳过 ${r.stat.manualSkipped}，需人工核对 ${r.stat.manualReview}`);
    return;
  }

  const ledgerFile = a.ledger || a._[1];
  const ledger = loadLedgerSafe(ledgerFile);
  if (!ledger) throw new Error(`无法读取账套：${ledgerFile}`);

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
    const r = FB.taxPrepare(ledger, a.year || String(new Date().getFullYear()), Number(a.quarter || 1));
    if (a.format === 'json') console.log(JSON.stringify(r, null, 2));
    else {
      console.log(`# 申报数据准备清单 · ${r.period}`);
      console.log(`- 纳税人类型：${r.taxpayerType}`);
      console.log(`- 季度销售额：${r.data.quarterlyRevenue}`);
      console.log(`- 增值税计税基数参考：${r.data.vatBase}`);
      console.log(`- 税前利润：${r.data.profitBeforeTax}`);
      console.log('## 申报前核对');
      for (const i of r.checks) console.log(`- [${i.passed ? 'x' : ' '}] ${i.name} ${i.detail || ''}`);
      console.log('## 风险提示');
      for (const w of r.warnings) console.log(`- ${w.item}：${w.detail}`);
      console.log('## 边界声明');
      for (const n of r.notices) console.log(`- ${n}`);
    }
    return;
  }
  if (cmd === 'reconcile') {
    const r = FB.reconcile(ledger, a.period);
    console.log(JSON.stringify({ matched: r.flowToInvoices.size, unmatchedInvoices: r.unmatchedInvoices.map(i => i.number) }, null, 2));
    return;
  }
  if (cmd === 'tune-invoices') {
    if (a.list) {
      const rows = (ledger.invoices || []).filter(i => !a.period || i.period === a.period)
        .map(i => ({ number: i.number, period: i.period, category: i.category,
          confidence: i.confidence == null ? '未标注' : i.confidence,
          categorySource: i.categorySource || 'auto', sourceEmployee: i.sourceEmployee || null }));
      console.log(JSON.stringify({ employees: ledger.employees || [], invoices: rows }, null, 2));
      return;
    }
    const target = (ledger.invoices || []).find(i => String(i.number) === String(a.number));
    if (!target) throw new Error('未找到发票');
    if (a.category) {
      if ((ledger.vouchers || []).some(v => (v.source && v.source.invoiceNumbers || []).includes(String(a.number))))
        throw new Error('该发票已生成凭证，禁止改科目');
      target.category = String(a.category); target.categorySource = 'manual';
    }
    if (a.employee) {
      const roster = ledger.employees || [];
      const single = roster.length === 0 ? a['single-user'] : null;
      if (!roster.some(e => e.name === String(a.employee) && e.active !== false) && single !== String(a.employee))
        throw new Error('来源员工必须在员工名册内');
      target.sourceEmployee = String(a.employee);
    }
    writeJson(a.o || ledgerFile, ledger);
    console.log('✓ 发票微调已保存');
    return;
  }
  if (cmd === 'list-batches') { console.log(JSON.stringify(ledger.batches || [], null, 2)); return; }
  if (cmd === 'delete-batch') {
    const id = Number(a.id);
    const batch = (ledger.batches || []).find(b => Number(b.id) === id);
    if (!batch) throw new Error('未找到批次');
    const linked = (ledger.vouchers || []).some(v => (v.source && v.source.flowIds || []).some(f => String(f).startsWith(batch.fileName + ':')));
    if (linked) throw new Error('该批次流水已挂凭证，禁止删除');
    ledger.batches = (ledger.batches || []).filter(b => Number(b.id) !== id);
    ledger.bankFlows = (ledger.bankFlows || []).filter(f => f.batchId !== id);
    ledger.invoices = (ledger.invoices || []).filter(i => i.batchId !== id);
    writeJson(a.o || ledgerFile, ledger);
    console.log('✓ 批次已删除');
    return;
  }
  throw new Error(`未知命令：${cmd}`);
}

main().catch(e => {
  const hit = Object.values(CODES).find(x => e.message.includes(x.message));
  console.error(`✗ ${hit ? hit.code : 'E_UNKNOWN'}: ${e.message}`);
  process.exit(1);
});
