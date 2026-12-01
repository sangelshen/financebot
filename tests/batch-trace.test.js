'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

test('P1-02 CSV 解析保留原始行号与批次统计', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-batch-'));
  const csv = path.join(dir, 'bank.csv');
  fs.writeFileSync(csv, 'date,direction,amount,memo\n2026-04-02,out,101.59,付款\n2026-04-03,in,200,收款\n');
  const out = path.join(dir, 'parsed.json');
  const cli = path.join(__dirname, '../scripts/cli.js');
  execFileSync(process.execPath, [cli, 'parse-csv', '--kind', 'bankflows', '--file', csv, '--batch-id', '7', '-o', out], { encoding: 'utf8' });
  const parsed = JSON.parse(fs.readFileSync(out, 'utf8'));
  assert.equal(parsed.batch.id, 7);
  assert.equal(parsed.batch.totalCount, 2);
  assert.deepEqual(parsed.rows.map(r => r.batchRow), [2, 3]);
  assert.equal(parsed.rows[0].amountCents, 10159);
});
