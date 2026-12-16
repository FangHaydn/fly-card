# fly-card — 需求目标与阶段计划

> 本文件是项目的进度事实来源。每完成一个阶段，必须更新对应状态，并在文末
> “变更记录”追加一行。

## 1. 需求目标

### 1.1 产品目标

一个油猴脚本，在 X.com 上把帖子（含回复、同帖多图）按页面原始 DOM 外观
渲染成图片，支持多选拼接、预览、导出，且不影响原界面。

### 1.2 功能范围

| 编号 | 功能 | 优先级 |
| --- | --- | --- |
| F1 | 选择模式：悬停高亮 + 点击多选帖子 | P0 |
| F2 | 回复选择：详情页内勾选回复并拼接 | P0 |
| F3 | 同帖多图：只勾选其中几张图 | P0 |
| F4 | 预览：全屏预览合成结果 | P0 |
| F5 | 导出：PNG 下载 | P0 |
| F6 | 设置：输出宽度（默认 600px，可调） | P0 |
| F7 | 设置：项间距 | P2 |
| F8 | 设置：导出倍率 | P2 |
| F9 | 跨站拼接 | 不做（约束 C6） |
| F10 | 浏览器扩展 | 不做（约束 C7） |
| F11 | 多站点适配（微博 / 小红书 / Instagram） | P2，后续阶段 |
| F12 | 主题：跟随网站（默认）/ 浅色 / 深色 / 跟随系统，设置与预览可切换 | P0 |
| F13 | 多帖拼接分割线：项间距中央 2px 灰色分割线 | P1 |

### 1.3 非目标

- 不做图片编辑（裁剪、涂鸦、打码）。
- 不做圆角、水印、来源链接。
- 不追求与屏幕像素 100% 一致，追求 **DOM 结构与外观一致**。

### 1.4 验收标准

1. X.com 时间线与详情页开启选择模式后，能稳定选中帖子，不触发跳转。
2. 导出图背景与配色随所选主题输出（默认跟随网站）、直角、无水印；多帖拼接在项间距中央有 2px 灰色分割线；帖子元素的位置、图标、文字换行与页面一致。
3. 默认宽度 600px，修改数值后重新导出生效。
4. 脚本关闭后 X 的原生行为完全恢复，页面无残留 UI。
5. Chrome / Edge 下可安装、可使用、无报错。

## 2. 阶段计划与完成情况

### 状态说明

| 状态 | 含义 |
| --- | --- |
| 未开始 | 尚未动手 |
| 进行中 | 当前正在推进 |
| 已完成 | 已自测通过并更新本文档 |

### 总览

| 阶段 | 内容 | 状态 | 完成记录 |
| --- | --- | --- | --- |
| M0 | 技术验证（CORS、字体、伪元素、暗色） | 进行中 | 2026-12-15 产出 docs/PROBES.md（静态调研）；待 Chrome 实测 |
| M1 | 框架 + X 适配器 + 选择模式 + 单帖导出 | 进行中 | 2026-12-15 代码与构建完成，Chromium 本地 X DOM/CSS 自测通过；M1-T8 真实时间线/详情页 + Tampermonkey 待实测 |
| M2 | 多选拼接 + 回复选择 + 预览弹窗 | 进行中 | 2026-12-15 代码与构建完成，Chromium 本地 X DOM/CSS 自测通过；真实登录态详情页 + Chrome/Edge Tampermonkey 待实测 |
| M3 | 同帖多图筛选 + 设置项 + 稳定性 | 进行中 | 2026-12-15 代码与构建完成，Chromium 本地真实 X CSS/DOM 自测通过；真实登录态多图/视频/SPA 路由与 Chrome/Edge Tampermonkey 待实测 |
| M4 | 多站点适配（微博 / 小红书 / Instagram） | 进行中 | 2026-12-15 适配器注册、站点自动识别、站点设置隔离与三家适配器代码/构建完成；本地 Chromium 夹具与目标域名挂载自测通过；真实登录态 DOM/宽度/媒体 CORS 待实测 |
| M5 | 移动端 Edge 适配（Android） | 进行中 | 2026-12-15 代码与构建完成；Microsoft Edge 159（Chromium）设备模拟 390×844 touch 回归 50 项断言通过；移动端默认 2× 导出倍率修复通过；Android Edge + Tampermonkey 真机回归待完成 |
| M6 | 主题适配（跟随网站/浅色/深色/跟随系统）+ 多帖 2px 灰色分割线 | 已完成 | 2026-12-16 代码与构建完成；无头 Chrome 42 项端到端断言与 16 项通用颜色映射断言通过；typecheck/build 通过 |

### M5 移动端 Edge 适配（Android）

**目标**：让脚本在 Android 版 Edge + Tampermonkey 上可用、易用；iOS 明确不支持。

