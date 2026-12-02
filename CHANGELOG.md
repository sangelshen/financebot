## 0.2.0 (2026-12-02)
- 新增 parse-xlsx.js：纯 Node OOXML 解析，语义表头识别、批次与原始行号
- 新增 parse-pdf.js：随包 pdf.js 提取数电票/区块链票要素，缺失进待核对（退出码 2）

# Changelog

## 0.1.8 (2026-12-01)
- P0-01 应付挂账/跨月平账/部分平账；新增 `--no-ap`、`--ap-opening`、`apLink`
- P0-02 幂等防重；新增 `--force-post`、`--mode replace --force`、需人工核对清单
- P0-03 现金流期间作用域库级修复；新增 `yearOverrides` 支持
- P0-04 开源基建：MIT LICENSE、README、CI、数据契约、版本门禁
- P1-01 发票二次确认：`--list`、员工名册校验、已入账禁改科目
- P1-02 批次留痕：`parse-csv`、`list-batches`、`delete-batch`、原始行号
- P1-03 申报数据准备：九项风险提示、Markdown 清单、规则版本文件
- P1-04 库契约：exports、JSON Schema、错误码表、独立测试文件
- 补齐法定报表行次模板：资产负债表 58 行 / 利润表 32 行 / 现金流量表 25 行
