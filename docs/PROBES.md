# M0 技术验证记录（PROBES）

> 验证日期：2026-12-15
> 验证范围：M0-T1 ~ M0-T5
> 验证方式：直接探测 `x.com` / `pbs.twimg.com` / `abs.twimg.com` 的公开 HTML、CSS 与响应头，并检索公开规范与社区实测资料。按要求未运行无头 Chrome，也未使用浏览器自动化工具。
> 重要背景：2026-11 起 X.com 开始切换新的 XDS/Tailwind SSR 前端；当前未登录页面已能观察到新 DOM。登录态实际 DOM 可能仍混用旧版 `rweb`，必须纳入真实浏览器验证。

## 结论图例

- `[已验证]`：通过本次直接 HTTP 探测确认。
- `[已验证-公开资料]`：通过已核对的规范或公开实测资料确认。
- `[推断]`：基于浏览器规范与实现机制推导，尚未在真实 Chrome 中执行。
- `[待实测]`：必须在 Chrome / Edge 真实页面中补测。

## 总览

| 任务 | 结论 | 当前状态 | 关键前提 |
| --- | --- | --- | --- |
| M0-T1 | 可行 | 部分验证，待实测 | `pbs.twimg.com` 允许 CORS fetch；图片必须转 data URL 再进入 SVG/Canvas |
| M0-T2 | 可行 | 部分验证，待实测 | SVG-as-image 禁止外链资源；Chirp/XVF 字体必须内嵌为 data URL |
| M0-T3 | 可行 | 部分验证，待实测 | 伪元素需物化；当前 X 图标是内联 SVG + 文档级 sprite 的 `<use>`，需解析引用 |
| M0-T4 | 可行 | 部分验证，待实测 | 暗色 token 可解析后内联；浅色主题 + 黑底存在对比度策略问题 |
| M0-T5 | 需实测 | 部分验证，待实测 | 必须在 600px 容器中先重排、后快照，不能冻结原视口的 used width |

---

## M0-T1：`pbs.twimg.com` 图片 CORS 与 Canvas taint

**结论：可行**（静态证据充分，仍需在 Chrome 页面上下文做最终实测）

### 依据

- `[已验证]` 2026-12-15 直接探测 `pbs.twimg.com/media/...`、`pbs.twimg.com/profile_images/...`、`pbs.twimg.com/card_img/...`，均返回 `200`，且响应头包含：
  ```http
  content-type: image/jpeg
  access-control-allow-origin: https://x.com
  cross-origin-resource-policy: cross-origin
  vary: origin
  ```
  带 `Origin: https://x.com`、`https://twitter.com`、`https://mobile.x.com` 时，`Access-Control-Allow-Origin` 均反射对应 Origin；不带 Origin 时返回 `*`；带 `Origin: null` 时返回 `null`。
- `[已验证]` 响应未返回 `Access-Control-Allow-Credentials: true`，因此跨域 fetch 应使用 `credentials: 'omit'`（默认 `same-origin` 也不会发送 Cookie）。
- `[已验证]` 当前 X.com 的 CSP 明确放行所需资源：
  - `connect-src` 包含 `https://*.twimg.com`、`data:`、`blob:`
  - `img-src` 包含 `https://*.twimg.com`、`data:`、`blob:`
  - `font-src` 包含 `https://*.twimg.com`、`data:`
  - `style-src` 包含 `'unsafe-inline'`
- `[已验证]` 当前 X.com 帖子里的 `<img>` 没有 `crossorigin` 属性。直接把页面原有 `<img>` 画到 Canvas，会因跨域图片未以 CORS 模式加载而 taint Canvas；MDN 也明确说明，未经 CORS 批准绘制到 Canvas 的跨域数据会使 Canvas 不可再导出（`toDataURL` 抛 `SecurityError`）。
- `[推断]` 推荐管线为：`fetch(url, { mode: 'cors', credentials: 'omit' })` → `response.blob()` → `FileReader.readAsDataURL()`（或 `createImageBitmap` 后转 data URL）→ 写入 SVG `<img src="data:...">`。全部资源变为 data URL 后，最终 Canvas 不会因图片 taint。
- `[推断]` 不要依赖 `fetch(..., { mode: 'no-cors' })`：它返回 opaque response，无法读取字节或转 data URL。
- `[已验证-公开资料]` 使用 `blob:` URL 承载 SVG `foreignObject` 再画到 Canvas，在较旧 Chromium 上存在 taint 问题；Chrome 156+ 已修复，但为覆盖旧版 Chrome/Edge，稳妥方案仍是把 SVG 序列化为 `data:image/svg+xml` URL。
- `[待实测]` 在真实 Chrome/Edge 中验证：
  1. 页面上下文直接 `fetch` pbs 图片并转 data URL；
  2. 将 data URL 图片放入 SVG `foreignObject` 后绘制到 Canvas，`canvas.toDataURL()` 不抛异常；
  3. 多图 / 大图（`name=large`）下的内存与耗时。