| 任务 | 状态 | 说明 |
| --- | --- | --- |
| M5-T1 | 已完成 | 移动端检测与响应式 UI（设备模拟）：新增 `src/shared/environment.ts`，基于 `matchMedia('(pointer: coarse)')` 与 viewport ≤768px 联合判断并监听 resize / orientationchange；工具条在移动端改为底部安全区栏（`env(safe-area-inset-bottom)`）、横向换行、按钮最小触控高度 44px、可折叠为「已选数量 + 展开 + 导出」；设置面板改为全宽底部纵向面板；预览弹窗改为纵向布局，侧栏改为可切换底部抽屉；全部 UI 仍在 Shadow DOM；设置面板标注 Android Edge + Tampermonkey 实验性支持。Chromium 设备模拟通过，Android Edge 真机待测 |
| M5-T2 | 已完成 | 触控选择模式（设备模拟）：coarse pointer 下不注册 `pointermove` / `pointerleave`，复用 capture 阶段 `click` 直接命中帖子根节点切换选中；不增加 touchstart/touchend 监听，避免与合成 click 双触发；已选态显示常驻高亮框与放大序号角标；触控滑动不改变选择；桌面悬停高亮 + 点击多选行为不变，移动端与桌面端共用 SelectionStore。Chromium 设备模拟通过，Android Edge 真机待测 |
| M5-T3 | 已完成 | 移动端站点适配（设备模拟）：X / 微博 / 小红书 / Instagram 均以候选列表补充移动端根节点、作者、正文、时间、媒体与 sanitize 选择器；`SiteAdapter` 新增向后兼容可选 `defaultWidthFor(environment)`，核心读取不写站点分支。移动端默认宽度：X = 当前视口宽（clamp 320–600，依据 X 移动列全宽；**待实测确认**）；微博 = 视口宽 −20px（clamp 320–600，依据 m.weibo.cn 卡片左右约 10px 留白；**待实测确认**）；小红书 = 视口宽（clamp 320–600，依据公开 CSS `.note-image-container{width:100vw}`；**待实测确认**）；Instagram = 视口宽（clamp 320–600，依据移动 feed / 详情媒体区占满视口；**待实测确认**）。桌面端默认宽度仍为 600px。`scripts/build.mjs` 增加 `mobile.x.com`、`mobile.twitter.com`、`m.xiaohongshu.com`、`m.instagram.com` 的 `@match`。四站点移动夹具在 390px 视口下分别得到 390 / 370 / 390 / 390px 默认宽度，根节点、标题与双图捕获通过；真实登录态 DOM 与正文宽度待实测 |
| M5-T4 | 已完成 | 移动端导出与内存（设备模拟）：新增 `src/core/canvas-limits.ts`，单边 >16384px 或像素总数 >3200 万时在单帖栅格化、拼接与导出前给出可读中文提示；正常导出沿用 `a.download`（显式 1× 时模拟下载 390px PNG 并通过 IHDR 校验）；`download` 不可用时提示并提供「在新标签页打开图片」blob 兜底；最后合成与预览 canvas 在关闭、删除、清空、路由切换、导出后释放，模拟中关闭预览后 canvas 宽高归零、路由切换清理失效条目。Android Edge 真实下载与长图内存待实测 |
| M5-T5 | 进行中 | 已用 Chromium 设备模拟验证（Microsoft Edge 159 headless，390×844 DPR2 touch / coarse，四站点移动夹具 + 桌面回归 50 项断言全通过）；真实 Android Edge + Tampermonkey 四站点选择 / 预览 / 导出待真机回归 |
| M5-T6 | 已完成 | 移动端默认分辨率修复与发布：`src/core/settings.ts` 新增环境相关默认倍率，移动端新用户默认 2×、桌面保持 1×；用户已持久化的手动倍率继续优先，不被覆盖；设置面板倍率输入支持小数并更新默认值提示。`package.json` / `package-lock.json` 与构建产物统一升级到 0.1.2，构建脚本稳定写入并校验 `@version` 与 `@license MIT`。`npm run typecheck`、`npm run build` 通过；断言验证 384px 移动宽度 × 2 = 768px 输出、桌面默认 1×、已保存的 1×/2.75× 保持原值 |
| M5-T7 | 已完成 | 导出图片命名优化（全局）：`src/main.ts` 统一生成 `FLY_CARD-{YYYYMMDD-HHmmss}.png`（本地时间；JPEG 设置保持 `.jpg`），替代旧 `fly-card-{条目数}posts-{宽度}px` 命名；单帖、多帖及工具条/预览导出共用同一逻辑；`npm run typecheck`、`npm run build` 通过 |

**平台边界**

- 支持：Android 版 Edge + Tampermonkey（实验性支持，取决于 Tampermonkey 在移动端的兼容性）。
- 不支持：iOS 版 Edge（无法安装 Tampermonkey）。
- 移动端站点 DOM 与桌面版差异大，选择器必须按移动端单独维护。

**交付物**：移动端可用的 `dist/fly-card.user.js`，并在设置面板标注实验性支持。

**M5 自测记录（2026-12-15，Chromium 设备模拟，非真机结果）**

- 工程：`npm run typecheck`、`npm run build` 通过；`dist/fly-card.user.js` 已更新（219.9kb），元数据包含 `mobile.x.com`、`mobile.twitter.com`、`m.xiaohongshu.com`、`m.instagram.com` 等移动站点 `@match`。
- 模拟环境：Microsoft Edge 159（Chromium 内核）headless；移动端使用 390×844、DPR 2、`mobile: true`、touch / coarse pointer 与 Android Edge UA；桌面回归使用 1440×900 鼠标。以下均为**设备模拟结果**，不等同于 Android 真机结果。
- 已用 Chromium 设备模拟验证：
  1. 移动检测与 UI：`(pointer: coarse)` + viewport 命中移动模式；工具条贴底（宽 390、底 844、`flex-wrap: wrap`）、按钮触控高度 ≥44px；折叠后只显示计数 +「展开」+「导出」，展开恢复全部按钮；设置面板为全宽底部纵向面板、输入高度 ≥44px、含实验性支持说明。
  2. 触控选择：单次触控 tap 选中并显示常驻高亮框 + 序号角标，再次 tap 取消；连续 tap 两帖显示角标 1/2；不触发页面跳转，无双触发（计数不为 0/3）；触控滑动 360px 正常滚动且不改变选择。桌面鼠标悬停 `+` 高亮与点击多选保持正常。
  3. 预览与抽屉：移动预览面板 390×844、内容纵向排列；侧栏默认隐藏为绝对定位底部抽屉，点击「条目 (2)」全宽展开并带遮罩，主预览区宽度保持 390 不被挤压；删除条目同步更新预览与工具条计数；关闭预览后预览 canvas 宽高归零。
  4. 四站点移动适配：X / 微博 / 小红书 / Instagram 移动夹具在 390px 视口下均挂载移动 UI，默认宽度分别为 390 / 370 / 390 / 390px；移动 DOM 根节点、作者标题与 2 张媒体均被正确选中、捕获并列入预览（X 夹具另含 2 帖）。
  5. 导出与内存：2 帖 390px PNG 通过 `a.download` 成功下载并通过 PNG IHDR 校验为 390px 宽；模拟 `download` 不可用时出现「当前浏览器不支持直接下载」提示与「在新标签页打开图片」按钮，点击后打开 blob URL；两篇超长帖合成长图高度约 17000px 时给出包含 16384 上限的可读 Canvas 安全上限错误，未产生半张下载文件；移除已选节点并 `pushState` 后清理 1 条失效条目。
  6. 桌面回归：1440×900 未命中移动模式；工具条保持右下紧凑布局且隐藏折叠按钮；悬停高亮、点击多选、预览右侧 280px 侧栏、移动条目按钮隐藏、600px PNG 导出均通过；全程无页面 runtime / console error。
