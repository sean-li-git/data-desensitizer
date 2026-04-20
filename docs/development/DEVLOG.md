# 数据脱敏助手 - 开发日志

## 版本索引

| 版本 | 日期 | 核心内容 |
|------|------|---------|
| v1.3 | 2026-04-20 | 修复年月和小数值列的识别问题 |
| v1.2 | 2026-04-10 | DMG安装包 + ad-hoc签名 |
| v1.1 | 2026-04-08 | 操作报告功能 |
| v1.0 | 2026-03-12 | 首个正式版本 |

---

## v1.3 — 2026-04-20

### 核心迭代内容
- 修复 `detectColumnType` 对「年-月」格式（`2025-01`、`2025/3`、`2025年1月`）的识别，增加 `^\d{4}[\-\/年]\s?\d{1,2}[月]?$` 正则，命中则走 `date-offset` 策略
- 修复小数值列被 fallback 到文本 mapping 的问题：数字占比高时，无论大小都走 `scale`，不再因为 `max <= 1000` 退出数字分支
- 调整判断顺序：先判断年月 → 再判断完整日期 → 最后判断纯数字，避免"年-月"被 `new Date()` 解析为合法日期后影响其他分支

### 技术要点
- 端到端测试（读→识别→脱敏→导出→再读→还原→对比）验证 0 差异
- `numValues` 过滤增加 `String(v).trim() !== ''` 防止空字符串被 Number() 识别为 0

### 遗留问题
- 无

---

## v1.2 — 2026-04-10

### 核心迭代内容
- 打包格式从 zip 改为 DMG，提供标准 macOS 安装体验（拖入 Applications）
- afterPack.js 中用 `codesign --force --deep --sign -` 做 ad-hoc 签名，替代原来的 `codesign --remove-signature`
- 解决通过微信/邮件/AirDrop 传输后 macOS Gatekeeper 提示"已损坏，应移到废纸篓"的问题

### 技术要点
- macOS 对网络传输文件打 `com.apple.quarantine` 扩展属性，完全去签名的 app 会被直接拦截删除
- ad-hoc 签名（`sign -`）虽不被 Apple 公证，但允许用户右键→打开绕过 Gatekeeper
- DMG 格式比 zip 更标准，自带 Applications 快捷方式引导安装
- 签名顺序：先签内部 Frameworks/Helper → 再签整个 app bundle

### 遗留问题
- 无

---

## v1.1 — 2026-04-08

### 核心迭代内容
- 脱敏和还原完成后，后端在返回结果中附带 `report` 统计信息
- 前端在结果面板中以卡片形式展示操作报告（表格样式）

### 技术要点
- `main.js` 脱敏函数和还原函数各新增报告生成逻辑，遍历 keyData 统计每列处理/跳过的单元格数
- `index.html` 新增报告渲染函数 `renderDesensitizeReport()` / `renderRestoreReport()`
- 报告 CSS 使用与现有主题一致的暗色风格

### 遗留问题
- 无

---

## v1.0 — 2026-03-12

### 核心迭代内容
- 完整的 Excel 数据脱敏与还原流程
- 自动列类型识别引擎
- 8 种脱敏策略实现
- 密钥文件管理（导出 JSON / Excel 映射表）
- 基准密钥复用机制
- macOS 打包与 Gatekeeper 处理

### 技术卡点
- Electron 打包后 EPIPE 错误 → 通过 shell 包装器和 stdout 重定向解决
- macOS Gatekeeper 拦截未签名应用 → afterPack.js 中移除所有代码签名
- ExcelJS 公式单元格处理 → 读取时记录公式，导出时写回

### 遗留问题
- 无