### 替代方案

1. **`fetch` 失败时的兜底**：使用 Tampermonkey 的 `GM_xmlhttpRequest`（`responseType: 'blob'`）绕开页面 CORS。但这需要 `@grant GM_xmlhttpRequest`，与当前 AGENTS.md 约定的 `@grant none` 冲突，修改前必须由老板确认。
2. **浏览器缓存路径**：新建 `Image` 并先设置 `crossOrigin = 'anonymous'`，再设置 `src`，等 `decode()` 后画到临时 Canvas 转 data URL。仍然依赖 CORS，优势是可复用浏览器缓存。
3. **降低体积**：按目标显示尺寸与 `devicePixelRatio` 选择 `name=medium` / `name=large`，必要时在临时 Canvas 上缩放后再转 data URL，避免多张 2048px 图片把 SVG 撑到数十 MB。
4. **不推荐**：直接把原 `<img>` 画到 Canvas（taint）、`no-cors` fetch（不可读）、或把图片保留为外链交给 SVG-as-image（SVG 图片文档不会加载外链图片）。

---

## M0-T2：Web 字体（Chirp / XVF）在 SVG `foreignObject` 中的渲染

**结论：可行**（必须内嵌字体 data URL，不能依赖宿主页面已加载字体；首帧渲染待实测）

### 依据

- `[已验证]` 当前 X.com CSS（`styles-c14d505c2c3b8.css`）包含 28 条 `TwitterChirp` 的 `@font-face` 规则（Regular 400 / Medium 500 / Bold 700，多语言子集）以及 6 条 `XVF` 可变字体规则（`font-weight: 200 800`，latin / latin-ext / cyrillic / greek / vietnamese / symbols）。
- `[已验证]` 当前新前端使用：
  ```css
  --x-font-brand: XVF, TwitterChirp;
  ```
  文本节点还会带 `.letterforms-chirp { font-variation-settings: "CHRP" 1; }`，因此不能只保留 `font-family` 和 `font-weight`，还要保留 `font-variation-settings`、`font-feature-settings`、`letter-spacing` 等排版属性。
- `[已验证]` `abs.twimg.com` 字体与 CSS 均返回 `Access-Control-Allow-Origin`（反射 Origin）和 `Cross-Origin-Resource-Policy: cross-origin`；字体文件实际为 WOFF2（magic `wOF2`），尽管响应头是 `application/font-woff`。页面也以 `<link rel="preload" as="font" crossorigin="anonymous">` 预加载 Chirp latin 子集。
- `[已验证-公开资料]` MDN 的 SVG-as-an-Image 文档明确指出：作为图片加载的 SVG **不能加载外部资源**（图片、样式表等），只能使用内联的 `data:` URL。字体同样属于外部资源。
- `[推断]` 即使宿主页面已经 `await document.fonts.ready`，SVG 被序列化为 `data:image/svg+xml` 后是独立的图片文档，不能直接使用宿主页面的 `TwitterChirp` / `XVF` Web 字体。必须在 SVG 内的 `<style>` 中写入 `@font-face`，并把字体文件转成 base64 data URL。
- `[推断]` `getComputedStyle` 的 `font-family` 可能解析为 `XVF, TwitterChirp, ...`；序列化时需同时嵌入 XVF 与 Chirp 的对应子集，或按文本字符覆盖的 `unicode-range` 仅嵌入必要子集。中文、日文等 CJK 文本通常回退到系统字体，不依赖 Chirp。
- `[推断]` X 的 `@font-face` 带 `font-display: swap`。在 SVG-as-image 中应改为 `font-display: block`（或省略），避免首帧用 fallback 字体渲染；加载图片后等待 `img.decode()`。
- `[待实测]` 在 Chrome/Edge 中验证：
  1. `data:` URL 的 `@font-face` 在 SVG-as-image 内是否生效；
  2. `XVF` 可变字体与 `font-variation-settings: "CHRP" 1` 是否被保留；
  3. 首次绘制是否出现 fallback 字体，是否需要在 `decode()` 后重绘；
  4. 多语言子集与中文回退字体是否正常。