- 分辨率修复（Node 断言）：移动 runtime 默认倍率为 2×，桌面为 1×；384px 移动默认宽度输出 768px；`localStorage` 中已保存的 1× 与 2.75× 手动倍率原样保留。
- 仍需真机验证（Android Edge + Tampermonkey）：
  1. Android Edge 安装并运行 Tampermonkey 油猴脚本、移动站点 `@match` 生效、`@grant none` 下 CSSOM / `document.fonts` / fetch 与页面 CSP 行为。
  2. 四个站点真实登录态移动版 DOM：X 移动时间线 / 详情页、m.weibo.cn 信息流 / 详情、小红书移动笔记详情 / 瀑布流、Instagram 移动 feed / dialog / Reels 的根节点、虚拟列表回收、嵌套回复 / 引用、作者正文与媒体选择器准确性。
  3. 各站点移动版实际 `computed width` 与默认宽度校准：确认 X 全宽、微博 −20px 留白、小红书 `.note-image-container` 宽度、Instagram 媒体宽度的「待实测确认」项；若偏差则调整 `defaultWidthFor` 与夹具。
  4. 真实触控手势与系统边界：tap / 滚动 / 下拉刷新 / 抽屉与工具条触摸滚动、快速连点、横竖屏切换、`env(safe-area-inset-bottom)` 手势条避让、真实 Android Edge 触控目标命中。
  5. 真实导出与资源：Android Edge 下载管理器是否落盘 PNG、文件名与格式、`download` 被忽略时的兜底行为；真实站点 CDN 图片 / 字体内联与 Canvas taint；长图接近 16384px / 3200 万像素时的内存、耗时与稳定性。
  6. 真实界面目视回归与设置持久化：底部工具条、预览抽屉、设置底部面板、序号角标对比度，以及按站点隔离的宽度 / 间距 / 倍率设置在 Android 刷新后的持久化。

### M0 技术验证

**目标**：在写业务代码前，确认主路线在 X.com 上可行，输出结论文档。

| 任务 | 状态 | 说明 |
| --- | --- | --- |
| M0-T1 | 进行中 | 已确认 `pbs.twimg.com` 反射 Origin 的 ACAO 且 X CSP 放行；待 Chrome 实测 fetch→data URL 与 Canvas 不 taint |
| M0-T2 | 进行中 | 已确认 Chirp/XVF 字体 CORS 可用；SVG-as-image 禁止外链资源，需内嵌 data URL；待实测首帧字体渲染 |
| M0-T3 | 进行中 | 当前 X 使用内联 SVG + 文档级 sprite 的 `<use>`，并非伪元素图标；伪元素需物化；待实测克隆与渲染 |
| M0-T4 | 进行中 | 暗色主题 token 通过 `data-theme=dark` 解析，computed style 可内联；浅色主题黑底冲突需验证强制暗色方案 |
| M0-T5 | 进行中 | 600px 重排需先布局后快照，避免冻结原视口 used width；待实测文字换行与媒体宽度 |

**交付物**：`docs/PROBES.md`，逐条记录“可行 / 不可行 / 替代方案”。

**通过标准**：图片与字体两条主线均有可用方案。

### M1 框架 + X 适配器 + 选择模式 + 单帖导出

| 任务 | 状态 | 说明 |
| --- | --- | --- |
| M1-T1 | 已完成 | 初始化工程：package.json、tsconfig（strict）、esbuild 构建脚本；`npm run typecheck` / `npm run build` 通过，`dist/fly-card.user.js` 元数据含 `@grant none`、`@match x.com/twitter.com`、`@run-at document-idle` |
| M1-T2 | 已完成 | `src/shared/types.ts` 定义 `SiteAdapter`（含 `defaultWidth`）、`PostMeta`、`MediaItem` 及捕获/选中/设置类型 |
| M1-T3 | 已完成 | `src/adapters/x-com.ts` 同时兼容新 XDS（`div[role="article"][data-href]`）与旧 rweb（`article[data-testid="tweet"]`），排除嵌套引用推文；Chromium 本地真实 X CSS/DOM 自测通过，真实登录态 DOM 待实测 |
| M1-T4 | 已完成 | `src/ui/` 全部注入 Shadow DOM，`:host { all: initial }`，容器 fixed / z-index 2147483647 / pointer-events none；悬浮工具条含已选数量、选择、预览、导出、设置、关闭；Chromium 自测通过 |
| M1-T5 | 已完成 | `src/core/selector.ts` 悬停高亮框与序号角标、点击切换选中、capture 阶段拦截 click/auxclick 防止跳转；关闭模式移除全部监听并恢复原生点击；Chromium 自测通过，真实 X 时间线待实测 |
| M1-T6 | 已完成 | `src/core/capture.ts` 选中即克隆缓存、目标宽度离屏先重排后快照、CORS 图片转 data URL、`@font-face` base64 内嵌、`<use>` sprite 与 defs 解析、伪元素物化、暗色 token + 浅色映射、SVG foreignObject → Canvas；Chromium 自测通过，Tampermonkey 环境待实测 |
| M1-T7 | 已完成 | `src/core/compositor.ts` 黑底、直角、默认 600px（设置可改并重渲染）、PNG 下载；Chromium 自测 600px@2x 与 480px@2x 导出通过 |
| M1-T8 | 进行中 | 已完成 Chromium 本地真实 X CSS/DOM 自测（选择/预览/导出/改宽/关闭/旧 rweb 兼容）与真实 x.com 挂载自测；真实登录态时间线 + 详情页 + Chrome/Edge Tampermonkey 待实测 |

