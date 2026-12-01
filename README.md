# financebot

本地优先、零运行时依赖的小微企业记账引擎（Node.js ≥18）。

> 从 `xxz-ledger` 需求文档独立新建的仓库。**不依赖、不修改**原技能或小心账小程序代码。

## 边界（重要）

- 本工具只做**账套整理、法定报表、数据准备与扣除限额测算**；
- **不算应纳税额、不代填申报表、不出税务结论**，最终以电子税务局为准；
- 默认收付实现制；已开票未付款挂应付，次月付款平账，不实现权责发生制。

## 安装与运行

```bash
git clone <repo-url> financebot && cd financebot
node scripts/cli.js --help
npm test
```

无需 `npm install`（核心只用 Node 内置模块）。

## 快速开始

```bash
# 建账（含应付挂账/平账、幂等防重）
node scripts/cli.js build --name "示例公司" --tax-no "91440300MADEMO1234" \
  --invoices docs/sample-invoices.json --bankflows docs/sample-bankflows.json \
  -o ledger.json --preview

# 报表（月/季/年）
node scripts/cli.js report ledger.json --period 2026-08 --scope month --format text

# 自检
node scripts/cli.js selfcheck ledger.json --period 2026-08

# 汇算扣除限额
node scripts/cli.js tax-adjust ledger.json --year 2026

# 申报数据准备（不出结论）
node scripts/cli.js tax-prepare ledger.json --year 2026 --quarter 3
```

## P1 命令

```bash
# CSV 解析（保留批次与原始行号）
node scripts/cli.js parse-csv --kind bankflows --file bank.csv --batch-id 1 -o parsed.json

# 发票二次确认
node scripts/cli.js tune-invoices ledger.json --list --period 2026-04
node scripts/cli.js tune-invoices ledger.json --number 发票号 --category 560205
node scripts/cli.js tune-invoices ledger.json --number 发票号 --employee 张三

# 批次管理
node scripts/cli.js list-batches ledger.json
node scripts/cli.js delete-batch ledger.json --id 1
```

## 库调用

```js
const { autoPost, computeReports, selfCheck, taxAdjust, reconcile, taxPrepare } = require('financebot');
const { CODES } = require('financebot/errors');
```

JSON Schema：`docs/schema/{ledger,voucher,invoice,bankflow}.schema.json`。

## 版本与发布门禁

```bash
npm test
npm run version-check
npm run pack-check
```

## 数据单位

| 数据 | 单位 | 方向 |
|---|---|---|
| 凭证 entries[].debit/credit | 元（字符串） | 借方/贷方各自为正 |
| 发票 amountCents/taxCents/totalCents | 分（整数） | 价税合计 = 金额 + 税额 |
| 流水 amountCents | 分（整数） | direction = in/out |
| 期初 opening.balances | 分（整数） | 正借负贷 |

详见 `docs/data-contract.md`。

## 许可

MIT（见 LICENSE）。第三方依赖：无。