### 替代方案

1. **按需嵌入子集**：根据抓取文本的 Unicode 范围，仅嵌入命中的 `@font-face` 子集，减少 SVG 体积；中文使用系统字体回退。
2. **首帧字体兜底**：`@font-face` 使用 `font-display: block`，在 `img.decode()` 后若检测到异常则重绘一次（公开资料中 html-to-image 也采用重复栅格化处理字体/图片首帧问题）。
3. **预加载辅助**：在宿主文档中用 `FontFace` + `document.fonts.load()` 预热同一 data URL 字体，增加缓存命中率；但不能替代 SVG 内的 `@font-face`。
4. **最后手段**：退回系统字体栈（`-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, ...`），视觉会偏离 X 原样，不应作为默认方案。
5. **不推荐**：把文字转成路径（丢失 DOM 结构、Emoji/CJK 复杂、实现成本高），或把字体 URL 留给 SVG 外链（会被 SVG-as-image 阻止）。

---

## M0-T3：`::before` / `::after` 伪元素与内联 SVG 图标

**结论：可行**（伪元素需物化；内联 SVG 的 `<use>` 引用必须解析，不能直接克隆后序列化）

### 依据

- `[已验证]` 当前 `x.com/jack` 页面的操作栏图标是内联 SVG + 文档级 sprite：
  ```html
  <svg ...><use href="#icon-reply"></use></svg>
  ```
  `<symbol id="icon-reply" viewBox="0 0 24 24">...</symbol>` 位于帖子节点之外的隐藏 sprite：
  ```html
  <svg aria-hidden="true" class="absolute size-0 overflow-hidden">...</svg>
  ```
  认证徽章等图标还引用 `<defs><linearGradient id="...">`。
- `[推断]` `cloneNode(true)` 只复制 `<use href="#icon-reply">`，不会复制帖子外的 `<symbol>` 定义。把克隆结果放入独立 SVG 文档后，`#icon-reply` 无法解析，图标会空白。必须：
  1. 将 `<use>` 替换为被引用 `<symbol>` / `<g>` / `<path>` 的内联内容；或
  2. 将所需 sprite 定义一并复制到序列化 SVG 的根节点。
  同时要复制徽章 `<defs>` 中的渐变，并避免多帖拼接时 ID 冲突（加前缀或去重）。
- `[已验证-公开资料]` html-to-image v2 文档也明确记录了同类行为：捕获树之外的本地 SVG 定义会在资源发现阶段被导入；其 v2 架构文档同时指出 SVG `<use>` / symbol 仍需回归测试，说明这是通用难点而非 X 特例。
- `[已验证]` 在本次抓取的新前端页面中，操作栏图标主体是内联 SVG；`.x-engagement-pill:before`、`.x-image-shimmer:after`、`before:bg-hover-subtle` 等伪元素主要用于 hover 背景、骨架屏 shimmer 等装饰。`cloneNode` 不会复制这些伪元素，若需要保留外观必须物化为真实节点。
- `[推断]` 伪元素物化方法：遍历原节点，读取 `getComputedStyle(el, '::before')` / `'::after'`，当 `content` 不为 `none` / `normal` 时，创建真实 `<span>`（before 插为首子节点，after 插为末子节点），复制 `content` 解析后的文本、`display`、`position`、`inset`、`width`/`height`、`padding`、`margin`、`background`、`mask-image`、`color`、`border`、`border-radius`、`box-shadow`、`transform`、`opacity`、`font-*`、`line-height` 等计算样式，并设置 `pointer-events: none`。
- `[推断]` 应跳过 `opacity: 0` 的 hover 态伪元素和加载态 shimmer，避免把鼠标悬停或骨架屏状态误抓进导出图；对 `content: attr(...)` / `counter(...)` 需解析为实际文本。
- `[已验证-公开资料]` 公开的 X DOM 变更记录（x-account-location-device issue #85，2026-11）指出旧选择器 `article[data-testid="tweet"]` 已不再可靠：新版 DOM 使用 `article`、`group/post`、`div[role="link"][data-href]`，且引用推文是嵌套 `article`。本次抓取的新 SSR 页面也观察到外层 `div[role="article"]` + 内层 `<article role="none">`，均没有 `data-testid="tweet"`。
- `[待实测]` 在 Chrome/Edge 中验证：
  1. 克隆并序列化真实帖子后，所有 `<use>` 图标（回复/转发/喜欢/书签/分享/认证徽章）是否完整；
  2. 物化后的伪元素位置、尺寸、背景、mask 是否正确；
  3. 多帖拼接时 symbol/渐变 ID 是否冲突；
  4. 新 XDS DOM 与旧 rweb DOM 的根节点识别是否都正确。