**交付物**：`dist/fly-card.user.js` 可安装运行，X 单帖导出可用。

**M1 自测记录（2026-12-15，Chromium）**

- 工程：`npm run typecheck`、`npm run build` 通过，`dist/fly-card.user.js` 元数据正确。
- 捕获：使用真实 X CSS 与新 XDS SSR DOM 渲染，验证 CORS 图片 data URL、`@font-face` base64 内嵌、`<use>` sprite 与渐变 defs、伪元素物化、背景图/视频封面/iframe 降级、中文/Emoji/XML 转义、浅色页面强制暗色输出。
- 重排：480 / 600 / 1000px 三档宽度下文字换行与高度正确变化（225 / 185 / 125px），未冻结原视口 used width/height。
- 导出：黑底直角 PNG，600px@2x 为 1200×969，改宽 480px 后为 960×843；无告警、无 Canvas taint。
- 交互：悬停高亮与序号角标、点击多选/取消、capture 拦截不跳转、关闭选择模式后原生点击恢复、预览、设置、关闭移除 Shadow host，均通过。
- 待实测：真实登录态 X 时间线/详情页 + Chrome/Edge Tampermonkey（`@grant none` 下 fetch/CSSOM/字体与导出下载）、真实 X 视频/引用/长图场景。

### M2 多选拼接 + 回复选择 + 预览弹窗

| 任务 | 状态 | 说明 |
| --- | --- | --- |
| M2-T1 | 已完成 | `src/core/compositor.ts` 新增 `composePosts`：按选中顺序纵向拼接，纯黑 `#000000`、默认项间距 16px（随倍率放大）、无分隔线/标题/来源、直角、输出宽度等于设置值；`SelectionStore.waitForEntry` 在宽度/倍率不一致时重新捕获，合成器拒绝拉伸宽度不一致的旧 canvas；Chromium 自测 3 帖 600px 拼接高度 1359、两处间距均为 16px，通过 |
| M2-T2 | 已完成 | 详情页回复选择验证：新 XDS（`div[role="article"][data-href]`）与旧 rweb（`article[data-testid="tweet"]`）主帖/回复根节点互不冲突，嵌套引用推文点击归属外层主帖，勾选顺序即拼接顺序，capture 阶段拦截不触发跳转；Chromium 本地详情页 DOM/CSS 自测通过，真实登录态详情页待实测 |
| M2-T3 | 已完成 | `src/ui/preview-modal.ts` 升级为全屏预览：适应宽度 / 100% / 放大缩小 / Ctrl+滚轮缩放；侧栏逐条删除并重渲染；指针拖拽排序同步更新 `SelectionStore` 顺序与悬浮角标序号；Chromium 自测删除、拖拽、缩放与空态通过 |
| M2-T4 | 已完成 | 预览内“设置”复用既有设置面板（提高层级显示在弹窗之上）；改宽后对全部条目重新捕获并重排，不拉伸旧图；Chromium 自测 600→480px：高度 690→790（非等比缩放 552）、间距仍为 16px、顺序保持、设置持久化，通过 |
| M2-T5 | 已完成 | 导出拼接长图 PNG，文件名含条目数与宽度（如 `fly-card-3posts-600px.png`、`fly-card-2posts-480px.png`、`fly-card-1post-480px.png`）；单帖复用同一路径且与 M1 单帖结果一致；Chromium 自测校验 PNG Blob 尺寸、顺序与间距，真实 Chrome/Edge 下载落盘与 Tampermonkey 待实测 |

**交付物**：`dist/fly-card.user.js` 支持多选拼接、回复选择、预览与长图导出。

**M2 自测记录（2026-12-15，Chromium 无头，本地真实 X CSS/DOM）**

- 工程：`npm run typecheck`、`npm run build` 通过，`dist/fly-card.user.js` 已更新。
- 多选拼接：3 帖 600px@1x 合成 600×1359（单帖高度 387 / 652 / 287 + 2×16px），像素扫描确认顺序为勾选顺序（红→蓝→绿），两处间距均为 16px，无分隔线/标题/水印。
- 回复选择：新 XDS 详情页与旧 rweb 详情页均验证主帖 + 2 条回复可选中；点击嵌套引用推文选中外层主帖而不产生重复条目；选择模式下点击链接不跳转、不触发原生 click，关闭选择模式后原生点击恢复。
- 预览弹窗：侧栏显示顺序与标题；缩放验证适应宽度（80%）→ 100% → 125% → 100% → 适应宽度；删除中间条目后仅重渲染剩余 2 帖且间距保持 16px；拖拽把末条移到首位后，预览顺序、侧栏序号、悬浮角标与后续导出顺序全部同步。
- 改宽重渲染：600→480px 后画布宽 480，高度 690→790（等比缩放应为 552），间距仍为 16px，证明按新宽度重新捕获重排而非拉伸；X 虚拟列表移除已选 DOM 节点后改宽仍可从游离根节点重新捕获并正确拼接；设置写入 `localStorage`。
- 导出：2 帖 480px 导出 `fly-card-2posts-480px.png`（480×790，顺序绿→红，间距 16px）；1 帖 480px 导出 `fly-card-1post-480px.png`（480×427，无间距）；3 帖 600px 从工具条导出 `fly-card-3posts-600px.png`（600×1359，顺序红→绿→蓝，两处间距 16px）。无头 Chrome 未落盘下载文件，已通过拦截下载锚点并解码 PNG Blob 校验内容与文件名。
- 稳定性：全部条目删除后预览保持打开并显示空态、工具条计数归零；全流程无页面 console error。
- 待实测：真实登录态 X 时间线/详情页回复结构、真实 Chrome/Edge 下载落盘、Chrome/Edge Tampermonkey（`@grant none`）环境、超长图 Canvas 尺寸上限与内存占用。

