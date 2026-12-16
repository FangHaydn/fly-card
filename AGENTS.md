# fly-card — 项目说明（Agent 必读）

本文件是本项目的开发总纲。任何 agent 在动手前必须先读完本文件与
`docs/PLAN.md`，并严格按 `docs/PLAN.md` 的阶段顺序推进。

## 1. 项目定位

fly-card 是一个**油猴脚本**（Tampermonkey Userscript），用于把 X.com 的帖子
（含回复、同帖多图）按页面**原始 DOM 外观**渲染成图片，支持多选拼接与导出。

核心价值：读者拿到的是一张"和页面上看到的一样"的图 —— 头像、认证标、
操作栏图标、相对位置、文字换行都保持原样，而不是重新设计的卡片。

后续扩展站点：微博、小红书、Instagram。扩展必须通过**站点适配器**实现，
不得在核心逻辑里写站点判断。

## 2. 硬性产品约束（不可协商）

以下条目由老板确认，任何实现都不得偏离。若技术上无法满足，**停下来报告**，
不要自行降低标准或改成别的形态。

| 编号 | 约束 | 说明 |
| --- | --- | --- |
| C1 | 目标浏览器 | Chrome / Edge 优先。Safari 不作为验收目标，不为其做特殊兼容。 |
| C2 | 圆角 | **不做圆角**。导出图四角为直角，卡片容器不加 `border-radius`。 |
| C3 | 背景与主题 | 背景不再固定纯黑，随导出主题输出：默认「跟随网站」（当前网站深色→`#000000`，浅色→`#ffffff`），可在设置面板与预览弹窗切换「跟随网站 / 浅色 / 深色 / 跟随系统」；跨主题时文字、背景、边框等配色必须双向映射。圆角（C2）、无水印（C4）等约束不变。 |
| C4 | 水印/链接 | **不加**任何水印、来源链接、二维码、脚本署名。 |
| C5 | 默认宽度 | 默认宽度**按站点给出**，与该站点网页帖子宽度一致；X.com 默认 **600px**。用户可在设置中手动输入任意数值（建议范围 480–1600）。 |
| C6 | 跨站 | **不支持**跨站拼接。一次导出只包含同一站点的帖子。 |
| C7 | 形态 | 只做油猴脚本，**不做浏览器扩展**。 |
| C8 | 不影响原界面 | 不得修改 X 的任何 DOM 节点或全局样式；UI 全部注入 Shadow DOM。 |

## 3. 技术方案

### 3.1 渲染路线

**主路线**：克隆 DOM → 内联 computed style / 字体 / 图片 → 序列化为 SVG
`foreignObject` → 绘制到 `Canvas` → 合成 → 导出 PNG。

理由：油猴脚本没有截屏权限，只能让浏览器自己重新排版渲染，这样才能保留
图标控件与位置。

**降级路线**：`html2canvas` 作为兜底（对 `oklch` / `color-mix` /
`backdrop-filter` 支持差，仅在主路线失败时启用）。

### 3.2 分层架构

```
src/adapters/   站点适配器：x-com（后续 weibo / xiaohongshu / instagram）
src/core/       选择器、捕获管线、合成器、资源内联、主题处理
src/ui/         悬浮工具条、预览弹窗、设置面板（全部 Shadow DOM）
src/shared/     类型定义与工具函数
scripts/        build.mjs（esbuild 打包为单文件 userscript）
```

适配器接口（必须先定义此类型，再实现 X）：

```ts
interface SiteAdapter {
  id: 'x' | 'weibo' | 'xiaohongshu' | 'instagram';
  match(url: URL): boolean;
  defaultWidth: number;
  isPostRoot(el: Element): boolean;
  getPostId(root: Element): string | null;
  collectMeta(root: Element): PostMeta;
  getMedia(root: Element): MediaItem[];
  sanitizeClone(clone: Node): void;
}
```

`defaultWidth` 是该站点的默认输出宽度，必须与其网页帖子宽度一致；X.com
适配器取 `600`。用户手动修改后，以用户值为准并持久化。

### 3.3 捕获管线要点

1. **选中即渲染**：勾选瞬间克隆并渲染成 canvas 缓存，避免 X 虚拟列表回收
   DOM 节点导致引用失效。
2. **离屏暂存区**：克隆体放入 `position:fixed; left:-99999px` 容器，宽度固定为
   输出宽度，使多帖拼接时排版一致。
3. **资源强制加载**：`await document.fonts.ready`、`img.decode()`，`loading=lazy`
   改为 eager；X 图片 URL 的 `name=small` 可升级为 `name=large`。
