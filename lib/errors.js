'use strict';

const CODES = {
  E_LEDGER_NOT_FOUND: { code: 'E_LEDGER_NOT_FOUND', message: '无法读取账套文件' },
  E_INVOICE_NOT_FOUND: { code: 'E_INVOICE_NOT_FOUND', message: '未找到发票' },
  E_CATEGORY_LOCKED: { code: 'E_CATEGORY_LOCKED', message: '该发票已生成凭证，禁止改科目' },
  E_EMPLOYEE_NOT_IN_ROSTER: { code: 'E_EMPLOYEE_NOT_IN_ROSTER', message: '来源员工必须在员工名册内' },
  E_BATCH_NOT_FOUND: { code: 'E_BATCH_NOT_FOUND', message: '未找到批次' },
  E_BATCH_LINKED: { code: 'E_BATCH_LINKED', message: '该批次流水已挂凭证，禁止删除' },
  E_REPLACE_NEEDS_FORCE: { code: 'E_REPLACE_NEEDS_FORCE', message: '--mode replace 需同时传 --force' },
};

function errorOf(key, detail) {
  const e = CODES[key] || { code: 'E_UNKNOWN', message: String(key) };
  return { ...e, detail: detail || null };
}

module.exports = { CODES, errorOf };