### M3 同帖多图筛选 + 设置项 + 稳定性

| 任务 | 状态 | 说明 |
| --- | --- | --- |
| M3-T1 | 已完成 | 媒体定位采用适配器索引映射（`MediaItem.index` + `SiteAdapter.getMediaElements`），不按 URL 匹配；预览侧栏对多图帖子列出缩略图并可勾选，选择持久化在 `SelectedPost.mediaSelection`，改宽/删除/排序后保留；捕获前隐藏未选媒体（保留 DOM 节点），仅 1 张时输出单图布局、多张时沿用 X 原容器排布；全不选回退显示全部；Chromium 本地真实 X CSS/DOM 自测通过，真实登录态多图/轮播待实测 |
| M3-T2 | 已完成 | 设置面板新增项间距（0–64，默认 16）、导出倍率（1–3，默认 1）与 PNG/JPEG（JPEG 0.92），宽度沿用原输入；全部持久化到 `localStorage`，修改后触发重渲染；倍率仅放大最终像素尺寸（宽度 × 倍率），布局宽度不变；Chromium 自测 480px@1x/2x、间距 32/64、600px 重排与 JPEG 导出通过 |
| M3-T3 | 已完成 | 捕获管线统一降级：video 优先 poster，其次抽当前帧，最后原尺寸占位块（播放图标）；canvas 优先静态快照否则占位；iframe/object/embed 替换为固定尺寸占位块，避免 foreignObject 跨域失败；Chromium 自测含视频封面/无封面、iframe、canvas 帖子通过，真实 X 视频当前帧待实测 |
| M3-T4 | 已完成 | SPA 路由切换时清理 `root.isConnected === false` 的失效条目并释放 canvas（宽高置 0 + 置空引用），保留仍有效条目并提示；工具条新增「清空」按钮，预览/关闭/删除均释放画布；Chromium 用 pushState + 移除节点自测通过，真实 X SPA 路由与长时间内存占用待实测 |
| M3-T5 | 已完成 | 单条捕获失败不再中断预览/导出：侧栏与工具条显示可读错误，合成与导出跳过失败条目；资源 fetch/图片加载/SVG 栅格化增加超时与 Canvas taint 检测；实现降级钩子 `src/core/fallback.ts`（注册自定义渲染器、自动探测页面全局 `html2canvas`）与设置开关。未内置 html2canvas 依赖：体积过大且对 X 的 oklch/color-mix 支持差（见 PROBES M0-T4），待接入或按需加载后再实测；Chromium 自测强制 foreignObject 失败与 mock html2canvas 降级通过 |
| M3-T6 | 已完成 | 修复 XDS 详情页主帖无法选中：详情页主帖是裸 `<article>`（无 `role` / `data-href` / `data-testid`），新增精确的 `div[data-navigation-stop]:not([role]) > article:not([role]):not([data-testid])` 根节点候选，并保持回复与引用推文归属不冲突；公开 X 详情页实测主帖可选/取消、回复与引用归属正确、预览可生成，时间线回归通过；`npm run typecheck`、`npm run build` 通过 |

**M3 自测记录（2026-12-15，Chromium 无头，本地真实 X CSS/DOM）**

- 工程：`npm run typecheck`、`npm run build` 通过，`dist/fly-card.user.js` 已更新。
- 多图筛选（2×2 网格帖）：4 张全选为 2×2 排列（600×470）；只选蓝色单张时蓝色铺满内容宽度；选红+绿两张时保持 X 两列网格（高度 273）；选 3 张时第三张自动落到第二行左列；全部取消勾选回退为 4 张全显；改宽 600→480 后仍只保留原选择。
- 多图筛选（XDS 轮播帖）：4 张媒体均可列出勾选；只选 1 张时输出单图布局；选 2 张时保留 X 原 flex 轮播容器排布（红+蓝均出图）；删除其它帖子与拖拽排序后选择均保留。注意 XDS 轮播为横向滚动条，多选时仍遵循 X 原容器（未改造成自定义网格），真实页面多选可视范围待实测确认。
- 设置：默认宽度 600 / 间距 16 / 倍率 1×；480px、间距 32@1x 时间距 32；切 2× 后画布宽 960、间距 64、单帖高度 619→1238（仅像素放大、布局不变）；600px@2x 重排布局高度 669≠619；JPEG 导出 `fly-card-2posts-600px.jpg`（image/jpeg）；`localStorage` 持久化并在刷新后恢复。
- 媒体降级：带 poster 的 video 输出封面图；无 poster 的 video 输出原尺寸占位块并居中显示播放图标（目视确认）；iframe 输出固定尺寸占位块；canvas 输出静态快照；均未导致捕获失败。
- 异常兜底：强制 `foreignObject` 序列化失败时，工具条与预览显示可读错误（含降级不可用原因），其它帖子仍可预览与导出（跳过失败条目导出 1 帖 PNG）；注入 mock `window.html2canvas` 后同一条目自动降级渲染成功。
- 路由与清理：移除已选节点并 `pushState` 后，工具条提示“已清理 1 条失效条目，保留 1 条”，预览同步刷新为剩余条目；再移除并切路由后计数归零并提示；工具条「清空」清空条目与预览。
- 待实测：真实登录态 X 多图（网格/轮播）筛选效果、真实视频抽帧与封面、SPA 路由切换、长时间内存占用、Chrome/Edge Tampermonkey 环境，以及接入 html2canvas 后的真实降级渲染。

### M4 多站点适配

