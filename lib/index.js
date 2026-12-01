'use strict';

const E = require('./engine.js');
const DR = require('./deduction-rules.js');
const RC = require('./reconcile.js');
const TP = require('./tax-prepare.js');

module.exports = {
  createLedger: E.emptyLedger,
  autoPost: E.autoPost,
  computeBalances: E.computeBalances,
  computeGrossBalances: E.computeGrossBalances,
  computeReports: E.computeReports,
  buildCashFlow: E.buildCashFlow,
  selfCheck: E.selfCheck,
  taxAdjust: E.taxAdjust,
  calcDeductionLimits: DR.calcDeductionLimits,
  reconcile: RC.reconcile,
  taxPrepare: TP.taxPrepare,
};
