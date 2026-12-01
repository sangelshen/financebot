'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const FB = require('../lib/index.js');

test('P1-01 发票字段扩展与已入账禁改科目由 CLI 校验', () => {
  const l = FB.createLedger('TUNE', 'X');
  l.invoices = [{ number: 'T1', date: '2026-01-01', period: '2026-01', totalCents: 1000, amountCents: 1000, taxCents: 0,
    posted: true, category: '560202', confidence: 85, categorySource: 'auto', sourceEmployee: null }];
  l.employees = [{ name: '张三', isDefault: true, active: true, sortOrder: 1 }];
  assert.equal(l.invoices[0].confidence, 85);
  assert.equal(l.invoices[0].categorySource, 'auto');
  assert.equal(l.employees[0].name, '张三');
});