| 任务 | 状态 | 说明 |
| --- | --- | --- |
| M4-T1 | 已完成 | 新增 `src/core/registry.ts` 注册 X / Weibo / Xiaohongshu / Instagram 适配器并遍历 `adapter.match(url)` 解析；`src/main.ts` 改用 `resolveAdapter`，未匹配站点在创建 Shadow UI 前直接返回；`scripts/build.mjs` 新增微博（www / m）、小红书（www）与 Instagram（www）`@match`；`src/core/settings.ts` 改用 `fly-card:settings:<siteId>`，首次读取旧 `fly-card:settings` 时迁移到当前站点并删除旧 key，读不到则使用站点默认宽度；Chromium 夹具自测注册解析、迁移隔离、非目标站点不挂载、四站点目标域名挂载与选择拦截通过 |
| M4-T2 | 进行中 | 新增 `src/adapters/weibo.ts`，匹配 weibo.com / www / m 与 weibo.cn / www / m；`defaultWidth = 600`（依据：微博 PC 主信息流正文栏常见约 600px；游客页被 Visitor System 拦截，无法读取登录态 computed width，**待实测确认**）；根节点 / ID 使用 `[action-type="feed_list_item"]`、`[mid]` / `[data-mid]`、`div[class*="Feed"]`、`article[mid]`、`.card.m-panel.card9` 等候选并排除列表容器；作者名 / UID / 正文 / 时间与图片 / 视频 / 视频封面采用容错选择器，缺字段返回空值；sanitize 移除 hover 操作栏、评论输入、脚本与 tooltip / popover；本地 Chromium 桌面版与 m.weibo.cn 夹具通过；真实登录态 DOM、正文宽度与 CDN CORS 待实测 |
| M4-T3 | 进行中 | 新增 `src/adapters/xiaohongshu.ts`，匹配 xiaohongshu.com / www；`defaultWidth = 600`（依据：公开 CSS 中详情页交互栏为 360–440px、媒体区自适应，未发现固定正文宽度；按项目预设暂取 600，**待实测确认**）；根节点覆盖 `#noteContainer`、`.note-container`、`.note-detail`、`section.note-item` / `.note-item` 与瀑布流卡片候选；采集作者名 / 小红书号 / 标题正文 / 时间及轮播图片 / 视频封面并过滤评论区；sanitize 移除评论输入、hover 覆盖层、轮播与选择层按钮；本地 Chromium 详情页与瀑布流夹具通过；真实 DOM、正文宽度与 CDN CORS 待实测 |
| M4-T4 | 进行中 | 新增 `src/adapters/instagram.ts`，匹配 instagram.com / www；`defaultWidth = 600`（依据：公开 CSS 含 `width:600px` / `max-width:600px` 规则，详情页媒体区约 600px；真实登录态 computed width **待实测确认**）；根节点覆盖 `article[role="presentation"]`、`div[role="dialog"] article`、`main article`、`article` 及无 article 的单视频 dialog 兜底；采集作者名 / handle / 正文 / 时间及多图轮播 / 视频封面，保留 SVG 与 canvas 交由通用捕获管线处理；sanitize 移除登录引导、hover 覆盖层、轮播翻页按钮与输入框；本地 Chromium 详情页与 Reels 兜底夹具通过；真实 IG DOM、正文宽度、SVG 引用与 CDN CORS 待实测 |
| M4-T5 | 已完成 | 修复 PC 打开 `m.weibo.cn` 时头像破图、评论空白：资源抓取改为 `cache: 'no-store'`，避免 `<img>` 的非 CORS 缓存响应被后续 CORS fetch 复用；补充 `.card.m-avatar-box.lite-page-list` 评论卡根节点，避免选中落到内部 `.card-wrap` 导致内容宽度塌缩；主题检测在 `body` 透明时回退读取 `html` 背景，并补充微博浅色文字/背景/边框的黑底映射。真实公开详情页主帖+2 条评论导出 600×759、头像与评论可读，图片 CORS 成功 2/21 提升至 21/21；移动模拟 1200×1267 导出通过；`npm run typecheck`、`npm run build` 通过 |

**M4 自测记录（2026-12-15，Chromium 无头，本地夹具）**

- 工程：`npm run typecheck`、`npm run build` 通过；`dist/fly-card.user.js` 元数据包含 `x.com`、`twitter.com`、`weibo.com`、`www.weibo.com`、`m.weibo.com`、`weibo.cn`、`www.weibo.cn`、`m.weibo.cn`、`xiaohongshu.com`、`www.xiaohongshu.com`、`instagram.com`、`www.instagram.com` 的 `@match`。
- 注册解析：16 条 URL 用例覆盖 X / Weibo / Xiaohongshu / Instagram 全部目标域名及非目标站点；非目标域名返回 `null`，`http://` 不匹配。
- 设置隔离与迁移：旧 `fly-card:settings` 仅在站点 key 缺失时迁移到当前站点 key 并删除旧 key；迁移后其它站点使用自身默认值；X / Weibo / Xiaohongshu / Instagram 四站点宽度与间距互不覆盖；非法 JSON 回退站点默认值。
- 适配器夹具：129/129 断言通过，覆盖微博桌面（`action-type="feed_list_item"` / `div[class*="Feed"]` 候选）、微博移动端 `.card.m-panel.card9`、视频与封面、图片懒加载 URL 升级；小红书详情 `#noteContainer`、瀑布流 `section.note-item`、轮播图片与懒加载；Instagram dialog / article 详情、`div[role="presentation"]` 轮播多图 + 视频、Reels dialog 兜底；`getMedia` 与 `getMediaElements` 索引对齐，`sanitizeClone` 不修改原始 DOM。
- 挂载：在主机映射后的 `https://x.com`、`https://www.weibo.com`、`https://www.xiaohongshu.com`、`https://www.instagram.com` 本地夹具页注入 `dist/fly-card.user.js`，Shadow UI 正常挂载、选择模式点击被拦截且已选计数为 1；非目标 `127.0.0.1` 页面未创建 `#fly-card-host`。
- 待真实浏览器实测：
  1. 各站点真实登录态 DOM / CSS 下的根节点、作者、正文、时间与媒体选择器准确性（尤其微博新前端、小红书详情与瀑布流、Instagram feed / dialog / reels）。
  2. 各站点网页真实正文 / 媒体区 `computed width`，确认 600px 默认宽度是否需要调整。
  3. 三家站点 CDN 图片（`*.sinaimg.cn`、`*.xhscdn.com`、`*.cdninstagram.com` / `fbcdn.net`）转 data URL 的 CORS、SVG `foreignObject` 加载与 Canvas 不 taint；视频封面 / 当前帧降级。
  4. Instagram 内联 SVG `<use>` / defs 与 canvas 快照，以及 Weibo / Xiaohongshu 的伪元素与 hover 态实际捕获效果。
  5. 浅色主题站点在 C3 纯黑背景下的文字 / 边框对比度与颜色映射（现有核心浅色映射主要覆盖 X 常见 token）。
  6. Chrome / Edge 安装 Tampermonkey 后各 `@match` 生效、站点设置隔离与旧 key 迁移。

