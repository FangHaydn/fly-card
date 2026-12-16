# fly-card

一个油猴脚本，把 X.com（以及微博、小红书、Instagram）的帖子按页面原始 DOM 外观渲染成图片，支持多选拼接、预览与导出。

## 功能

- 按页面原始 DOM 外观渲染，保留头像、认证标、操作栏图标与文字换行
- 多选帖子，按勾选顺序纵向拼接为一张长图
- 支持选择回复，与主帖一并拼接
- 同帖多图可只勾选其中几张
- 全屏预览，支持缩放、删除、拖拽排序与主题切换
- 输出背景与配色支持跟随网站（默认）/ 浅色 / 深色 / 跟随系统，直角、无水印、无来源链接
- 多帖拼接在项间距中央绘制 2px 灰色分割线，单帖不加
- 输出宽度默认 600px（与 X 网页帖子宽度一致），可手动调整
- 站点设置隔离持久化
- 所有 UI 注入 Shadow DOM，不修改页面 DOM 与全局样式

## 安装

1. 在 Chrome / Edge 安装 [Tampermonkey](https://www.tampermonkey.net/) 扩展
2. 打开 [`dist/fly-card.user.js`](dist/fly-card.user.js)，在弹出的页面点击「安装」
3. 刷新 X.com，右下角出现 fly-card 工具条

## 使用

1. 点击工具条「选择」进入选择模式
2. 点击帖子选中，再次点击取消；序号即拼接顺序
3. 点击「预览」查看拼接结果，可缩放、删除、拖拽排序、筛选同帖多图
4. 在「设置」中调整输出宽度、项间距、导出倍率、格式与主题
5. 点击「导出」下载 PNG

## 支持的站点

| 站点 | 桌面端 | 移动端 |
| --- | --- | --- |
| X / Twitter | 支持 | 实验性支持（Android Edge） |
| 微博 | 支持 | 实验性支持 |
| 小红书 | 支持 | 实验性支持 |
| Instagram | 支持 | 实验性支持 |

移动端仅支持 Android 版 Edge + Tampermonkey。iOS 版 Edge 无法安装 Tampermonkey，因此不支持。

## 开发

```bash
npm install
npm run typecheck
npm run build
```

构建产物为 `dist/fly-card.user.js`。

项目规范见 [AGENTS.md](AGENTS.md)，阶段计划与完成情况见 [docs/PLAN.md](docs/PLAN.md)，技术验证记录见 [docs/PROBES.md](docs/PROBES.md)。