### 替代方案

1. **复制整份 sprite**：把文档级 sprite 的全部 `<symbol>` 和 `<defs>` 复制到序列化 SVG 的 `<defs>` 中，保留 `<use>`；实现简单但体积大，需处理 ID 冲突。
2. **按引用内联**：遍历克隆树中的每个 `<use>`，根据 `href` / `xlink:href` 查找原文档定义，克隆到该 `<svg>` 内部并移除 `<use>`；更精确，推荐作为主方案。
3. **伪元素兜底**：若某些伪元素无法通过计算样式还原，可保留对应父节点并注入 X 的相关 CSS 规则到 SVG `<style>` 中；但外部样式不可用，需内联 CSS 文本，且要避免把 X 全局样式带进导出图。
4. **图标兜底**：若 `<use>` 解析仍失败，可将图标 SVG 单独栅格化为小尺寸 data URL `<img>`；会损失矢量清晰度，仅作兜底。

---

## M0-T4：暗色主题下的 computed style 内联

**结论：可行**（暗色主题可保留；浅色主题 + 黑底需要额外策略，待确认/实测）

### 依据

- `[已验证]` 当前 X CSS 通过 `[data-theme=dark]` / `.dark-theme` 定义暗色 token，并设置 `color-scheme: dark`。例如：
  ```css
  :root[data-theme=dark], :host([data-theme=dark]), [data-theme=dark], .dark-theme {
    color-scheme: dark;
    --x-bg-primary: var(--x-black);
    --x-fg-primary: var(--x-white);
    --x-fg-secondary: var(--x-neutral-400);
    --x-fg-tertiary: var(--x-neutral-700);
    --x-border-normal: var(--x-white-15);
  }
  ```
- `[已验证]` X CSS 大量使用 `color-mix(in oklab, ...)` / `color-mix(in srgb, ...)` 生成 hover、边框、透明叠色；`getComputedStyle()` 返回的是解析后的值（MDN 定义为 resolved values），而不是原始 `var()` / `color-mix()` 表达式。
- `[已验证-公开资料]` Chrome 的 `getComputedStyle` 会把 `color-mix()` 序列化为 `color(srgb ...)` 等解析后的颜色，`oklch()` / `oklab()` 也可能保留为对应函数形式；因此内联时不能用只识别 `rgb()` / hex 的正则解析器。
- `[推断]` 主路线由 Chrome 自己渲染 SVG `foreignObject`，不是由 JS 逐条解析颜色，因此 `color(srgb ...)`、`oklab()`、`oklch()` 等现代颜色函数在 Chrome 的 SVG 渲染器中应可正常显示（Blink 同引擎）。html2canvas 等库需要自行解析颜色字符串，才会在 `oklch` / `color-mix` 上出问题；这解释了 AGENTS.md 中把 html2canvas 定位为降级路线的原因。
- `[推断]` 需要内联的属性至少包括：`color`、`background-color`、`background-image`、`border-*-color`、`border-*-width`、`border-*-style`、`box-shadow`、`text-shadow`、`outline-color`、`text-decoration-color`、`-webkit-text-fill-color`、`fill`、`stroke`、`stroke-width`、`opacity`、`filter`、`clip-path`、`mask-image` / `-webkit-mask-image`、`transform`，以及字体相关属性。
- `[推断]` 不要依赖 `getComputedStyle(el).cssText` 一次性拷贝；不同浏览器可能不返回完整内容。应显式遍历属性名或维护允许列表，并在克隆后关闭 `transition` / `animation`，避免捕获动画中间态。
- `[推断]` `currentColor`（例如 X 的 `<svg fill="currentColor">`）依赖父级 `color`；只要 `color` 被内联，`currentColor` 在 SVG 中会正确解析。`background-image` / `mask-image` 中的 `url(...)` 必须替换成 data URL。
- `[约束 C3]` 硬约束要求所有导出图背景为纯黑 `#000000`，浅色/暗色主题都输出黑底。这里存在必须提前决策的冲突：
  - 若用户当前是**暗色主题**：直接内联 computed style 即可得到浅色文字、深色背景，放到黑底上可读。
  - 若用户当前是**浅色主题**：X 的文字是深色（接近黑），直接内联到黑底会导致文字几乎不可见。
  - 因此 `[推断]` 必须在捕获阶段强制使用暗色主题 token（例如在离屏容器设置 `data-theme="dark"` 并提供 X CSS），或者把浅色 token 映射为暗色 token；不能简单把浅色主题的 computed style 原样贴到黑底上。
