# Contributing

1. 所有改动必须有测试；`npm test` 全绿才提 PR。
2. 财税规则改动必须同时更新 `docs/tax-rules.md` 与法规出处。
3. 禁止引入运行时依赖；核心仅用 Node 内置模块。
4. 提交信息格式：`feat(scope): summary` / `fix(scope): summary`。
5. 边界：不得实现税务结论、代填申报、权责发生制开关。
