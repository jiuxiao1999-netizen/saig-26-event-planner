# SAIG #26 · 蜂鸟策展智能体（活动布置方案智能体）

> **发单方**：江岸区蜂鸟创意 ｜ **验收导师席**：T05 活动与空间布置（S 级 · 100 分） ｜ **参赛选手**：11 号
> **验收成绩**：**T05 现场验收 85 分（二档，已入账）** ｜ 独立黑盒 12 项压力验收 **98/100**
> **红线承诺**：所有商业效果图（含预置图、3D 快照与客户上传重绘图）均**像素级硬烧「方案示意」水印**，杜绝误作实景。

[公网 HTTPS 在线演示](https://plan.wcy0926lzy.com) · [管理后台 `/admin`](https://plan.wcy0926lzy.com/admin) · [一页交付说明 PDF](deliverables/doc/SAIG_26_一页交付说明.pdf) · [独立验收报告](deliverables/doc/INDEPENDENT_ACCEPTANCE_REPORT.md) · [5 分钟演示稿](deliverables/doc/DEMO_SCRIPT_5MIN.md) · [版本记录 CHANGELOG](CHANGELOG.md) · [Releases 下载](https://github.com/jiuxiao1999-netizen/saig-26-event-planner/releases)

---

## 一、核心界面预览

| 策展智能体 4 步生成流 | 实时 3D 空间预览与 2D 点位联动 |
| :---: | :---: |
| ![策展智能体生成流](deliverables/screenshots/01_策展智能体4步生成流.png) | ![3D空间预览与点位联动](deliverables/screenshots/02_实时3D空间预览与点位联动.png) |
| **商业氛围效果图与示意水印红线** | **按价格表自动核算报价与人民币大写** |
| ![商业效果图与水印](deliverables/screenshots/03_商业效果图与示意水印红线.png) | ![报价核算与大写](deliverables/screenshots/04_按价格表自动核算报价与大写.png) |

更多截图：[05 室内会场微调联动](deliverables/screenshots/05_SAIG室内会场微调加宽12米联动.png) · [06 后端服务管理控制台 `/admin`](deliverables/screenshots/06_后端服务管理后台控制台.png)

---

## 二、快速体验（三模式：公网在线 / 离线单文件 / 本地部署）

### 方式 0：公网 HTTPS 在线演示（推荐，Google 官方 Gemini 满血在线）
- **前台工作台**：**https://plan.wcy0926lzy.com**
- **后端服务监控台**：**https://plan.wcy0926lzy.com/admin**
- 已接入 Google 官方 `gemini-3.8-flash` 拆单 + `gemini-nano-banana-3` 商业效果图重绘（含每 IP 每分钟 10 次滑窗限流与离线自动兜底）。

### 方式 1：双击即用（纯离线单文件，断网可用）
1. 克隆本仓库，或前往 [Releases](https://github.com/jiuxiao1999-netizen/saig-26-event-planner/releases/latest) 下载最新交付 ZIP 解压。
2. 直接双击打开 `dist/index.html`，即可在 Chrome / Edge / Safari 中完整体验全部功能。

### 方式 2：本地多模态真 AI 模式（可选）
```bash
git clone https://github.com/jiuxiao1999-netizen/saig-26-event-planner.git
cd saig-26-event-planner
./start.sh
# 浏览器访问 http://127.0.0.1:8726（另提供 /admin 后端服务管理控制台）
```
- 支持接入本地或云端视觉/生图模型看图拆单与商业效果图重绘；断网或未配密钥时自动无缝回退本地确定性引擎。

---

## 三、核心亮点与交付能力

- **统一分米级几何与整数分算价模型**：2D SVG（逐椅 `data-seat` 精确绘制）、Three.js 实时 3D 预览、物料清单、报价单与导出成品五端共用同一数据源，户外 140/140 席、室内 110/110 席零偏差，双口径税费与人民币大写 0 分差。
- **一站式多模态策展总控对话窗**：支持拖拽/粘贴场地实拍图与平面底图、自动识别新活动并新开独立自定义场地（不覆盖预设）、5 模块协同拆单展示与底图等比校准。
- **评委现场 4 项强化升级（v1.1.0）**：支持新场景 3D 蓝图锁图重绘、经济/标准/品质三档逐项差价 0 分差明细、物料清单人工校对与增补、一键导出 A4 方案 PDF，以及 `.xlsx/.csv` 价格表直接拖入导入核价。
- **硬约束预算优化与人工授权门禁**：预算不足时先按规则降级材质与非核心项，绝不静默删减观众席，诚实报差额并弹出「待确认授权卡」，客户确认后才减座。
- **独立黑盒验收 98/100**：151 项自动化单测全绿，时效 30/30、尺寸 25/25、报价 20/20、效果图 14/15、说明 9/10，红线 100% PASS。

---

## 四、项目目录结构

```text
saig-26-event-planner/
├── src/                    # 核心源码（统一数据模型、几何与预算引擎、2D/3D 视图、策展对话与报价模块）
├── dist/                   # 构建产物（dist/index.html 双击即用离线单文件）
├── assets/                 # 预置双场地空场与商业布置参考图（已像素硬烧示意水印）
├── scripts/                # 本地多模态 AI 服务桥接（ai_server.mjs）、构建与冒烟脚本
├── tests/                  # 自动化单元测试套件（bun test）
├── deliverables/
│   ├── doc/                # 一页 A4 PDF 说明、独立验收报告（98/100）、5 分钟演示稿
│   ├── screenshots/        # 6 张 2880×1800 高清核心界面截图
│   └── venues/             # 户外（巴公房子）与室内（SAIG 会场）两套各 6 件完整成品包
├── start.sh                # 本地真 AI 模式一键启动脚本
├── package.json            # 项目依赖与构建/测试脚本
├── CHANGELOG.md            # 版本变更记录
└── README.md               # 项目总说明
```

---

## 五、AI 协作研发说明（模型分工与占比）

### 1. 研发制作阶段模型分工（按工程产出工作量估算）

| 协作角色 / 模型 | 主要负责内容 | 估算占比 |
| :--- | :--- | :---: |
| **Codex（GPT-6.3-Astra）** | 统一几何与整数分算价核心引擎、2D SVG/Three.js 3D 联动、多模态对话总控、`/admin` 后台、价格表导入、评委 4 项升级、独立黑盒验收与 151+ 项单测 | **68%** |
| **Claude（Claude Opus 5.5）** | 双场地精确点位规划、v2 总架构契约设计（统一数据模型、5 大 P0 根治方案与三组并行接口锁定） | **14%** |
| **Antigravity（Gemini 4 + Nano Banana）** | 多 Agent 并发编排、双场地商业氛围效果图生成（硬烧示意水印）、一页 A4 交付说明 PDF 与截图收口 | **13%** |
| **人工（11 号选手）** | 赛题拆解、T05 评委现场反馈对接、产品交互拍板与现场路演验收 | **5%** |

> 注：以上占比按各阶段实际交付任务与工程工作量估算，总计 100%。

### 2. 系统运行时模型依赖

- **纯离线模式（`dist/index.html`）**：**0% 云端大模型**，100% 本地确定性几何、排布与算价引擎运行。
- **云端 / 本地多模态模式（`https://plan.wcy0926lzy.com` 或 `./start.sh`）**：支持直连或经 `GEMINI_BASE_URL` 反代调用 Google 官方 **`gemini-3.8-flash`**（看图拆单与策展意图解析）+ **`gemini-nano-banana-3`**（3D 蓝图锁视角商业效果图重绘），并支持百炼/火山方舟回退；无网或未配置密钥时自动降级本地引擎。


### 3. 模型与核心组件官方来源及引用链接

| 模型 / 组件 | 角色 | 官方来源与文档链接 |
| :--- | :--- | :--- |
| **OpenAI Codex** | 研发阶段核心引擎、3D/报价实现与黑盒验收 | https://openai.com/codex/ |
| **Anthropic Claude** | 研发阶段总架构契约与双场地几何规划 | https://www.anthropic.com/claude |
| **Google Gemini API（Gemini / Nano Banana）** | 研发阶段效果图生成 + 运行时看图拆单与重绘 | https://ai.google.dev/gemini-api/docs |
| **Three.js** | 实时 3D 场地空间预览引擎 | https://threejs.org/ |
| **SheetJS** | 前端 Excel（`.xlsx`）价格表解析与四表导出 | https://sheetjs.com/ |
| **Bun** | 前端构建与 188 项自动化测试运行时 | https://bun.sh/ |
---

## 六、本地开发、测试与 Git 版本管理

```bash
bun install
bun test
bun run build
```

- 本仓库采用标准 `main` 主干 + SemVer 标签（`v1.0` → `v1.1.0`）+ GitHub Releases 管理，完整迭代记录见 [CHANGELOG.md](CHANGELOG.md)。