**M4 补充自测（2026-12-16，Chromium 真实公开 `m.weibo.cn` 详情页）**

- 工程：`npm run typecheck`、`npm run build` 通过，`dist/fly-card.user.js` 已更新。
- 真实页：PC 视口 1440×900 下主帖 + 2 条评论可选中，默认 600px/1× 输出 600×759，主帖头像、评论头像、评论正文与时间完整，四角像素为纯黑；移动模拟 756×413/2× 输出 1200×1267，评论与头像完整可读。
- 资源与主题：21 张 `sinaimg.cn` 图片的 CORS 获取成功率由 2/21 提升到 21/21；评论卡根节点命中到 `.card.m-avatar-box.lite-page-list`；透明 `body` 页面可从 `html` 背景正确判断浅色主题。
- 待真实验证：登录态评论/长评论/二级回复/评论图片/嵌套转发、Tampermonkey 下载与签名 CDN 行为、系统浅/深色和实际 PC 宽度下的对比度。

### M6 主题适配与多帖分割线

**目标**：导出图背景与配色默认跟随网页当前深色/浅色主题，并支持手动切换主题；多帖拼接在相邻帖子间距中央绘制 2px 灰色分割线。

| 任务 | 状态 | 说明 |
| --- | --- | --- |
| M6-T1 | 已完成 | 新增 `src/core/theme.ts`：统一主题类型（`auto` 跟随网站 / `light` / `dark` / `system`）、页面主题检测（`data-theme`、主题 class、`color-scheme`、背景亮度回退）、系统主题检测与主题解析；实现跨主题双向配色映射（文字/图标、背景、边框、描边、渐变等；支持 `rgb/rgba`、`color(srgb)`、`oklch/oklab` 解析，保留 X/微博已知 token 映射并补充非固定色值的通用亮度/色相转换）；`light->dark` 与 `dark->light` 均调整实际文字、背景、边框，而非仅改背景 |
| M6-T2 | 已完成 | 捕获与合成主题化：`src/core/capture.ts` 按源页面主题离屏重排后映射到目标主题，wrapper/SVG/Canvas 背景按主题取 `#000000`（深色）或 `#ffffff`（浅色）；`fallback.ts`、媒体占位块、单图媒体布局与 `svg.ts` 栅格化同步主题化；`compositor.ts` 按主题填充拼接背景；`SelectionStore` 记录并校验条目主题，主题变化触发全部已选帖子重新捕获 |
| M6-T3 | 已完成 | 主题选择入口：设置面板（`#fc-theme-select`）与预览弹窗（`#fc-preview-theme-select`）均提供「跟随网站（默认）/ 浅色 / 深色 / 跟随系统」；`Settings.theme` 持久化到站点隔离 `localStorage`；设置修改触发重捕获，预览内切换主题立即刷新；监听 `prefers-color-scheme` 与页面根主题属性变化，跟随系统/网站时自动重捕获 |
| M6-T4 | 已完成 | 多帖分割线：`composePosts` 保留项间距设置，在相邻帖子间距区域垂直居中绘制默认 2px 灰色分割线 `#808080`（随导出倍率放大）；仅多帖绘制，单帖不加；间距区域背景使用当前主题背景色 |

**交付物**：`dist/fly-card.user.js` 支持主题适配、设置/预览主题切换与多帖 2px 灰色分割线。

**M6 自测记录（2026-12-16，无头 Chrome 159 本地 HTTPS 夹具）**

- 工程：`npm run typecheck`、`npm run build` 通过；`dist/fly-card.user.js` 已更新。
- 主题端到端（42 项断言通过）：
  1. 浅色页面默认「跟随网站」：背景 `#ffffff`、卡片 `#ffffff`、文字 `rgb(15,20,25)`、边框 `rgb(207,217,222)`，单帖无分割线。
  2. 浅色页面设置面板切「深色」：重捕获后背景/卡片 `#000000`、文字 `rgb(231,233,234)`、边框在深底上为半透明浅色（合成 `rgb(38,38,38)`），并持久化 `theme=dark`。
  3. 预览弹窗切「浅色 / 跟随网站」：即时刷新恢复白底深字，设置同步持久化。
  4. 深色页面默认「跟随网站」：背景 `#000000`、卡片 `#16181c`、文字 `rgb(231,233,234)`、边框 `rgb(47,51,54)`。
  5. 深色页面切「浅色」：背景 `#ffffff`、卡片 `rgb(239,243,244)`、文字 `rgb(15,20,25)`、边框 `rgb(207,217,222)`，文字/背景/边框均实际转换。
  6. 「跟随系统」：系统深色覆盖浅色页面输出深色；运行中系统切回浅色后自动重捕获并刷新为浅色。
