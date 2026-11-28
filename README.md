<p align="center"><img src="resources/chalkviewpdf.png" width="112" alt="ChalkViewPDF logo"></p>

# ChalkViewPDF

面向 Windows 大屏触摸教学的离线 PDF 阅读器，提供连续阅读和逐页放映两种模式。中文界面，程序名称为 **ChalkViewPDF**。

[下载发布版本](https://github.com/YU322142/ChalkViewPDF/releases) · [构建说明](BUILDING.txt) · [更新记录](CHANGELOG.md) · [MIT 许可](LICENSE)

## 使用

支持 Windows 10/11 **64 位**。下载 `ChalkViewPDF-0.2.5-Portable-x64.zip` 后完整解压，运行 `ChalkViewPDF.exe`；也可以安装 `ChalkViewPDF-0.2.5-Setup-x64.exe`。

所有运行组件均已打包，教学机无需联网，也无需安装 Chrome、Python 或开发环境。免安装版需要保留同目录下的全部文件。

## 功能

- Fluent 风格界面，自动跟随 Windows 深浅色模式，保留 PDF 原始颜色。
- 连续滚动阅读、缩略图与目录、搜索、页码跳转、旋转和打印。
- 查找面板可清除关键词、在匹配项之间跳转。点击「选项」可展开匹配条件。
- 默认禁止选择 PDF 文字，手掌图标可切换文字选择；每次打开新文件恢复禁止选择。
- 单页/双页切换自动适合宽度；工具栏缩放后水平居中，支持不同尺寸和旋转的页面。
- 点击“放映”全屏逐页显示；右下角菜单默认收起，展开后可翻页与退出。
- 支持本地文件、拖入文件和 Windows“打开方式”。安装版注册 ChalkViewPDF 名称和带文字的文档图标，由用户选择是否设为默认应用。
- 无批注、编辑或保存功能。手写可由 Inkeys 等外部工具处理。

快捷键：`Ctrl+O` 打开；`F5` 开始/退出放映；`Esc` 退出放映；方向键或 PageUp/PageDown 翻页。放映时可左右滑动，轻点页面进入下一页。

## 开发

基于 Electron 45.3.2 与固定版本的 Mozilla PDF.js 6.5.438。PDF.js 的发布资源保存在 `vendor/pdfjs`，不会在使用时下载；其中四份替代字体已换用官方 Liberation Fonts 2.1.5（OFL-1.1），详见 `vendor/pdfjs/LOCAL_CHANGES.md`。

```powershell
npm ci
node -e "console.log(require('electron'))"
npm start
npm test
npm run test:desktop
npm run test:layout
npm run test:races
npm run test:overlays
npm run package:installer
node tests/packaged-smoke.cjs
```

在 Windows 下构建。`release/win-unpacked` 是完整程序目录；`release` 中的 Setup exe 是离线安装包。详见 [BUILDING.txt](BUILDING.txt)。

## 图标与许可

项目代码和原创 ChalkViewPDF 折角文档标志采用 **MIT** 许可。标志源文件为 [resources/chalkviewpdf.svg](resources/chalkviewpdf.svg)，程序和 PDF 文件关联均包含带 `ChalkViewPDF` 标签的多尺寸 ICO。16×16 图标的文字辨识度受像素数量限制。

PDF.js、Electron、Chromium、字体/解码器资源及 Fluent 工具栏图标保留各自许可。参见 [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt) 和随发布包提供的许可文件。项目并未把第三方组件重新许可为 MIT。

触摸驱动、Inkeys 叠加层、投屏和实际打印机的表现需要在目标教学机上确认。此程序使用 PDF.js，个别特殊 PDF 的显示可能与 Chrome 原生 PDFium 有差异。

本程序使用 FFmpeg（LGPL-2.1-or-later）；对应源码及 Electron 补丁在同一发布页的 `ThirdParty-FFmpeg-Electron-45.3.2-Source.zip` 中提供，详见 [源码分发说明](licenses/SOURCES.md)。