- `[待实测]` 在 Chrome/Edge 中验证：
  1. 暗色主题下文字、次要文字、链接蓝、边框、图标 fill 的颜色与页面一致；
  2. `color(srgb ...)` / `oklab()` / `oklch()` 在 `foreignObject` 内正常渲染；
  3. `background-image` 渐变、`mask-image`、`box-shadow`、`clip-path` 是否保留；
  4. 浅色主题强制暗色捕获后的对比度与视觉效果。

### 替代方案

1. **强制暗色捕获**：在 Shadow DOM/离屏容器中设置 `data-theme="dark"` 并注入 X 暗色变量/样式，先让浏览器按暗色 token 重算，再读取 computed style；最符合“浅色/暗色都输出黑底且可读”。
2. **颜色归一化**：若目标 Chrome 的 SVG 渲染器对某些现代颜色函数支持不佳，可用临时 Canvas 的 `ctx.fillStyle = value` 再读取 `ctx.fillStyle`，把颜色归一化为 `rgb()` / `rgba()`（需实测宽色域行为）。
3. **token 映射**：只对已知 X 语义 token（`--x-fg-primary`、`--x-bg-primary` 等）做浅色→暗色映射；实现简单但容易随 X 改版失效，不推荐作为首选。
4. **不支持属性的降级**：`backdrop-filter`、`mix-blend-mode`、复杂滤镜在 SVG-as-image 中可能不生效；帖子正文通常不依赖这些属性，可在 sanitize 阶段检测并记录，必要时用近似的纯色/半透明层替代。

---

## M0-T5：把帖子克隆到 600px 离屏容器后的重排

**结论：需实测**（实现路径明确；不能沿用“原宽度快照后再缩放/拼接”的做法）

### 依据

- `[已验证]` 2026-12-15 抓取的 `x.com/jack` 新 SSR 页面结构：
  - 时间线外层有 `max-w-[var(--x-timeline-max-width,600px)]`，默认最大宽度为 **600px**；
  - 单条帖子外层是 `div[role="article"]`，带 `data-href="/<handle>/status/<id>"`、`px-horizontal`（16px）、`py-vertical`（12px）；
  - 内部 `<article class="flex flex-col gap-1" role="none">` 包含作者、正文、媒体、操作栏；
  - 作者/正文区为 `flex gap-2`，头像列 `w-10`（40px），内容列 `flex min-w-0 flex-1 flex-col gap-3`；
  - 正文 `.text-body` 为 `font-size: 15px; line-height: 20px`，并带 `whitespace-pre-wrap`（`white-space: pre-wrap`）与 `wrap-anywhere`（`overflow-wrap: anywhere`）；
  - 媒体外层 `x-image-shimmer relative w-full overflow-hidden` 带内联 `style="aspect-ratio:..."`，图片为 `h-full w-full object-cover`；
  - 操作栏带 `-mx-2 w-[calc(100%+16px)]`，依赖容器宽度计算。
- `[推断]` 如果在原 600px 布局下读取 `getComputedStyle(el).width` 并内联，得到的是解析后的 used width（例如 600px / 552px / 560px）。之后把克隆放进 600px 容器，元素仍会保持 600px 宽度，**不会按 600px 重新换行或扩展媒体**。
- `[推断]` 正确顺序应是：
  1. 把干净克隆放入目标宽度（默认 600px）的离屏容器；
  2. 在 X 样式（或等价布局样式）生效的情况下让浏览器完成重排；
  3. 再读取 computed style 并内联；
  4. 序列化为 SVG `foreignObject` 并栅格化。
  如果用户之后把宽度从 600px 改为 480px 或 1000px，必须从干净克隆重新走一遍重排/快照，不能只缩放旧 canvas。
