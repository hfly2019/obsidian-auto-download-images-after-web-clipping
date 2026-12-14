# Auto Download Images After Web Clipping

[English](#english) | [中文](#中文)

---

## English

When you use the [Obsidian Web Clipper](https://chromewebstore.google.com/detail/obsidian-web-clipper/cnjifjpddelmedmihgijeibhnjfabmlf) to save a webpage, images are not saved locally — they remain as remote URLs. This plugin automatically downloads those images and replaces the remote URLs with local references.

### Installation

Install from Obsidian Community Plugins: [Auto Download Images After Web Clipping](https://community.obsidian.md/plugins/auto-download-images-after-web-clipping)

### Features

- Automatically detects new web-clipped markdown files
- Downloads all remote images in the background
- Supports both Markdown image syntax (`![](url)`) and HTML `<img>` tags
- **Hotlink bypass**: Uses the page source URL (from frontmatter) as Referer to bypass CDN hotlink protection
- Desktop only (requires Node.js `https` module)

### Configuration

**Folder Monitoring** — By default, monitors the `Clippings` folder. You can add more folders.

**Image Save Path** — Four modes:
- Follow Obsidian's attachment settings
- Create a subfolder named after the file
- Custom subfolder relative to the file's directory
- Custom path template (from vault root, **default**) — supports `{date:FORMAT}` / `{{date:FORMAT}}`, `{notename}` and `{notepath}` tokens. Default: `assets/{{date:YYYYMM}}/{{date:YYYYMMDD}}`

**Image Filename Template** — Customize the downloaded image filename with tokens:
- `{notename}` — the note's basename
- `{index:NNN}` — zero-padded index; the number of digits is the padding width and the numeric value is the start, e.g. `{index:000}` → 000,001,002… (start from 0) or `{index:001}` → 001,002,003… (start from 1)
- `{date:FORMAT}` / `{{date:FORMAT}}` — download date, e.g. `{{date:YYYYMMDDHHmmss}}` → 20261214213005
- `{{random:{length:6}}}` — a 6-character `0-9A-Z` random string (semantics from *Custom Attachment Location*)
- The file extension is added automatically from the downloaded image's type

Default: `att_{{date:YYYYMMDDHHmmss}}_{{random:{length:6}}}` → e.g. `att_20261214213005_L7JLNO.webp`

---

## 中文

使用 [Obsidian Web Clipper](https://chromewebstore.google.com/detail/obsidian-web-clipper/cnjifjpddelmedmihgijeibhnjfabmlf) 剪藏网页时，图片不会保存到本地，仍然引用在线 URL。此插件会自动下载这些图片并替换为本地引用。

### 安装

从 Obsidian 社区插件市场安装：[Auto Download Images After Web Clipping](https://community.obsidian.md/plugins/auto-download-images-after-web-clipping)

### 功能

- 自动检测新剪藏的 Markdown 文件
- 后台下载文件中所有远程图片
- 支持 Markdown 图片语法和 HTML `<img>` 标签
- **防盗链破解**：使用页面来源 URL（frontmatter 中的 source 字段）作为 Referer，绕过 CDN 防盗链
- 仅桌面端（依赖 Node.js `https` 模块）

### 配置

**文件夹监听** — 默认监听 `Clippings` 文件夹，可添加更多。

**图片保存路径** — 四种模式：
- 跟随 Obsidian 附件设置
- 创建与文件同名的子文件夹
- 文件所在目录下的自定义子文件夹
- 自定义路径模板（从 vault 根目录开始，**默认**）—— 支持 `{date:格式}` / `{{date:格式}}`、`{notename}` 与 `{notepath}` 占位符。默认：`assets/{{date:YYYYMM}}/{{date:YYYYMMDD}}`

**图片文件名模板** — 用占位符自定义下载后的图片文件名：
- `{notename}` —— 笔记名（不含扩展名）
- `{index:NNN}` —— 补零序号；位数即补零宽度，数值即起始值。例如 `{index:000}` → 000,001,002…（从 0 开始）；`{index:001}` → 001,002,003…（从 1 开始）
- `{date:格式}` / `{{date:格式}}` —— 下载日期，例如 `{{date:YYYYMMDDHHmmss}}` → 20261214213005
- `{{random:{length:6}}}` —— 6 位 `0-9A-Z` 随机串（语义借鉴自 *Custom Attachment Location*）
- 文件扩展名根据下载图片的实际类型自动追加

默认：`att_{{date:YYYYMMDDHHmmss}}_{{random:{length:6}}}` → 例如 `att_20261214213005_L7JLNO.webp`

---

## 🙏 致谢与修复说明 / Acknowledgements

本仓库是 [chenxiccc/obsidian-auto-download-images-after-web-clipping](https://github.com/chenxiccc/obsidian-auto-download-images-after-web-clipping) 的 fork，由原作者 [chenxiccc](https://github.com/chenxiccc) 创建并维护，遵循 **GPL-3.0** 许可证（fork 已完整保留原许可证与提交历史）。

附件路径／命名 token 的 `{{date:...}}` 与 `{{random:{length:6}}}` 语义借鉴自 [Custom Attachment Location](https://github.com/mnaoumov/obsidian-custom-attachment-location)，由 [RainCat1998](https://github.com/RainCat1998) 创建、[Michael Naumov / mnaoumov](https://github.com/mnaoumov) 维护（MIT 许可证）。

**修复原因：** 原版默认使用 `obsidian` 附件模式、`_global/assets/{date:YYYY-MM}` 路径和 `{notename}-{index:1}` 文件名，且模板引擎只识别单花括号与 `{index:...}`，与知识库的附件规范不一致。本次将默认值改为 `assets/{{date:YYYYMM}}/{{date:YYYYMMDD}}` 与 `att_{{date:YYYYMMDDHHmmss}}_{{random:{length:6}}}`，并移植了参考插件的 token 行为（6 位 `0-9A-Z` 随机串），使剪藏图片严格落入规范目录与命名。上游 MIT 版权与许可声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
