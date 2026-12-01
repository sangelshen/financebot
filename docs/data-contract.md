# 数据契约

## ledger 对象

| 字段 | 说明 |
|---|---|
| `settings` | `{ companyName, taxNo, taxpayerType }` |
| `opening` | `{ source, balances, pnl, yearRetained, apBalances }`，金额单位分，正借负贷 |
| `vouchers[]` | 凭证数组 |
| `invoices[]` | 发票数组 |
| `bankFlows[]` | 银行流水数组 |
| `batches[]` | 上传批次（P1） |
| `employees[]` | 员工名册（P1） |

## voucher

```json
{
  "no": "202603-记-001",
  "date": "2026-03-31",
  "period": "2026-03",
  "summary": "办公费-供应商",
  "entries": [
    { "accountCode": "560202", "debit": "101.59", "credit": "0.00", "summary": "..." },
    { "accountCode": "2202", "debit": "0.00", "credit": "101.59", "summary": "应付账款-发票挂账" }
  ],
  "isClosing": false,
  "source": {
    "kind": "invoice|bankflow|manual",
    "origin": "auto|manual",
    "invoiceNumbers": [],
    "flowIds": [],
    "apSettlement": false,
    "confidence": null
  }
}
```

- `entries[].debit/credit` 单位元（字符串），方向由字段名决定；
- `source.origin=manual` 表示人工录入，幂等防重据此判定；
- 应付科目固定 `2202`，一般纳税人进项税 `22210101`。

## invoice（扩展字段）

| 字段 | 说明 |
|---|---|
| `confidence` | 0–100 或 null（P1） |
| `categorySource` | auto / manual（P1） |
| `sourceEmployee` | 员工姓名或 null（P1） |
| `batchId` / `batchRow` | 来源批次与原文件行号（P1） |

## bankFlow（扩展字段）

| 字段 | 说明 |
|---|---|
| `id` | 稳定流水 ID |
| `batchId` / `batchRow` | 来源批次与原文件行号（P1） |