4. **样式内联**：逐节点读取 computed style 写回行内；`::before/::after` 伪元素
   图标转成真实节点（X 的操作栏图标依赖此步骤）。
5. **资源内联**：图片、背景图、Web 字体转 data URL。`pbs.twimg.com` 的 CORS
   是 **M0 必须验证的风险项**，失败则改用 `fetch` + `GM_xmlhttpRequest` 或
   canvas 中转，并记录结论。
6. **视频降级**：`video` 抽当前帧或用封面图替代；`iframe`/`canvas` 替换为
   静态快照。用"隐藏"而非"删除"，保住布局。
7. **倍率**：默认 `devicePixelRatio`，导出按倍率放大，保证清晰度。

### 3.4 导出样式规范

- 画布背景：随导出主题输出（深色 `#000000`、浅色 `#ffffff`），默认跟随网站；支持跟随网站 / 浅色 / 深色 / 跟随系统
- 内容区：单列纵向排列，项间距默认 `16px`（可调）
- 多帖拼接在相邻帖子项间距中央绘制默认 `2px` 灰色分割线（随导出倍率放大）；单帖不加；保留项间距设置
- 不加标题、不加来源
- 四角直角，卡片无边框、无阴影
- 输出格式 PNG（可选 JPEG 质量 0.92）

### 3.5 交互设计

- **选择模式**：开启后 `pointermove` 命中 `article[data-testid="tweet"]`，
  覆盖层画高亮框与序号角标；点击切换选中。
- **拦截而不破坏**：选择模式用 capture 阶段拦截点击，防止 X 跳转详情页；
  关闭模式后原生行为完全恢复。
- **回复选择**：详情页回复同样可勾选，按勾选顺序拼接。
- **同帖多图**：预览面板列出该帖媒体缩略图，可只勾选其中几张。
- **预览**：全屏弹窗展示合成结果，支持缩放、删除、拖拽排序、改宽度或主题后重渲染。
- **悬浮工具条**：右下角常驻，显示已选数量、预览、导出、设置、关闭。

### 3.6 不影响原界面的保证

- 所有 UI 注入 Shadow DOM，`:host { all: initial }`，容器
  `position:fixed; z-index:2147483647; pointer-events:none`，仅交互子元素开启事件。
- 不写任何全局 CSS，不修改 X 的任何 DOM，全程只读 + `cloneNode`。
- SPA 路由切换时轮询 URL 并清理引用；选择模式关闭即停止所有 `pointermove`
  监听，空闲零开销。

## 4. 代码规范

- 语言：TypeScript（严格模式），打包为单文件 IIFE。
- 构建：`esbuild`，产物 `dist/fly-card.user.js`。
- 元数据头：`@grant none`（需页面上下文读取 CSSOM 与 `document.fonts`）、
  `@match https://x.com/*`、`@match https://twitter.com/*`、
  `@run-at document-idle`。
- 提交前必须通过 `npm run typecheck` 与 `npm run build`。
- 版本更新提交必须在提交信息标题中明确写出版本号（如
  `fix: 修复导出问题（0.1.4）`），未标注版本号不得提交版本更新。
- 命名：文件 kebab-case，类型/接口 PascalCase，函数 camelCase。
- 不引入 UI 框架，UI 用原生 DOM + Shadow DOM 手写。
- 不加与任务无关的注释；注释只写"为什么"，不写"是什么"。

## 5. 协作规则

1. 每完成一个阶段，必须更新 `docs/PLAN.md` 中的状态与完成记录，并在
   `docs/PLAN.md` 末尾的“变更记录”追加一行。
2. 未完成的阶段不得标记为完成；阶段内允许拆出更小的任务项，但不得跳阶段。
3. 遇到硬性约束无法满足时，停止实现并在最终回复中说明原因与备选方案。
4. 不要修改与本阶段目标无关的文件；不要顺手重构。
5. 不要 `git commit`，除非老板明确要求。
6. 回答老板时使用“老板”称呼。
7. **子 Agent 执行规则**：每个阶段由主 Agent 通过 `collaboration.spawn_agent`
   派发给子 Agent 完成。派发时必须使用 `model` 指定为 `flash-group`，
   `reasoning_effort` 指定为 `high`，`fork_turns` 指定为 `none`，
   并在任务说明中要求子 Agent 先读 `AGENTS.md` 与 `docs/PLAN.md`。
   子 Agent 完成后由主 Agent 校验结果、更新文档，再派发下一阶段。

## 6. 参考文档

- `docs/PLAN.md` — 需求目标、阶段目标、完成情况、变更记录