- `[推断]` 克隆体若脱离文档，或放入没有 X 样式的 Shadow DOM，所有 `flex` / `gap` / `w-10` / `aspect-ratio` 等 class 规则都不会生效，布局会塌成普通块级流。必须复制 X 相关 CSS 到隔离容器，或用最小化的等价布局 CSS 重建。
- `[推断]` X 的 `<img srcset sizes="...600px">` 是按 viewport/`sizes` 选图的，不是按离屏容器宽度自动选图。应使用 `currentSrc` 或升级为 `name=large`，再 fetch 成 data URL，并保留外层 `aspect-ratio` / `object-fit`；否则 600px 下可能拿到偏小的 680w 图。
- `[推断]` 多图网格、引用推文、回复线程的嵌套层级会影响宽度计算；当前新前端中引用推文是嵌套 `article`，不能把嵌套引用误当成独立顶层帖子重复抓取。
- `[已验证-公开资料]` html-to-image v2 架构文档明确把“responsive reflow into a new layout width”列为尚未提供的模式：`width` 控制的是捕获副本，`canvasWidth` 控制输出位图缩放。说明 600px 重排不是通用库的默认能力，必须自己实现“先重排、后快照”。
- `[待实测]` 在 Chrome/Edge 中验证：
  1. 600px 下正文换行、长 URL、中文/CJK、Emoji 是否正常；
  2. 单图、多图网格、引用推文、回复帖的媒体宽度与 `aspect-ratio`；
  3. 头像列与正文列、操作栏、边框/间距是否对齐；
  4. 480px / 600px / 1000px 三档宽度重渲染结果；
  5. 新 XDS DOM（无 `data-testid`）与旧 rweb DOM 都能识别根节点并正确抓取。

### 替代方案

1. **重排后快照（推荐）**：目标宽度容器内先布局，再读取 computed style；若需要保留 X 原样式，可把 X CSS 文本注入 Shadow DOM/离屏容器，并设置 `data-theme="dark"`。
2. **仅复制布局骨架 + 视觉属性**：不复制原视口的 used `width` / `height`，只复制 `display`、`flex-*`、`gap`、`padding`、`margin`、`position`、字体与绘制属性，让 600px 容器重新计算尺寸。
3. **最小布局 CSS 重建**：为 X 帖子写一套最小 flex 布局 CSS（头像 40px、间距、正文 flex-1、媒体 w-full + aspect-ratio、操作栏等），避免复制 X 462KB 全量 CSS；需要随 X 改版维护。
4. **最后手段**：按原宽度渲染后整体放大/缩小；能保持比例，但文字不会按 600px 重新换行，不满足“改宽度后重排”的产品预期，不应作为主方案。

---

## M0 总结论

### 主路线可行性

**主路线（克隆 DOM → 内联样式/字体/图片 → SVG `foreignObject` → Canvas → PNG）有条件可行，建议继续推进 M1，但 M0 暂不能标记“已完成”。**

M0 的通过标准“图片与字体两条主线均有可用方案”在调研层面已经满足：

- 图片主线：`pbs.twimg.com` 的 CORS 与 X CSP 都允许从 `x.com` / `twitter.com` 直接 fetch 并转 data URL；使用 data URL 后 Canvas 不会 taint。
- 字体主线：Chirp / XVF 字体文件本身 CORS 可用；只要把字体以 base64 data URL 写进 SVG 内部的 `@font-face`，就不受 SVG-as-image 禁止外链资源的限制。

但进入 M1 前必须明确以下实现前提，否则主路线会在真实页面中失败：

1. **不能外链任何资源**：图片、字体、背景图、mask 图全部转 data URL；不能依赖宿主页面的 `document.fonts`。
2. **不能直接使用原 `<img>` 画 Canvas**：原图没有 `crossorigin`，会 taint；必须 fetch 或重建 `crossOrigin='anonymous'` 的图片。
3. **必须解析 SVG `<use>` sprite**：当前 X 图标依赖文档级 `<symbol>`，直接克隆会空白。
4. **必须物化可见伪元素**：`cloneNode` 不复制 `::before` / `::after`；同时应跳过 hover / skeleton 态。
5. **必须先在目标宽度重排再快照**：600px 容器里先布局，再内联 computed style；不能把 600px 的 used width 冻结后带过去。
6. **必须处理浅色主题 + 黑底的冲突**：C3 要求黑底；浅色主题的深色文字直接贴到黑底会不可读，需强制暗色捕获或做 token 映射，建议老板确认“始终按暗色外观输出”的策略。
7. **优先使用 `data:` URL 而不是 `blob:` URL** 承载 SVG，避免旧版 Chrome/Edge 的 Canvas taint 风险。
8. **适配 X 新 DOM**：2026-11 起新 XDS 前端已移除 `data-testid="tweet"` 等旧锚点，M1 的 X 适配器必须同时兼容新旧 DOM，且区分顶层帖子与嵌套引用推文。

