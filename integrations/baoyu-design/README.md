# Open Artifacts（原 Baoyu Design Plugins）for DeepSeek Harness

本目录跟踪并维护 [openartifactsai/open-artifacts](https://github.com/openartifactsai/open-artifacts)（原 [JimLiu/baoyu-design](https://github.com/JimLiu/baoyu-design)）官方提供的 DeepSeek Harness 统一插件 **`dsh-open-artifacts`**。

> **架构演进说明**：上游已将早期的 4 个独立插件（`dsh-claude-slides`、`dsh-claude-design`、`dsh-claude-design-system`、`dsh-claude-dashboard`）合并重构为统一的 **`dsh-open-artifacts`** 插件（`0.23.0+`），覆盖 **9 种 Artifact 类型**，并原生支持 DSH 工具、右侧边栏自动内嵌展示（`host.open`）、侧边栏作品库与页面评论唤醒会话，不再需要将庞大的编译产物/WASM 直接打进本仓库。

---

## 支持的 9 种 Artifact 类型

| 类型 | 说明 | 主要导出能力 |
| :--- | :--- | :--- |
| **Slides** | 16:9 / 4:3 幻灯片演示文稿（大纲、演讲备注、放映模式） | PDF、PPTX、HTML、PNG |
| **Design** | 无限画布多画板 UI 原型（`.dc.html`），支持元素批注与微调 | PNG、JPEG、PDF、HTML |
| **Design System** | 品牌规范与 Design Tokens、字号排印、组件预览 | — |
| **Whiteboard** | 无限白板（便签、图形、连线、涂鸦、表格、计时器） | PNG、GIF、MP4 |
| **Sheets** | 多表电子表格（公式引擎、筛选、条件格式、图表） | XLSX、CSV |
| **Data** | 数据驱动看板与报告（原 Dashboard，带 Sources 溯源面板） | PDF、HTML、JSON |
| **Docs** | 多标签活文档（修订建议、批注、版本历史，支持导入 Word/PDF/MD） | Markdown、Word、PDF、HTML |
| **Motion** | 短动画影片（HTML/CSS/JS 时间轴、配音字幕、帧级批注） | MP4、GIF、HTML、ZIP |
| **Page** | 自由交互式 HTML 页面 / 小工具 / 可视化说明页 | — |

---

## 同步与一键安装 / 迁移

版本元数据记录在 [`upstream.json`](./upstream.json)，由 [`sync.mjs`](./sync.mjs) 维护：

```bash
# 1. 检查 npm 上游是否有新版本
npm run sync:baoyu:check

# 2. 更新 upstream.json 到最新正式版
npm run sync:baoyu

# 3. 同步并一键安装至本地 DSH web profile（会自动卸载旧的 dsh-claude-* 插件）
npm run install:baoyu
```

> **自动保活**：[`.github/workflows/sync-baoyu-plugins.yml`](../../.github/workflows/sync-baoyu-plugins.yml) 每周一 03:27 UTC（北京时间 11:27）自动检查 npm 最新版本并更新 `upstream.json`。此外 `dsh-open-artifacts` 在 DSH 插件管理面板内也自带更新检测与一键更新。
