# Auto Download Images After Web Clipping

**English** | [简体中文](README_CN.md)

[![GitHub release](https://img.shields.io/github/v/release/hfly2019/obsidian-auto-download-images-after-web-clipping?style=flat-square)](https://github.com/hfly2019/obsidian-auto-download-images-after-web-clipping/releases)
[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue.svg?style=flat-square)](LICENSE)
[![Obsidian Min Version](https://img.shields.io/badge/Obsidian-1.8.7%2B-purple.svg?style=flat-square)](https://obsidian.md)
[![Platform](https://img.shields.io/badge/Platform-Desktop%20%26%20Mobile-brightgreen.svg?style=flat-square)](manifest.json)

Automatically download remote images into your local Obsidian vault after web clipping (works with [Obsidian Web Clipper](https://chromewebstore.google.com/detail/obsidian-web-clipper/cnjifjpddelmedmihgijeibhnjfabmlf), ReadItLater, Omnivore, scripts, and manual pastes), rewriting links cleanly according to your vault settings.

---

## ✨ Key Features

- 🌐 **Cross-Platform & Proxy Friendly (`isDesktopOnly: false`)**:
  - Powered by Obsidian's native `requestUrl` — works on both **Desktop and Mobile (iOS / Android)** with zero Node.js dependencies.
  - Full support for `http://`, `https://`, custom ports, and system proxies (Surge / Clash / VPN).
- 🧩 **Structure-Aware Markdown & HTML Parser**:
  - Accurately skips YAML frontmatter, fenced code blocks (`` ``` `` / `~~~`), and inline code spans so code examples in technical articles are never modified.
  - Supports CommonMark angle-bracket URLs (`![alt](<url>)`), balanced parentheses in URLs (`Foo_(bar).jpg`), escaped alt brackets, linked images (`[![alt](img)](link)`), HTML entity decoding (`&amp;`), lazy-load attributes (`data-src`, `data-original`, `data-actualsrc`), HTML `width` preservation, and safe `\|` escaping inside Markdown tables.
- 🛡️ **Multi-Stage Anti-Hotlink & Resilient Networking**:
  - Resolves page Referer from `source / url / link / original_url / source_url / website / from` (with direct YAML parsing fallback before `metadataCache` catches up).
  - Automatic Referer fallback chain: `pageReferer → built-in CDN domain hints (WeChat / Zhihu / Xiaohongshu / Bilibili / Weibo / X / etc.) → no Referer → image origin`.
  - Detects and bypasses CDNs that return `200 OK` HTML hotlink-block pages; retries `429` / `408` / `5xx` with exponential backoff and `Retry-After`.
  - 10-minute failure TTL for automatic triggers; **manual runs always clear and retry previously failed URLs**.
- 🔬 **Magic-Byte Verification & Concurrency Safety**:
  - Sniffs binary file signatures (PNG, JPEG, GIF, WebP, AVIF, HEIC, BMP, ICO, TIFF, SVG) to reject disguised HTML/JSON error pages and infer true file extensions (including `?wx_fmt=` / `?format=` query hints).
  - Atomic path reservation eliminates concurrent TOCTOU overwrite races; configurable min/max image size guardrails.
- ⚡ **Workflow & Power Features**:
  - Watches both `create` (after `onLayoutReady`) and `modify` events with self-write loop prevention and in-flight reprocess queueing.
  - **Command Palette & Editor Context Menu**: full support for keyboard workflows, mobile, and third-party file explorers (e.g., *Notebook Navigator*).
  - **SHA-256 Deduplication**: reuses identical local images in the target folder instead of saving duplicates; supports `{{hash:8}}` template token.
  - **Status Bar Progress**: live `⬇ AutoDL done/total` indicator (click to cancel ongoing batch runs).
  - **Optional Extra Sources & Compression** (all opt-in, default off):
    - Localize YAML frontmatter cover images (`cover, banner, image, thumbnail`).
    - Decode inline Base64 `data:image/...;base64,...` images into local attachment files.
    - Client-side Canvas compression / conversion to WebP or JPEG with optional max width (automatically skips SVG, GIF, ICO, AVIF, and animated WebP; keeps original if not smaller).

---

## 🚀 Installation

### Via BRAT (Recommended)

1. Install the **BRAT** community plugin in Obsidian.
2. Open BRAT settings → **Add Beta plugin**.
3. Enter `hfly2019/obsidian-auto-download-images-after-web-clipping` and click **Add Plugin**.
4. Enable **Auto Download Images After Web Clipping** in Community Plugins.

### Manual Installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest Release](https://github.com/hfly2019/obsidian-auto-download-images-after-web-clipping/releases/latest).
2. Place them in `<vault>/.obsidian/plugins/auto-download-images-after-web-clipping/`.
3. Reload Obsidian and enable the plugin.

---

## 🎯 Commands & Menus

Open the Command Palette (`Cmd/Ctrl + P`):

- `Download external images in current note`
- `Download external images in current note's folder`
- `Download external images in all watched folders`
- `Clear failed image download cache`
- `Cancel ongoing batch image download`

When **Add right-click menus** is enabled, context entries are also added to both the **File Explorer** (files & folders) and the **Note Editor**.

---

## ⚙️ Configuration

| Setting | Default | Description |
| :--- | :--- | :--- |
| **Watch folders** | `Clippings` | Folders monitored automatically (one per line; use `/` or `*` for the whole vault). |
| **Exclude folders** | *(empty)* | Folders excluded from automatic watching (takes precedence over watch folders). |
| **Trigger on newly created files** | `true` | Watches `create` events after Obsidian layout is ready. |
| **Debounce delay (ms)** | `2000` | Wait time after the last modification before processing. |
| **Image save location** | `Custom path template` | Choose Obsidian settings, custom subfolder, note-name subfolder, or path template. |
| **Path template** | `assets/{{date:YYYYMM}}/{{date:YYYYMMDD}}` | Vault-root path template supporting `{notename}`, `{notepath}`, `{date:FORMAT}`, `{{random:...}}`. |
| **Image filename template** | `att_{{date:YYYYMMDDHHmmss}}_{{random:{length:6}}}` | Filename stem template supporting `{notename}`, `{index:NNN}`, `{date:FORMAT}`, `{{hash:8}}`, `{{random:...}}`. |
| **Deduplicate identical images (SHA-256)** | `true` | Reuses existing attachments with identical SHA-256 hash in the target folder. |
| **Ignore domains / URL patterns** | *(empty)* | Hostnames or `*` wildcard URL patterns to skip (e.g., `img.shields.io`). |
| **Min / Max image size** | `256 B` / `25 MB` | Skips tracking pixels (SVG ≥ 32B exempt) and caps maximum download size. |
| **Request timeout / Concurrency** | `15000 ms` / `3` | Per-request timeout and per-file parallel download limit (`1–10`). |
| **Localize frontmatter cover images** | `false` | Opt-in localization for properties like `cover, banner, image, thumbnail`. |
| **Save Base64 `data:image` locally** | `false` | Opt-in extraction of embedded Base64 images to local files. |
| **Canvas compression / WebP** | `false` | Opt-in WebP/JPEG conversion with configurable quality (`10–100`) and max width. |

### Template Tokens

- `{notename}` / `{{notename}}` — Note basename (sanitized)
- `{notepath}` / `{{notepath}}` — Note's parent folder path (path template)
- `{date:FORMAT}` / `{{date:FORMAT}}` — Date tokens: `YYYY`, `YY`, `MM`, `M`, `DD`, `D`, `HH`, `H`, `mm`, `m`, `ss`, `s`, `SSS`
- `{index:NNN}` / `{{index:NNN}}` — Zero-padded counter (`{index:01}` → `01, 02...`; `{index:000}` → `000, 001...`)
- `{{hash}}` / `{{hash:8}}` — SHA-256 content hash prefix (`1–64` hex chars)
- `{{random:{length:6}}}` — Random `0-9A-Z` string (supports `length`, `digits`, `letters`, `letterCase`)

---

## 🛠️ Development & Testing

```bash
# Install dependencies
npm install

# Run automated unit tests (Node built-in test runner)
npm test

# Production build (TypeScript check + esbuild minify)
npm run build
```

---

## 🙏 Acknowledgements & License

- Maintained by [hfly2019](https://github.com/hfly2019), forked and enhanced from [chenxiccc/obsidian-auto-download-images-after-web-clipping](https://github.com/chenxiccc/obsidian-auto-download-images-after-web-clipping) created by [chenxiccc](https://github.com/chenxiccc).
- `{{date:...}}` and `{{random:{length:6}}}` token semantics are ported from [Custom Attachment Location](https://github.com/mnaoumov/obsidian-custom-attachment-location) (MIT License; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
- Licensed under **GPL-3.0** — see [LICENSE](LICENSE) for full details.
