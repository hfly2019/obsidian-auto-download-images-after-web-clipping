# 剪藏后自动下载图片 (Auto Download Images After Web Clipping)

[English](README.md) | **简体中文**

[![GitHub release](https://img.shields.io/github/v/release/hfly2019/obsidian-auto-download-images-after-web-clipping?style=flat-square)](https://github.com/hfly2019/obsidian-auto-download-images-after-web-clipping/releases)
[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue.svg?style=flat-square)](LICENSE)
[![Obsidian Min Version](https://img.shields.io/badge/Obsidian-1.8.7%2B-purple.svg?style=flat-square)](https://obsidian.md)
[![Platform](https://img.shields.io/badge/Platform-Desktop%20%26%20Mobile-brightgreen.svg?style=flat-square)](manifest.json)

使用 [Obsidian Web Clipper](https://chromewebstore.google.com/detail/obsidian-web-clipper/cnjifjpddelmedmihgijeibhnjfabmlf)、ReadItLater、Omnivore 等工具剪藏网页后，自动将笔记中的远程图片下载到本地 Obsidian 库，并严格按照你的库链接与附件规范重写引用，防止外链失效或被防盗链屏蔽。

---

## ✨ 核心特性

- 🌐 **跨平台与系统代理原生支持（`isDesktopOnly: false`）**：
  - 底层全面基于 Obsidian 原生 `requestUrl`，零 Node.js 依赖，同时支持 **桌面端与移动端（iOS / Android）**。
  - 完整支持 `http://`、`https://`、自定义端口，并自动走系统代理（Surge / Clash / VPN）。
- 🧩 **结构感知 Markdown / HTML 解析器**：
  - 精准跳过 YAML Frontmatter、围栏代码块（`` ``` `` / `~~~`）与行内代码，绝不误改技术文章中的示例代码。
  - 支持 CommonMark 尖括号链接（`![alt](<url>)`）、URL 内平衡括号（如 `Foo_(bar).jpg`）、转义 alt 方括号、带链接图片（`[![alt](img)](link)`）、HTML 实体解码（`&amp;`）、微信/知乎等懒加载属性（`data-src` / `data-original` / `data-actualsrc`）、保留 HTML `width` 宽度属性，以及 Markdown 表格内 wikilink 自动转义 `\|`。
- 🛡️ **多级防盗链破解与网络容错**：
  - 自动从 `source / url / link / original_url / source_url / website / from` 提取页面 Referer，并在新剪藏文件尚未建完 `metadataCache` 时直接解析正文 YAML 兜底。
  - 多级 Referer 尝试链：`页面来源 → 内置主流站点映射（微信/知乎/小红书/B站/微博/X 等）→ 无 Referer → 图片自身 Origin`。
  - 自动识别并绕过返回 `200 OK` HTML 防盗链拦截页的 CDN；对 `429` / `408` / `5xx` 进行指数退避重试并遵循 `Retry-After`。
  - 自动监听失败缓存 10 分钟过期；**手动触发下载时始终清空并重试历史失败链接**。
- 🔬 **二进制魔数校验与并发写入安全**：
  - 基于文件头魔数识别 PNG、JPEG、GIF、WebP、AVIF、HEIC、BMP、ICO、TIFF、SVG，拒绝伪装成图片的 HTML/JSON 拦截页，并结合 `?wx_fmt=` / `?format=` 查询参数推导准确后缀。
  - 原子路径预占机制彻底消除并发写入撞名覆盖风险；支持配置最小/最大图片体积护栏。
- ⚡ **高效工作流与进阶能力**：
  - 在 Obsidian 布局就绪后同时监听 `create` 与 `modify` 事件，带自写防回环与下载中编辑自动排队重跑机制。
  - **命令面板 + 编辑器右键菜单**：全面支持快捷键、移动端及 *Notebook Navigator* 等第三方文件树插件。
  - **SHA-256 同内容去重**：目标目录已存在相同字节图片时直接复用，不重复落盘；支持 `{{hash:8}}` 模板占位符。
  - **状态栏实时进度**：下载中显示 `⬇ AutoDL 已完成/总数`（批量下载时点击可直接取消）。
  - **可选扩展能力（默认关闭，按需开启）**：
    - 本地化 YAML Frontmatter 封面图（如 `cover, banner, image, thumbnail`）。
    - 将内嵌 Base64 `data:image/...;base64,...` 图片解码存为本地附件，减小笔记体积。
    - 浏览器 Canvas 端到端图片压缩 / 转 WebP 或 JPEG（支持自定义质量与最大宽度；自动跳过 SVG、GIF、ICO、AVIF 与动态 WebP；未缩放且体积未变小时自动保留原图）。

---

## 🚀 安装方法

### 通过 BRAT 安装（推荐）

1. 在 Obsidian 社区插件市场安装并启用 **BRAT**。
2. 打开 BRAT 设置 → 点击 **Add Beta plugin**。
3. 输入 `hfly2019/obsidian-auto-download-images-after-web-clipping` 并添加。
4. 在社区插件列表中启用 **Auto Download Images After Web Clipping**。

### 手动安装

1. 从 [最新 Release](https://github.com/hfly2019/obsidian-auto-download-images-after-web-clipping/releases/latest) 下载 `main.js`、`manifest.json` 和 `styles.css`。
2. 放入 `<你的库>/.obsidian/plugins/auto-download-images-after-web-clipping/` 目录。
3. 重启或重载 Obsidian 并启用插件。

---

## 🎯 命令面板与右键菜单

打开命令面板（<kbd>Cmd/Ctrl</kbd> + <kbd>P</kbd>）：

- `下载当前笔记的外部图片`
- `下载当前笔记所在文件夹的外部图片`
- `下载所有监听文件夹的外部图片`
- `清空下载失败 URL 缓存`
- `取消正在进行的批量图片下载`

在设置中开启 **添加右键菜单** 后，文件浏览器（文件/文件夹）与笔记编辑器右键菜单中也会出现对应入口。

---

## ⚙️ 配置说明

| 设置项 | 默认值 | 说明 |
| :--- | :--- | :--- |
| **监听文件夹** | `Clippings` | 自动监听的目录（每行一个相对库根目录路径；填 `/` 或 `*` 表示监听全库）。 |
| **排除文件夹** | *(空)* | 跳过自动监听的目录（优先级高于监听文件夹）。 |
| **监听新建文件（create）** | `true` | Obsidian 布局就绪后同时监听新建文件事件，防止一次性落盘漏下载。 |
| **防抖延迟（毫秒）** | `2000` | 文件最后一次修改后等待的时长。 |
| **图片保存位置** | `自定义路径模板` | 支持跟随 Obsidian 设置、笔记同级子目录、同名子目录、自定义路径模板。 |
| **路径模板** | `assets/{{date:YYYYMM}}/{{date:YYYYMMDD}}` | 从库根目录开始的路径模板，支持 `{notename}`、`{notepath}`、`{date:格式}`、`{{random:...}}`。 |
| **图片文件名模板** | `att_{{date:YYYYMMDDHHmmss}}_{{random:{length:6}}}` | 文件名主干模板，支持 `{notename}`、`{index:NNN}`、`{date:格式}`、`{{hash:8}}`、`{{random:...}}`。 |
| **相同图片内容去重（SHA-256）** | `true` | 目标目录已有同哈希图片时直接复用，避免重复存储相同头像/图标。 |
| **忽略域名 / URL 规则** | *(空)* | 跳过下载的域名或含 `*` 通配符的 URL 规则（如 `img.shields.io`）。 |
| **最小 / 最大图片体积** | `256 B` / `25 MB` | 过滤 1×1 追踪像素（合法 SVG ≥ 32B 豁免），并限制单图体积上限防 OOM。 |
| **请求超时 / 下载并发数** | `15000 ms` / `3` | 单次 HTTP 请求超时时长与单篇笔记并发上限（`1–10`）。 |
| **本地化 Frontmatter 封面图** | `false` | 可选开关：将 `cover, banner, image, thumbnail` 等属性中的远程封面图本地化。 |
| **内嵌 Base64 转存本地** | `false` | 可选开关：将 `data:image/...;base64,...` 解码落盘为本地附件。 |
| **Canvas 图片压缩 / 转 WebP** | `false` | 可选开关：支持 WebP/JPEG 格式、质量（`10–100`）与最大宽度等比缩放。 |

### 支持的模板占位符

- `{notename}` / `{{notename}}` —— 清理后的笔记名（不含扩展名）
- `{notepath}` / `{{notepath}}` —— 笔记所在文件夹路径（路径模板可用）
- `{date:格式}` / `{{date:格式}}` —— 日期格式：`YYYY`、`YY`、`MM`、`M`、`DD`、`D`、`HH`、`H`、`mm`、`m`、`ss`、`s`、`SSS`
- `{index:NNN}` / `{{index:NNN}}` —— 补零序号（如 `{index:01}` → `01, 02…`；`{index:000}` → `000, 001…`）
- `{{hash}}` / `{{hash:8}}` —— 图片内容 SHA-256 前缀（支持 `1–64` 位）
- `{{random:{length:6}}}` —— 随机 `0-9A-Z` 字符串（支持 `length`、`digits`、`letters`、`letterCase`）

---

## 🛠️ 本地开发与测试

```bash
# 安装依赖
npm install

# 运行自动化单元测试（使用 Node 内置测试框架）
npm test

# 生产构建（TypeScript 类型检查 + esbuild 压缩打包）
npm run build
```

---

## 🙏 致谢与开源协议

- 由 [hfly2019](https://github.com/hfly2019) 维护增强，基于 [chenxiccc](https://github.com/chenxiccc) 创建的 [chenxiccc/obsidian-auto-download-images-after-web-clipping](https://github.com/chenxiccc/obsidian-auto-download-images-after-web-clipping) 进行 fork 与重构升级。
- `{{date:...}}` 与 `{{random:{length:6}}}` 占位符语义借鉴自 [Custom Attachment Location](https://github.com/mnaoumov/obsidian-custom-attachment-location)（MIT 许可证，详见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)）。
- 本项目遵循 **GPL-3.0** 开源协议，详见 [LICENSE](LICENSE)。