### 必须在真实浏览器中补测的清单

1. **CORS / Canvas**：在 `https://x.com` 页面控制台对真实 `pbs.twimg.com/media/...` 执行 `fetch` → data URL，再把包含该图片的 SVG `foreignObject` 画到 Canvas，确认 `toDataURL()` 不抛 `SecurityError`。
2. **字体首帧**：构造最小 SVG，内嵌 `Chirp-Regular` / `Chirp-Bold` 和 `XVF` 的 base64 `@font-face`，用 `<img>` 加载并画到 Canvas；对比页面文字字形，确认不是系统 fallback，并检查是否需要 `font-display: block` / `decode()` 后重绘。
3. **SVG 图标**：抓取一条含认证徽章、回复/转发/喜欢/书签/分享图标的真实帖子，解析 `<use>` 与 `<defs>` 后序列化，确认所有图标和渐变正常，多帖时 ID 不冲突。
4. **伪元素**：抓取含 hover 态/骨架屏/可能伪元素图标的帖子，确认可见伪元素被正确物化，hover 态与骨架屏不被误抓。
5. **暗色颜色**：暗色主题下对比导出图与原页面的文字、次要文字、链接、边框、图标颜色；验证 `color-mix` 产生的 `color(srgb ...)`、`oklch()`、渐变、阴影、mask 在 `foreignObject` 中的渲染。
6. **浅色主题策略**：在浅色主题下测试“强制暗色捕获”与“直接内联浅色样式”两种方案，确认黑底上的可读性并确定最终产品策略。
7. **600px 重排**：把真实帖子克隆到 600px 容器，检查正文换行、长 URL、中文、Emoji、单图/多图网格、引用推文、回复帖、操作栏；再测 480px / 1600px 重渲染。
8. **DOM 兼容**：分别在新 XDS 页面（无 `data-testid="tweet"`）和旧 rweb 页面（如有登录态）测试根节点识别、`data-href` / status URL 提取、引用推文排除。
9. **Tampermonkey 环境**：确认 `@grant none` 下脚本能访问页面上下文、CSSOM、`document.fonts`，且页面 CSP 不阻止脚本注入与 `fetch`；如果实际被 CSP 阻止，再评估是否需要调整 `@grant`（需老板批准）。
10. **大图/长图**：测试多张 `name=large` 图片、长帖、多选拼接时的 data URL 体积、Canvas 尺寸上限、内存占用与导出耗时。

### 参考来源

- MDN — SVG as an Image：<https://developer.mozilla.org/en-US/docs/Web/SVG/Guides/SVG_as_an_Image>
- MDN — CORS enabled image：<https://developer.mozilla.org/en-US/docs/Web/HTML/How_to/CORS_enabled_image>
- MDN — `Window.getComputedStyle()`：<https://developer.mozilla.org/en-US/docs/Web/API/Window/getComputedStyle>
- html-to-image 文档（SVG 引用、伪元素、字体内嵌）：<https://github.com/bubkoo/html-to-image>
- html-to-image v2 架构与限制：<https://github.com/bubkoo/html-to-image/blob/master/docs/v2-architecture.md>
- X 新版 DOM 选择器变更记录（issue #85）：<https://github.com/xaitax/x-account-location-device/issues/85>
- 2026-12-15 抓取的公开 X 页面：<https://x.com/jack>
- 2026-12-15 抓取的 X CSS：<https://abs.twimg.com/x-web/x-web/assets/styles-c14d505c2c3b8.css>
- 2026-12-15 探测的 pbs 媒体示例：<https://pbs.twimg.com/media/HZMj4jZXQAA9deN?format=jpg&name=large>
- 2026-12-15 探测的 Chirp 字体：<https://abs.twimg.com/fonts/subset/Chirp-Regular.c88864db.latin.woff2>
- 2026-12-15 探测的 XVF 字体：<https://abs.twimg.com/x-web/x-web/assets/xvf-latin-c778bc263a419.woff2>
