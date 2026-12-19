# Changelog

All notable changes to **SAIG #26 · 蜂鸟策展智能体** are documented in this file.

## [v1.3.1] - 2026-12-19
### Improved
- **暗色模式全页签深度精修**：修复 7 个页签、左侧策展总控栏、2D 平面图与 `/admin` 管理台暗色对比度与白块问题（深色 74 控件最低对比度 5.31:1、浅色 4.73:1）。
- **实时 3D 交互升级**：优化鼠标拖动环视手感，支持平滑恢复至与商业效果图一致的正南主机位。

## [v1.3.0] - 2026-12-19
### Added
- **明暗主题切换**：新增浅色 / 深色主题一键切换按钮与 `localStorage` 偏好持久化，适配电脑端与手机端并严守页面 CSP 策略。
- **README 模型来源与引用链接**：补全研发阶段与运行阶段全部 AI 模型及核心开源组件的官方来源链接。

## [v1.2.0] - 2026-12-19
### Added
- 正式上线公网 HTTPS 二级域名 `https://plan.wcy0926lzy.com` 与管理后台 `/admin`。
- 同步升级云端就绪后端（`scripts/ai_config.mjs` / `ai_providers.mjs` / `ai_server.mjs`）：原生支持 Google 官方 `gemini-3.8-flash` + `gemini-nano-banana-3`、自定义 `GEMINI_BASE_URL` 反代、`PUBLIC_HOST` 同源保护、每 IP 滑窗 429 限流与按需懒加载 Playwright，并新增 `.env.example` 模板。

## [v1.1.0] - 2026-12-19
### Added & Improved
- **T05 评委现场 4 项升级**（`5a2e871`）：新场景 3D 蓝图锁图生图、经济/标准/品质三档逐项差价 0 分差明细、物料清单人工校对与增补、一键导出 A4 方案 PDF。
- **后端服务管理控制台**（`e1efd9e`）：新增真实 `/admin` 管理页（节点状态、模型路由、安全守卫与 API 日志）及对应高清截图。
- **价格表直传核价**（`f684e0e`）：聊天框与报价单支持直接上传/拖入 `.xlsx` / `.csv` 价格表一键导入核价。
- **文档与版本管理规范化**：升级 `README.md`（嵌入 4 张核心截图、目录树导航与 AI 协作模型分工占比），新增 `CHANGELOG.md`，补齐 `v1.1.0` SemVer 标签与最新 Release 交付包。

## [v1.0] - 2026-12-18
### Added
- 初始公开交付版（`6fbf52c`）：统一分米级几何与整数分算价模型、2D 精确点位图 + Three.js 实时 3D + 示意水印商业效果图、两套完整场地成品包、1 页 A4 PDF、5 张高清截图及独立黑盒验收报告（98/100）。