- 分割线端到端：深色与浅色 2 帖拼接在 1× 下分割线均为 2 行 `rgb(128,128,128)`，位于首帖高度 +7/+8（16px 间距正中），总高度严格等于两帖高度 +16；间距区上下背景为当前主题背景；2× 导出宽度 1200、间距 32、分割线 4 行且居中（首行 = 首帖高度×2 +14）；单帖不绘制分割线。
- 通用颜色映射（16 项断言通过）：任意非 X token 文字/背景/边框在浅→深与深→浅两方向均正确转换；`rgba` 半透明边框双向映射为对侧可见半透明边框；`linear-gradient` 内颜色双向转换；`oklch`/`oklab` 可解析并转换；源主题与目标一致时保持原值。
- 全流程无页面 `runtime` / `console` error。
- 待真实浏览器目视回归：真实 X / 微博 / 小红书 / Instagram 登录态页面在双向主题切换与 Tampermonkey 环境下的复杂图标、渐变与边框观感。

## 3. 子 Agent 分工规则

1. 每个子 Agent 只负责一个阶段的任务，完成后更新本文档状态，不跨阶段抢活。
2. 子 Agent 之间不得修改同一批文件；文件归属以本表为准。
3. 子 Agent 必须先读 `AGENTS.md`，再读本文档中自己负责的阶段。

| 阶段 | 文件归属 |
| --- | --- |
| M0 | `docs/PROBES.md` |
| M1 | `package.json`、`tsconfig.json`、`scripts/`、`src/` |
| M2 | `src/core/`、`src/ui/` |
| M3 | `src/core/`、`src/ui/`、`src/adapters/x-com.ts` |
| M4 | `src/adapters/`（新增站点文件）、`src/core/registry.ts`、`src/core/settings.ts`、`src/main.ts`、`scripts/build.mjs` |

## 4. 变更记录

| 日期 | 内容 |
| --- | --- |
| 2026-12-15 | 建立项目文档：AGENTS.md、需求目标、阶段计划、子 Agent 分工 |
| 2026-12-15 | M0：完成静态调研并产出 docs/PROBES.md；M0-T1..T5 标记进行中，待 Chrome 实测 |
| 2026-12-15 | M1：完成工程、类型、X 适配器、Shadow DOM UI、选择模式、捕获管线与单帖导出；typecheck/build 通过；M1-T1..T7 已完成，M1-T8 与 M1 总览进行中（真实登录态时间线与 Tampermonkey 待实测） |
| 2026-12-15 | M2：完成多选拼接、回复选择验证、全屏预览（缩放/删除/拖拽排序）、改宽重渲染与长图导出；typecheck/build 通过；M2-T1..T5 已完成，M2 总览进行中（真实登录态详情页与 Tampermonkey 待实测） |
| 2026-12-15 | M3：完成同帖多图筛选（索引定位 + 选择持久化 + 单图/原网格布局 + 全选回退）、设置项（间距/倍率/格式/降级开关 + 持久化）、视频与 iframe/canvas 降级、SPA 路由失效清理与清空入口、单条失败隔离与 html2canvas 降级钩子；typecheck/build 通过；M3-T1..T5 已完成，M3 总览进行中（真实登录态多图/视频/SPA 与 Tampermonkey 待实测；html2canvas 未内置，仅提供钩子与开关） |
| 2026-12-15 | M4：完成适配器注册与站点自动识别、UserScript `@match` 扩展、站点设置隔离与旧 key 迁移；新增微博 / 小红书 / Instagram 适配器（选择器候选、元数据、媒体与 sanitize）；typecheck/build 通过，Chromium 夹具 129/129 与四站点目标域名挂载自测通过；M4-T1 已完成，M4-T2..T4 与 M4 总览进行中（真实登录态 DOM/宽度/CDN CORS/浅色主题待实测） |
| 2026-12-15 | 新增 M5 移动端 Edge 适配阶段：触控选择模式、移动端 UI、移动版选择器、导出与内存、真机回归 |
| 2026-12-15 | M5：完成移动端环境检测与响应式 Shadow UI、触控选择、四站点移动端选择器与环境默认宽度、Canvas 尺寸保护与下载兜底；typecheck/build 通过；Microsoft Edge 159 Chromium 设备模拟（390×844 touch）50 项断言与桌面回归通过；M5-T1..T4 已完成（设备模拟），M5-T5 与 M5 总览进行中（Android Edge + Tampermonkey 真机待测） |
| 2026-12-15 | M5-T6：修复移动端默认导出使用 CSS 像素倍率导致图片过小和文字锯齿的问题；移动端新用户默认 2×、桌面默认 1×，用户手动持久化倍率优先；typecheck/build 与默认/持久化倍率断言通过 |
| 2026-12-15 | M5-T6 发布：版本统一升级至 0.1.2，构建脚本稳定输出并校验 MIT 许可证与版本号；typecheck/build 通过 |
| 2026-12-16 | 导出命名优化：统一为 `FLY_CARD-{YYYYMMDD-HHmmss}.png`（JPEG 为 `.jpg`），时间戳取本地时间；typecheck/build 通过 |
| 2026-12-16 | M3-T6：修复 X.com 详情页裸 `<article>` 主帖无法命中的问题；公开详情页/时间线选择回归与 typecheck/build 通过 |
| 2026-12-16 | M4-T5：修复 `m.weibo.cn` 头像 CORS 破图、评论卡命中与黑底对比度；真实公开详情页主帖+评论导出回归及 typecheck/build 通过 |
| 2026-12-16 | 发布 0.1.3：合并 X 详情页选择修复与微博 m 站头像/评论导出修复，版本号与构建产物同步 |
| 2026-12-16 | M6：完成主题适配（默认跟随网站，设置与预览支持跟随网站/浅色/深色/跟随系统，双向映射文字/背景/边框，主题变化触发重捕获并即时刷新预览）与多帖 2px 灰色居中分割线；`AGENTS.md` 同步 C3 背景约束与导出样式规范；typecheck/build 通过，无头 Chrome 42 项端到端断言与 16 项通用颜色映射断言通过 |
| 2026-12-16 | 发布 0.1.4：主题适配（跟随网站/浅色/深色/跟随系统）与多帖 2px 灰色分割线上线，版本号与构建产物同步 |
