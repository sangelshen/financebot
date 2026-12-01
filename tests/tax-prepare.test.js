'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const FB = require('../lib/index.js');

test('P1-03 申报数据准备含九项风险提示与口径差说明', () => {
  const l = FB.createLedger('PREP', 'X');
  const r = FB.taxPrepare(l, 2026, 2);
  assert.equal(r.warnings.length, 9);
  assert.ok(r.notices.some(n => n.includes('不构成税务意见')));
  assert.ok(r.notices.some(n => n.includes('30 万')));
  assert.equal(typeof r.data.quarterlyRevenue, 'number');
});
