# ChalkViewPDF v0.2.3

面向 Windows 大屏触摸教学的离线 PDF 阅读器，支持 Windows 10/11 64 位。操作界面为中文，程序与发布文件统一使用 ChalkViewPDF 英文名称。

## 本次更新

- 统一程序、安装包、快捷方式与 Windows“打开方式”中的名称。
- 更新原创折角文档图标，程序图标和 PDF 文件关联图标均带有 ChalkViewPDF 标签。
- 保留连续阅读、默认禁止文字选择、单页/双页自动适配与缩放居中。
- 保留全屏逐页放映；右下角控制菜单默认收起，点击按钮可展开翻页与退出操作。
- 完善应用内“关于与开源许可”入口、第三方许可文件和对应源码分发材料。

## 下载说明

- **免安装版**：`ChalkViewPDF-0.2.3-Portable-x64.zip`，完整解压后运行 `ChalkViewPDF.exe`。
- **离线安装版**：`ChalkViewPDF-0.2.3-Setup-x64.exe`，安装后可在 Windows 中选择 PDF 默认打开方式。
- **项目源码**：`ChalkViewPDF-0.2.3-Source.zip`，包含应用代码、固定版本的 PDF.js 资源、测试和许可说明。
- **第三方对应源码**：`ThirdParty-FFmpeg-Electron-45.3.2-Source.zip`，包含 FFmpeg 对应源码、Electron 补丁及构建说明。
- **校验文件**：`ChalkViewPDF-0.2.3-SHA256.txt`。

## 使用提示

使用前请先退出旧版。教学机无需联网，也不需要额外安装 Chrome、Python 或运行环境。

免安装版必须保留解压后的完整文件夹，不能只复制其中的 exe。手写批注继续由 Inkeys 等外部软件处理。

## 开源许可

本项目原创代码和原创图标采用 **MIT** 许可。PDF.js、Electron、Chromium、字体、解码器及工具栏图标保留各自许可，详见发布包中的 `licenses` 目录和 `THIRD_PARTY_NOTICES.txt`。

本程序使用 **FFmpeg（LGPL-2.1-or-later）**；完整对应组件源码、Electron 补丁及构建说明已在本发布页的 `ThirdParty-FFmpeg-Electron-45.3.2-Source.zip` 中一并提供。第三方组件不适用本项目的 MIT 许可。
