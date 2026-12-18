# 蜂鸟策展智能体 · SAIG #26 活动布置方案智能体（v2 终极交付版）

面向江岸区蜂鸟创意的活动策划与布置全流程智能体：从一句话需求或客户实拍图/平面底图出发，一站式生成 **2D 精确比例尺点位图 + Three.js 实时 3D 空间预览 + 商业氛围效果图（像素硬烧「方案示意」水印）+ 10 章策展方案书 + 经济/标准/品质三档报价 + 四表 Excel 报价单与可追溯成品包**。

## 快速体验（双模式）

1. **双击即用（纯离线单文件，断网可用）**：
   下载本仓库或前往 [Releases](https://github.com/jiuxiao1999-netizen/saig-26-event-planner/releases/latest) 下载 `SAIG_26_fengniao_event_planner_v1.0.zip` 解压，直接双击 `dist/index.html` 即可在 Chrome / Edge / Safari 完整运行。
2. **本地多模态真 AI 模式（可选）**：
   ```bash
   ./start.sh
   # 浏览器访问 http://127.0.0.1:8726（支持接入本机 agy Gemini 4 看图拆单 + Nano Banana 实时重绘商业效果图，断网自动回退本地引擎）
   ```

## 核心亮点

- **统一分米级几何与整数分算价模型**：2D SVG（逐椅 `data-seat` 绘制）、Three.js 实时 3D、物料清单、报价单、导出成品五端共用同一数据源，实测户外 140/140 席、室内 110/110 席零偏差，双口径税费与人民币大写 0 分差。
- **一站式多模态策展总控对话窗**：支持拖拽/粘贴/上传场地实拍图与平面底图、自动识别新活动并独立新开空白自定义场地（不覆盖预设）、5 模块协同拆单卡片展示与底图等比校准。
- **硬约束预算优化与人工授权门禁**：预算不足时先按规则降级材质与非核心项，绝不静默删减观众席，诚实报差额并弹出「待确认授权卡」，客户授权后才减座。
- **商业级视觉与合规红线**：预置双场地 4 张空场/布置商业图 1:1 锁视角对齐 2D/3D 布局，全量预置图、3D 快照与客户上传图均像素硬烧「示意」水印，零真人大头照。
- **双场地完整成品包 + 独立黑盒验收 98/100**：147 项自动化单测全绿，独立黑盒 12 项压力验收 **98/100（时效 30/30、尺寸 25/25、报价 20/20、效果图 14/15、说明 9/10，红线 PASS）**。

## 交付文件导航

- 可运行离线单文件：`dist/index.html`
- 本地真 AI 启动入口：`start.sh` / `scripts/ai_server.mjs`
- 一页交付说明（严格 1 页 A4 PDF）：`deliverables/doc/SAIG_26_一页交付说明.pdf`
- 独立黑盒验收报告（98/100）：`deliverables/doc/INDEPENDENT_ACCEPTANCE_REPORT.md`
- 5 分钟路演脚本：`deliverables/doc/DEMO_SCRIPT_5MIN.md`
- 5 张 2880×1800 高清截图：`deliverables/screenshots/`
- 两套场地各 6 件完整成品包：`deliverables/venues/venue-1-outdoor/`、`deliverables/venues/venue-2-indoor/`
