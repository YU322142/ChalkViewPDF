# ChalkViewPDF v0.2.4

## 中文

### 本次更新

- 调整原创文档图标的纸张、折角、圆角与色条比例，保留完整的 ChalkViewPDF 标识。
- 修复窗口尺寸受限时，图标导出后被强制拉成正方形而导致的比例异常；改用固定 1024×1024 像素画布直接绘制。
- 同步更新程序和 PDF 文件关联图标，提供 16、20、24、32、40、48、64、128、256 像素九个尺寸。
- 本次更新聚焦图标与导出工具，保留原有中文阅读界面、文字选择开关、双页与缩放居中、默认收起的放映菜单。

### 下载与使用

适用于 Windows 10/11 **64 位**。使用前请先退出旧版。

- **免安装版**：`ChalkViewPDF-0.2.4-Portable-x64.zip`，完整解压后运行 `ChalkViewPDF.exe`，请保留全部配套文件。
- **离线安装版**：`ChalkViewPDF-0.2.4-Setup-x64.exe`，安装后可使用开始菜单和桌面快捷方式，并在 Windows 中选择 PDF 默认打开方式。
- **项目源码**：`ChalkViewPDF-0.2.4-Source.zip`。
- **FFmpeg 对应源码**：`ThirdParty-FFmpeg-Electron-45.3.2-Source.zip`，包含对应组件源码、Electron 补丁和构建说明。
- **SHA256 校验文件**：`ChalkViewPDF-0.2.4-SHA256.txt`。

教学机无需联网或额外安装 Chrome、Python 等运行环境。程序界面仍为中文，程序与文件名使用英文。

### 开源许可

原创代码与原创图标采用 **MIT** 许可；第三方组件保留各自许可。程序使用 **FFmpeg（LGPL-2.1-or-later）**，完整对应源码与本次二进制发布一并提供。详见发布包中的 `licenses` 目录、`licenses/SOURCES.md` 和 `THIRD_PARTY_NOTICES.txt`。

---

## English

### What's new

- Refine the original document icon with balanced paper, fold, corner and label proportions while retaining the full ChalkViewPDF name.
- Fix distorted icon exports when Windows constrains the rendering window. The SVG is now drawn directly onto a fixed 1024×1024 pixel canvas, without stretching a window screenshot.
- Update both the application and PDF association icons in nine sizes: 16, 20, 24, 32, 40, 48, 64, 128 and 256 pixels.
- This update focuses on icons and export tooling. Existing reading, text-selection controls, centered layout/zoom and collapsed-by-default presentation controls are retained.

### Downloads and usage

For Windows 10/11 **x64**. Close the previous version before upgrading.

- **Portable**: `ChalkViewPDF-0.2.4-Portable-x64.zip`. Extract the complete folder and run `ChalkViewPDF.exe`; keep all accompanying files.
- **Offline installer**: `ChalkViewPDF-0.2.4-Setup-x64.exe`. Includes Start menu/desktop shortcuts and Windows PDF application registration.
- **Application source**: `ChalkViewPDF-0.2.4-Source.zip`.
- **Corresponding FFmpeg source**: `ThirdParty-FFmpeg-Electron-45.3.2-Source.zip`, including component source, Electron patches and build guidance.
- **Checksums**: `ChalkViewPDF-0.2.4-SHA256.txt`.

No internet connection or separately installed Chrome/Python runtime is required on the teaching computer. The application interface remains Chinese; application and artifact filenames are English.

### Licensing

Original application code and branding use the **MIT** license. Third-party components retain their respective licenses. This software uses **FFmpeg under LGPL-2.1-or-later**; its complete corresponding component source is provided alongside the binaries on this release page. See the `licenses` directory, `licenses/SOURCES.md` and `THIRD_PARTY_NOTICES.txt` in the distribution.
