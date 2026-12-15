import { getLanguage } from 'obsidian';

export interface TranslationMap {
  settingTitle: string;
  pluginDescription: string;

  sectionGeneral: string;
  sectionStorage: string;
  sectionNetwork: string;
  sectionExtraSources: string;
  sectionCompression: string;
  sectionActions: string;

  langSettingName: string;
  langSettingDesc: string;
  langAuto: string;
  langEn: string;
  langZh: string;

  folderSettingName: string;
  folderSettingDesc: string;
  folderPlaceholder: string;

  excludeFolderSettingName: string;
  excludeFolderSettingDesc: string;
  excludeFolderPlaceholder: string;

  autoWatchCreateSettingName: string;
  autoWatchCreateSettingDesc: string;

  delaySettingName: string;
  delaySettingDesc: string;

  pathModeSettingName: string;
  pathModeSettingDesc: string;
  pathModeObsidian: string;
  pathModeCustom: string;
  pathModeSameName: string;
  pathModeCustomTemplate: string;
  customFolderSettingName: string;
  customFolderSettingDesc: string;
  customFolderPlaceholder: string;
  customTemplateFolderSettingName: string;
  customTemplateFolderSettingDesc: string;
  customTemplateFolderPlaceholder: string;
  imageNameTemplateSettingName: string;
  imageNameTemplateSettingDesc: string;
  imageNameTemplatePlaceholder: string;
  keepOriginalNameSettingName: string;
  keepOriginalNameSettingDesc: string;
  dedupSettingName: string;
  dedupSettingDesc: string;
  previewLabel: (preview: string) => string;
  previewNoteName: string;
  previewNotePath: string;

  ignoreDomainsSettingName: string;
  ignoreDomainsSettingDesc: string;
  ignoreDomainsPlaceholder: string;
  minBytesSettingName: string;
  minBytesSettingDesc: string;
  maxSizeMBSettingName: string;
  maxSizeMBSettingDesc: string;
  timeoutSettingName: string;
  timeoutSettingDesc: string;
  concurrencySettingName: string;
  concurrencySettingDesc: string;

  localizeFrontmatterSettingName: string;
  localizeFrontmatterSettingDesc: string;
  frontmatterPropsSettingName: string;
  frontmatterPropsSettingDesc: string;
  frontmatterPropsPlaceholder: string;
  localizeBase64SettingName: string;
  localizeBase64SettingDesc: string;

  enableCompressionSettingName: string;
  enableCompressionSettingDesc: string;
  compressionFormatSettingName: string;
  compressionFormatSettingDesc: string;
  compressionQualitySettingName: string;
  compressionQualitySettingDesc: string;
  compressionMaxWidthSettingName: string;
  compressionMaxWidthSettingDesc: string;

  contextMenuSettingName: string;
  contextMenuSettingDesc: string;
  menuDownloadFolder: string;
  menuDownloadFile: string;

  cmdDownloadCurrentFile: string;
  cmdDownloadCurrentFolder: string;
  cmdDownloadWatchedFolders: string;
  cmdClearFailedCache: string;
  cmdCancelBatch: string;

  confirmTitle: string;
  confirmBody: (files: number, images: number, name: string) => string;
  confirm: string;
  cancel: string;
  noticeFolderEmpty: (name: string) => string;
  noticeNoExternal: (name: string) => string;
  noticeNoActiveFile: string;
  noticeCancelled: string;
  noticeBatchAlreadyRunning: string;
  noticeBatchCancelling: string;
  noticeBatchDone: (name: string, saved: number, reused: number, failed: number) => string;
  noticeBatchProgress: (done: number, total: number, name: string) => string;
  noticeCacheCleared: (count: number) => string;

  noticeSuccess: (saved: number, reused: number, name: string) => string;
  noticePartial: (ok: number, fail: number, name: string) => string;
  noticeWriteError: (name: string) => string;
  statusDownloading: (done: number, total: number) => string;
  statusCancelTooltip: string;

  consoleFailedUrls: string;
  consoleReadError: string;
  consoleWriteBackError: string;
  consoleKeepOriginal: (url: string, reason: string) => string;
  consoleWriteFailed: (path: string, err: unknown) => string;
  consoleRefererResolved: (referer: string) => string;
  consoleRefererFallback: string;
  consoleLoaded: (folders: string) => string;
}

export const TRANSLATIONS: Record<string, TranslationMap> = {
  en: {
    settingTitle: 'Auto Download Images After Clipping',
    pluginDescription: 'Automatically download remote images to local vault after web clipping.',

    sectionGeneral: 'General & Watching',
    sectionStorage: 'Save Location & Naming',
    sectionNetwork: 'Network & Filtering',
    sectionExtraSources: 'Extra Image Sources',
    sectionCompression: 'Image Compression (Optional)',
    sectionActions: 'Menus & Actions',

    langSettingName: 'Language',
    langSettingDesc: 'Interface language. "Auto" follows Obsidian\'s language setting.',
    langAuto: 'Auto',
    langEn: 'English',
    langZh: '简体中文',

    folderSettingName: 'Watch folders',
    folderSettingDesc:
      'Automatically download images when a .md file in these folders is created or modified. One path per line relative to vault root (use / or * to watch the entire vault).',
    folderPlaceholder: 'Clippings\nReadItLater/Articles',

    excludeFolderSettingName: 'Exclude folders',
    excludeFolderSettingDesc:
      'Skip automatic watching for files inside these folders (takes precedence over watch folders). One path per line.',
    excludeFolderPlaceholder: 'Templates\n90_Archives',

    autoWatchCreateSettingName: 'Trigger on newly created files',
    autoWatchCreateSettingDesc:
      'Also watch vault "create" events (registered after Obsidian layout is ready) so single-shot clipped files are never missed.',

    delaySettingName: 'Debounce delay (ms)',
    delaySettingDesc:
      'Wait this long after the last modification before processing. Increase if images are missed while a clipper is still writing.',

    pathModeSettingName: 'Image save location',
    pathModeSettingDesc: 'Where to save downloaded images.',
    pathModeObsidian: 'Follow Obsidian settings',
    pathModeCustom: 'Custom subfolder under the same directory as the note',
    pathModeSameName: 'Subfolder with the same name as the note (under the same directory)',
    pathModeCustomTemplate: 'Custom path template',
    customFolderSettingName: 'Subfolder name',
    customFolderSettingDesc: 'Folder name relative to the note\'s directory. Default: attachments',
    customFolderPlaceholder: 'attachments',
    customTemplateFolderSettingName: 'Path template',
    customTemplateFolderSettingDesc:
      'Path from vault root. Supports {notename} / {{notename}}, {notepath} / {{notepath}}, {date:FORMAT} / {{date:FORMAT}}, and {{random:{length:6}}}.',
    customTemplateFolderPlaceholder: 'assets/{{date:YYYYMM}}/{{date:YYYYMMDD}}',
    imageNameTemplateSettingName: 'Image filename template',
    imageNameTemplateSettingDesc:
      'Supports {notename} / {{notename}}, {index:NNN}, {date:FORMAT} / {{date:FORMAT}}, {{hash:8}} (SHA-256 prefix), and {{random:{length:6}}}. Extension is detected automatically.',
    imageNameTemplatePlaceholder: 'att_{{date:YYYYMMDDHHmmss}}_{{random:{length:6}}}',
    keepOriginalNameSettingName: 'Keep original note name',
    keepOriginalNameSettingDesc:
      'Preserve spaces in note names instead of replacing with dashes. Illegal filesystem characters (\\ / : * ? " < > |) are always replaced.',
    dedupSettingName: 'Deduplicate identical images (SHA-256)',
    dedupSettingDesc:
      'Reuse an existing local file in the target folder when downloaded image bytes have an identical SHA-256 hash.',
    previewLabel: (preview) => `→ ${preview}`,
    previewNoteName: 'Note name',
    previewNotePath: 'note/folder',

    ignoreDomainsSettingName: 'Ignore domains / URL patterns',
    ignoreDomainsSettingDesc:
      'Skip downloading images matching these hostnames or URL patterns (supports * wildcard). One per line, e.g. img.shields.io',
    ignoreDomainsPlaceholder: 'img.shields.io\nbadgen.net',
    minBytesSettingName: 'Minimum image size (bytes)',
    minBytesSettingDesc:
      'Skip tiny images below this size (likely 1×1 tracking pixels). Valid SVG files ≥ 32B are exempt. Default: 256.',
    maxSizeMBSettingName: 'Maximum image size (MB)',
    maxSizeMBSettingDesc: 'Safety cap per image to prevent memory spikes. Default: 25 MB.',
    timeoutSettingName: 'Request timeout (ms)',
    timeoutSettingDesc: 'Abort a single HTTP attempt if it takes longer than this. Default: 15000 ms.',
    concurrencySettingName: 'Download concurrency',
    concurrencySettingDesc: 'Maximum images downloaded in parallel per file (1–10). Default: 3.',

    localizeFrontmatterSettingName: 'Localize frontmatter cover images',
    localizeFrontmatterSettingDesc:
      'Download remote image URLs in selected YAML frontmatter properties (such as cover/banner) and replace them with local links.',
    frontmatterPropsSettingName: 'Frontmatter image properties',
    frontmatterPropsSettingDesc:
      'Comma- or newline-separated property names to localize. Avoid adding webpage keys like source or url.',
    frontmatterPropsPlaceholder: 'cover, banner, image, thumbnail',
    localizeBase64SettingName: 'Save embedded Base64 data:image locally',
    localizeBase64SettingDesc:
      'Decode inline data:image/...;base64,... images into local attachment files to keep notes fast and lightweight.',

    enableCompressionSettingName: 'Compress / convert images via Canvas',
    enableCompressionSettingDesc:
      'Convert downloaded raster images (PNG/JPG/BMP/static WebP) using browser Canvas. Automatically skips SVG, GIF, ICO, AVIF, and animated WebP, and keeps the original if not smaller.',
    compressionFormatSettingName: 'Target format',
    compressionFormatSettingDesc: 'Output format for compressed images.',
    compressionQualitySettingName: 'Compression quality (10–100)',
    compressionQualitySettingDesc: 'Higher values preserve more detail with larger files. Default: 85.',
    compressionMaxWidthSettingName: 'Max width (px, 0 = original)',
    compressionMaxWidthSettingDesc: 'Proportionally downscale images wider than this value. 0 keeps original dimensions.',

    contextMenuSettingName: 'Add right-click menus',
    contextMenuSettingDesc:
      'Add "Download external images" entries to file explorer and editor right-click menus (Command Palette commands are always available).',
    menuDownloadFolder: 'Download external images in this folder',
    menuDownloadFile: 'Download external images in this file',

    cmdDownloadCurrentFile: 'Download external images in current note',
    cmdDownloadCurrentFolder: 'Download external images in current note\'s folder',
    cmdDownloadWatchedFolders: 'Download external images in all watched folders',
    cmdClearFailedCache: 'Clear failed image download cache',
    cmdCancelBatch: 'Cancel ongoing batch image download',

    confirmTitle: 'Confirm download',
    confirmBody: (files, images, name) =>
      `Found ${images} external image(s) across ${files} markdown file(s) under "${name}". Download them all?`,
    confirm: 'Download',
    cancel: 'Cancel',
    noticeFolderEmpty: (name) => `No markdown files under "${name}"`,
    noticeNoExternal: (name) => `No external images found in "${name}"`,
    noticeNoActiveFile: 'No active Markdown note found',
    noticeCancelled: 'Cancelled',
    noticeBatchAlreadyRunning: 'A batch image download is already in progress',
    noticeBatchCancelling: 'Cancelling batch download after current file(s)...',
    noticeBatchDone: (name, saved, reused, failed) => {
      const reusedPart = reused > 0 ? `, ${reused} reused` : '';
      const failedPart = failed > 0 ? `, ${failed} failed` : '';
      return `✅ Finished "${name}": ${saved} downloaded${reusedPart}${failedPart}`;
    },
    noticeBatchProgress: (done, total, name) =>
      `Downloading external images in "${name}": ${done}/${total} file(s)...`,
    noticeCacheCleared: (count) => `Cleared ${count} cached failed URL(s)`,

    noticeSuccess: (saved, reused, name) => {
      if (reused > 0 && saved === 0) return `✅ Reused ${reused} local image(s) — ${name}`;
      if (reused > 0) return `✅ Downloaded ${saved} image(s), reused ${reused} — ${name}`;
      return `✅ Downloaded ${saved} image(s) — ${name}`;
    },
    noticePartial: (ok, fail, name) =>
      `⚠️ ${name}: ${ok} succeeded, ${fail} failed (original links kept)`,
    noticeWriteError: (name) => `[AutoDL] Failed to write back to ${name}, check console`,
    statusDownloading: (done, total) => `⬇ AutoDL ${done}/${total}`,
    statusCancelTooltip: 'Click to cancel ongoing batch image download',

    consoleFailedUrls: 'The following images failed to download (original links kept):',
    consoleReadError: 'Failed to read file:',
    consoleWriteBackError: 'Failed to write back md file:',
    consoleKeepOriginal: (url, reason) => `[AutoDL] Download failed (${reason}), keeping original link: ${url}`,
    consoleWriteFailed: (path, err) => `[AutoDL] Write failed ${path}: ${String(err)}`,
    consoleRefererResolved: (referer) => `[AutoDL] Referer resolved from page source: ${referer}`,
    consoleRefererFallback: '[AutoDL] No page referer found, falling back to domain/no-referer/origin chain',
    consoleLoaded: (folders) => `Auto Download Images After Clipping: started, watching → ${folders}`,
  },

  zh: {
    settingTitle: '剪藏后自动下载图片',
    pluginDescription: '网页剪藏后，自动将文中的远程图片下载到本地 vault（支持系统代理与移动端）。',

    sectionGeneral: '常规与监听规则',
    sectionStorage: '保存位置与命名',
    sectionNetwork: '网络与过滤',
    sectionExtraSources: '额外图片来源',
    sectionCompression: '图片压缩（可选）',
    sectionActions: '菜单与交互',

    langSettingName: '语言',
    langSettingDesc: '界面语言。选择「自动」时跟随 Obsidian 的语言设置。',
    langAuto: '自动',
    langEn: 'English',
    langZh: '简体中文',

    folderSettingName: '监听文件夹',
    folderSettingDesc:
      '在这些文件夹内的 .md 文件创建或写入后自动下载图片。每行一个相对于库根目录的路径（填 / 或 * 表示监听全库）。',
    folderPlaceholder: 'Clippings\nReadItLater/Articles',

    excludeFolderSettingName: '排除文件夹',
    excludeFolderSettingDesc:
      '这些文件夹内的文件不会触发自动下载（优先级高于监听文件夹），每行一个路径。',
    excludeFolderPlaceholder: 'Templates\n90_Archives',

    autoWatchCreateSettingName: '监听新建文件（create 事件）',
    autoWatchCreateSettingDesc:
      '在 Obsidian 布局就绪后同时监听新建文件事件，避免一次性落盘的剪藏文件漏下载。',

    delaySettingName: '防抖延迟（毫秒）',
    delaySettingDesc:
      '文件最后一次修改后等待此时长再开始处理。若剪藏器写入较慢导致漏图，可适当调大。',

    pathModeSettingName: '图片保存位置',
    pathModeSettingDesc: '下载的图片保存到哪里。',
    pathModeObsidian: '跟随 Obsidian 设置',
    pathModeCustom: '笔记所在目录下的指定子文件夹',
    pathModeSameName: '笔记所在目录下与笔记同名的子文件夹',
    pathModeCustomTemplate: '自定义路径模板',
    customFolderSettingName: '子文件夹名称',
    customFolderSettingDesc: '相对于笔记所在目录的子文件夹名称，默认为 attachments',
    customFolderPlaceholder: 'attachments',
    customTemplateFolderSettingName: '路径模板',
    customTemplateFolderSettingDesc:
      '从库根目录开始的路径。支持 {notename} / {{notename}}、{notepath} / {{notepath}}、{date:格式} / {{date:格式}} 与 {{random:{length:6}}}。',
    customTemplateFolderPlaceholder: 'assets/{{date:YYYYMM}}/{{date:YYYYMMDD}}',
    imageNameTemplateSettingName: '图片文件名模板',
    imageNameTemplateSettingDesc:
      '支持 {notename} / {{notename}}、{index:NNN}、{date:格式} / {{date:格式}}、{{hash:8}}（SHA-256 前缀）与 {{random:{length:6}}}。后缀名自动识别。',
    imageNameTemplatePlaceholder: 'att_{{date:YYYYMMDDHHmmss}}_{{random:{length:6}}}',
    keepOriginalNameSettingName: '保持原始笔记名',
    keepOriginalNameSettingDesc:
      '开启后保留笔记名中的空格，不再转为短横。文件系统非法字符（\\ / : * ? " < > |）始终会被替换。',
    dedupSettingName: '相同图片内容去重（SHA-256）',
    dedupSettingDesc:
      '下载图片字节与目标目录已有文件 SHA-256 相同时，直接复用已有附件，避免重复保存相同头像或图标。',
    previewLabel: (preview) => `→ ${preview}`,
    previewNoteName: '笔记名',
    previewNotePath: '笔记文件夹',

    ignoreDomainsSettingName: '忽略域名 / URL 规则',
    ignoreDomainsSettingDesc:
      '匹配这些域名或 URL 规则（支持 * 通配符）的图片将跳过下载，每行一条，如 img.shields.io',
    ignoreDomainsPlaceholder: 'img.shields.io\nbadgen.net',
    minBytesSettingName: '最小图片体积（字节）',
    minBytesSettingDesc:
      '跳过小于此字节数的极小图片（疑似 1×1 追踪像素）。合法 SVG（≥32B）自动豁免。默认 256。',
    maxSizeMBSettingName: '最大图片体积（MB）',
    maxSizeMBSettingDesc: '单张图片体积上限，防止误下超大文件导致内存溢出。默认 25 MB。',
    timeoutSettingName: '单次请求超时（毫秒）',
    timeoutSettingDesc: '单次 HTTP 下载超时时间。默认 15000 毫秒。',
    concurrencySettingName: '下载并发数',
    concurrencySettingDesc: '单篇笔记内同时下载的最大图片数量（1–10）。默认 3。',

    localizeFrontmatterSettingName: '本地化 Frontmatter 封面图',
    localizeFrontmatterSettingDesc:
      '下载 YAML Frontmatter 指定属性（如 cover、banner、image）中的远程封面图并替换为本地链接。',
    frontmatterPropsSettingName: 'Frontmatter 图片属性名',
    frontmatterPropsSettingDesc:
      '逗号或换行分隔的属性名列表。请勿填入 source 或 url 等网页来源字段。',
    frontmatterPropsPlaceholder: 'cover, banner, image, thumbnail',
    localizeBase64SettingName: '将内嵌 Base64 图片转存为本地文件',
    localizeBase64SettingDesc:
      '把正文中的 data:image/...;base64,... 内嵌图片解码保存到本地附件目录，避免笔记体积膨胀卡顿。',

    enableCompressionSettingName: '开启 Canvas 图片压缩 / 转格式',
    enableCompressionSettingDesc:
      '对下载的位图（PNG/JPG/BMP/静态 WebP）用浏览器 Canvas 压缩或转码。自动跳过 SVG、GIF、ICO、AVIF 与动态 WebP；若未缩放且体积未变小则保留原图。',
    compressionFormatSettingName: '目标格式',
    compressionFormatSettingDesc: '压缩后的输出图片格式。',
    compressionQualitySettingName: '压缩质量（10–100）',
    compressionQualitySettingDesc: '数值越高画质越好、体积越大。默认 85。',
    compressionMaxWidthSettingName: '最大宽度（像素，0 表示不缩放）',
    compressionMaxWidthSettingDesc: '宽度超过此值时按比例等比缩小，0 表示保持原始尺寸。',

    contextMenuSettingName: '添加右键菜单',
    contextMenuSettingDesc:
      '给文件列表与编辑器增加「下载外部图片」右键菜单（命令面板指令始终可用，兼容 Notebook Navigator 等第三方文件树）。',
    menuDownloadFolder: '下载该文件夹的外部图片',
    menuDownloadFile: '下载该文件的外部图片',

    cmdDownloadCurrentFile: '下载当前笔记的外部图片',
    cmdDownloadCurrentFolder: '下载当前笔记所在文件夹的外部图片',
    cmdDownloadWatchedFolders: '下载所有监听文件夹的外部图片',
    cmdClearFailedCache: '清空下载失败 URL 缓存',
    cmdCancelBatch: '取消正在进行的批量图片下载',

    confirmTitle: '确认下载',
    confirmBody: (files, images, name) =>
      `在「${name}」下发现 ${images} 张外部图片，分布于 ${files} 个 Markdown 文件。是否全部下载？`,
    confirm: '下载',
    cancel: '取消',
    noticeFolderEmpty: (name) => `「${name}」下没有 Markdown 文件`,
    noticeNoExternal: (name) => `「${name}」中没有可下载的外部图片`,
    noticeNoActiveFile: '当前没有打开的 Markdown 笔记',
    noticeCancelled: '已取消',
    noticeBatchAlreadyRunning: '当前已有批量图片下载任务正在运行',
    noticeBatchCancelling: '正在取消批量下载，等待当前文件收尾……',
    noticeBatchDone: (name, saved, reused, failed) => {
      const reusedPart = reused > 0 ? `，复用 ${reused} 张` : '';
      const failedPart = failed > 0 ? `，失败 ${failed} 张` : '';
      return `✅ 「${name}」处理完成：下载 ${saved} 张${reusedPart}${failedPart}`;
    },
    noticeBatchProgress: (done, total, name) =>
      `正在下载「${name}」中的外部图片：${done}/${total} 个文件已完成……`,
    noticeCacheCleared: (count) => `已清空 ${count} 条下载失败 URL 缓存`,

    noticeSuccess: (saved, reused, name) => {
      if (reused > 0 && saved === 0) return `✅ 已复用本地图片：${reused} 张（${name}）`;
      if (reused > 0) return `✅ 图片下载完成：${saved} 张，复用 ${reused} 张（${name}）`;
      return `✅ 图片下载完成：${saved} 张（${name}）`;
    },
    noticePartial: (ok, fail, name) =>
      `⚠️ ${name}：${ok} 张成功，${fail} 张失败（已保留原始链接）`,
    noticeWriteError: (name) => `[AutoDL] 写回 ${name} 失败，请查看控制台日志`,
    statusDownloading: (done, total) => `⬇ AutoDL ${done}/${total}`,
    statusCancelTooltip: '点击取消正在进行的批量图片下载',

    consoleFailedUrls: '以下图片下载失败，已保留原始链接：',
    consoleReadError: '读取文件失败:',
    consoleWriteBackError: '写回 md 文件失败:',
    consoleKeepOriginal: (url, reason) => `[AutoDL] 下载失败（${reason}），保留原始链接: ${url}`,
    consoleWriteFailed: (path, err) => `[AutoDL] 写入文件失败 ${path}: ${String(err)}`,
    consoleRefererResolved: (referer) => `[AutoDL] 已从页面来源提取 Referer: ${referer}`,
    consoleRefererFallback: '[AutoDL] 未找到页面 Referer，将依次尝试站点映射 / 无 Referer / 图片 Origin',
    consoleLoaded: (folders) => `剪藏后自动下载图片：已启动，监听文件夹 → ${folders}`,
  },
};

export function detectObsidianLang(): string {
  const lang = getLanguage();
  return lang.startsWith('zh') ? 'zh' : 'en';
}
