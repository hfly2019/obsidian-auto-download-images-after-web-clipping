import {
  MarkdownView,
  Modal,
  Notice,
  Platform,
  Plugin,
  TFile,
  TFolder,
  normalizePath,
  requestUrl,
} from 'obsidian';
import {
  AutoDownloadSettings,
  DEFAULT_SETTINGS,
  FileDownloadStats,
} from './types';
import {
  TRANSLATIONS,
  TranslationMap,
  detectObsidianLang,
} from './i18n';
import { AutoDownloadSettingTab } from './settings';
import {
  formatDateToken,
  formatNameTemplate,
  formatPathTemplate,
  isPathWatched,
  parseFolderLines,
  parseListItems,
  sanitizeFolderName,
  sanitizeNoteName,
  zeroPad,
} from './template';
import {
  applyImageReplacements,
  extractImages,
  extractSourceUrlFromFrontmatter,
  extractUniqueFetchUrls,
} from './parser';
import {
  decodeBase64DataUri,
  sha256Hex,
  validateImagePayload,
} from './validator';
import {
  HttpFetchFn,
  downloadImageWithRetry,
  isUrlIgnored,
} from './downloader';
import { compressImageIfEnabled } from './compressor';

// Re-export helpers for backward compatibility
export { zeroPad, formatDateToken, formatNameTemplate };

const BATCH_FILE_CONCURRENCY = 2;
const BATCH_PROGRESS_INTERVAL = 10;
const FAILED_URL_TTL_MS = 10 * 60 * 1000; // 10 minutes for automatic watch triggers
const SELF_WRITE_IGNORE_MS = 1500;
const MAX_FOLDER_DEDUP_SCAN_FILES = 500;

const IMAGE_EXTENSIONS = new Set([
  'jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'avif', 'bmp', 'ico', 'tif', 'tiff', 'heic', 'heif',
]);

interface ExternalImageScanResult {
  file: TFile;
  content: string;
  imageCount: number;
}

export interface DownloadFileOptions {
  cachedContent?: string;
  manual?: boolean;
  silent?: boolean;
}

async function runWithConcurrency<T>(tasks: Array<() => Promise<T>>, limit: number): Promise<T[]> {
  if (tasks.length === 0) return [];
  const results: T[] = new Array<T>(tasks.length);
  let nextIndex = 0;
  const workerCount = Math.max(1, Math.min(limit, tasks.length));
  async function worker() {
    while (nextIndex < tasks.length) {
      const i = nextIndex++;
      results[i] = await tasks[i]!();
    }
  }
  await Promise.all(Array.from({ length: workerCount }, worker));
  return results;
}

export default class AutoDownloadAttachmentsPlugin extends Plugin {
  settings: AutoDownloadSettings = { ...DEFAULT_SETTINGS };

  // In-flight file lock + pending re-run queue for edits arriving mid-download
  private processingFiles: Set<string> = new Set();
  private pendingReprocess: Set<string> = new Set();

  // Timestamps of our own vault.process write-backs to prevent self-trigger loops
  private selfWriteTimestamps: Map<string, number> = new Map();

  // Session failure cache with TTL (automatic triggers respect TTL; manual triggers always retry)
  private failedUrlTimestamps: Map<string, number> = new Map();

  // Per-file debounce timers
  private debounceTimers: Map<string, number> = new Map();

  // Atomic in-memory path reservation to prevent concurrent TOCTOU overwrites
  private reservedPaths: Set<string> = new Set();

  // Lazy SHA-256 index per target attachment folder (folder -> (sha256 -> filePath))
  private folderHashIndex: Map<string, Map<string, string>> = new Map();
  private folderIndexPromises: Map<string, Promise<Map<string, string>>> = new Map();
  // In-flight deduplicated binary creations keyed by `${folder}\0${hash}` to prevent parallel duplicate writes
  private inflightDedupCreates: Map<string, Promise<{ destPath: string; tfile: TFile }>> = new Map();

  // Status bar progress state & batch cancellation token
  private statusBarEl: HTMLElement | null = null;
  private statusDone = 0;
  private statusTotal = 0;
  private batchRunning = false;
  private activeBatchAbort: { cancelled: boolean } | null = null;

  _resolvedLang = 'en';
  _watchedFolders: string[] = [];
  _excludeFolders: string[] = [];
  _ignoreDomains: string[] = [];
  _frontmatterImageProps: string[] = [];
  _userAgent = '';

  // Cross-platform transport via Obsidian requestUrl (respects system proxy, supports HTTP/HTTPS & Mobile)
  private readonly obsidianFetch: HttpFetchFn = async (params) => {
    const res = await requestUrl({
      url: params.url,
      method: params.method,
      headers: params.headers,
      throw: false,
    });
    return {
      status: res.status,
      headers: res.headers ?? {},
      arrayBuffer: res.arrayBuffer,
    };
  };

  get t(): TranslationMap {
    return TRANSLATIONS[this._resolvedLang] ?? TRANSLATIONS['en']!;
  }

  async onload(): Promise<void> {
    await this.loadSettings();
    this.addSettingTab(new AutoDownloadSettingTab(this.app, this));

    // Status bar progress item (Desktop only — addStatusBarItem is unavailable on Mobile)
    if (!Platform.isMobile) {
      const statusEl = this.addStatusBarItem();
      if (statusEl) {
        this.statusBarEl = statusEl;
        this.statusBarEl.addClass('auto-dl-status-bar', 'auto-dl-status-hidden');
        this.statusBarEl.addEventListener('click', () => {
          if (this.activeBatchAbort && !this.activeBatchAbort.cancelled) {
            this.activeBatchAbort.cancelled = true;
            new Notice(this.t.noticeBatchCancelling);
          }
        });
      }
    }

    // Watch modify events immediately
    this.registerEvent(
      this.app.vault.on('modify', (file) => {
        if (file instanceof TFile) this.handleVaultFileEvent(file, 'modify');
      })
    );

    // Watch create events ONLY after layout is ready (avoids initial vault startup flood)
    this.app.workspace.onLayoutReady(() => {
      this.registerEvent(
        this.app.vault.on('create', (file) => {
          if (file instanceof TFile) this.handleVaultFileEvent(file, 'create');
        })
      );
    });

    // File explorer right-click menu
    this.registerEvent(
      this.app.workspace.on('file-menu', (menu, file) => {
        if (!this.settings.enableContextMenu) return;
        const t = this.t;

        if (file instanceof TFolder) {
          menu.addItem(item => {
            item
              .setTitle(t.menuDownloadFolder)
              .setIcon('download')
              .onClick(() => { void this.downloadFolderExternalImages(file); });
          });
        } else if (file instanceof TFile && file.extension === 'md') {
          menu.addItem(item => {
            item
              .setTitle(t.menuDownloadFile)
              .setIcon('download')
              .onClick(() => { void this.downloadImagesInFile(file, { manual: true }); });
          });
        }
      })
    );

    // Editor right-click menu (works regardless of file explorer plugin, e.g. Notebook Navigator)
    this.registerEvent(
      this.app.workspace.on('editor-menu', (menu, _editor, info) => {
        if (!this.settings.enableContextMenu) return;
        const file = info.file;
        if (!(file instanceof TFile) || file.extension !== 'md') return;
        menu.addItem(item => {
          item
            .setTitle(this.t.menuDownloadFile)
            .setIcon('download')
            .onClick(() => { void this.downloadImagesInFile(file, { manual: true }); });
        });
      })
    );

    // Command Palette commands (always available on Desktop & Mobile, including with Notebook Navigator)
    this.addCommand({
      id: 'download-current-file-images',
      name: this.t.cmdDownloadCurrentFile,
      checkCallback: (checking) => {
        const file = this.getActiveMarkdownFile();
        if (!file) return false;
        if (!checking) {
          void this.downloadImagesInFile(file, { manual: true });
        }
        return true;
      },
    });

    this.addCommand({
      id: 'download-current-folder-images',
      name: this.t.cmdDownloadCurrentFolder,
      checkCallback: (checking) => {
        const file = this.getActiveMarkdownFile();
        const folder = file?.parent;
        if (!folder) return false;
        if (!checking) {
          void this.downloadFolderExternalImages(folder);
        }
        return true;
      },
    });

    this.addCommand({
      id: 'download-watched-folders-images',
      name: this.t.cmdDownloadWatchedFolders,
      callback: () => {
        void this.downloadWatchedFoldersExternalImages();
      },
    });

    this.addCommand({
      id: 'clear-failed-download-cache',
      name: this.t.cmdClearFailedCache,
      callback: () => {
        const count = this.failedUrlTimestamps.size;
        this.failedUrlTimestamps.clear();
        this.folderHashIndex.clear();
        new Notice(this.t.noticeCacheCleared(count));
      },
    });

    this.addCommand({
      id: 'cancel-batch-image-download',
      name: this.t.cmdCancelBatch,
      checkCallback: (checking) => {
        if (!this.activeBatchAbort || this.activeBatchAbort.cancelled) return false;
        if (!checking) {
          this.activeBatchAbort.cancelled = true;
          new Notice(this.t.noticeBatchCancelling);
        }
        return true;
      },
    });

    const folders = this._watchedFolders.join(', ');
    console.debug(this.t.consoleLoaded(folders));
  }

  onunload(): void {
    for (const timer of this.debounceTimers.values()) window.clearTimeout(timer);
    this.debounceTimers.clear();
    if (this.activeBatchAbort) this.activeBatchAbort.cancelled = true;
    this.statusBarEl?.remove();
    this.statusBarEl = null;
  }

  private getActiveMarkdownFile(): TFile | null {
    const view = this.app.workspace.getActiveViewOfType(MarkdownView);
    if (view?.file instanceof TFile && view.file.extension === 'md') return view.file;
    const active = this.app.workspace.getActiveFile();
    return active instanceof TFile && active.extension === 'md' ? active : null;
  }

  private handleVaultFileEvent(file: TFile, kind: 'create' | 'modify'): void {
    if (file.extension !== 'md') return;
    if (kind === 'create' && !this.settings.autoWatchOnCreate) return;
    if (!this.isWatched(file.path)) return;

    // Ignore modify events caused by our own vault.process write-back
    if (kind === 'modify') {
      const lastSelfWrite = this.selfWriteTimestamps.get(file.path);
      if (lastSelfWrite !== undefined) {
        if (Date.now() - lastSelfWrite < SELF_WRITE_IGNORE_MS) return;
        this.selfWriteTimestamps.delete(file.path);
      }
    }

    // If this file is currently being downloaded, queue one clean follow-up pass
    if (this.processingFiles.has(file.path)) {
      this.pendingReprocess.add(file.path);
      return;
    }

    this.scheduleFileDownload(file);
  }

  private scheduleFileDownload(file: TFile): void {
    const scheduledPath = file.path;
    const existing = this.debounceTimers.get(scheduledPath);
    if (existing !== undefined) window.clearTimeout(existing);

    const timer = window.setTimeout(() => {
      this.debounceTimers.delete(scheduledPath);
      // Re-verify file still exists and still matches watch rules (handles rename/move during debounce window)
      if (this.app.vault.getAbstractFileByPath(file.path) !== file) return;
      if (!this.isWatched(file.path)) return;
      void this.downloadImagesInFile(file, { manual: false });
    }, Math.max(0, this.settings.delayMs));
    this.debounceTimers.set(scheduledPath, timer);
  }

  isWatched(filePath: string): boolean {
    return isPathWatched(filePath, this._watchedFolders, this._excludeFolders);
  }

  private getExtractOptions() {
    return {
      includeBase64: this.settings.localizeBase64Images,
      includeFrontmatterProps: this.settings.localizeFrontmatterImages
        ? this._frontmatterImageProps
        : [],
    };
  }

  private isFailedCached(url: string): boolean {
    const ts = this.failedUrlTimestamps.get(url);
    if (ts === undefined) return false;
    if (Date.now() - ts >= FAILED_URL_TTL_MS) {
      this.failedUrlTimestamps.delete(url);
      return false;
    }
    return true;
  }

  private markFailedUrl(url: string): void {
    this.failedUrlTimestamps.set(url, Date.now());
  }

  private updateStatusBar(deltaDone: number, deltaTotal: number): void {
    this.statusDone += deltaDone;
    this.statusTotal += deltaTotal;

    const finished = this.statusTotal <= 0 || this.statusDone >= this.statusTotal;
    if (finished) {
      this.statusDone = 0;
      this.statusTotal = 0;
    }

    if (!this.statusBarEl) return;

    if (finished) {
      this.statusBarEl.addClass('auto-dl-status-hidden');
      this.statusBarEl.removeClass('is-cancellable');
      this.statusBarEl.setText('');
      this.statusBarEl.removeAttribute('aria-label');
      return;
    }

    this.statusBarEl.removeClass('auto-dl-status-hidden');
    this.statusBarEl.setText(this.t.statusDownloading(this.statusDone, this.statusTotal));
    if (this.activeBatchAbort && !this.activeBatchAbort.cancelled) {
      this.statusBarEl.addClass('is-cancellable');
      this.statusBarEl.setAttribute('aria-label', this.t.statusCancelTooltip);
    } else {
      this.statusBarEl.removeClass('is-cancellable');
      this.statusBarEl.removeAttribute('aria-label');
    }
  }

  resolveAttachmentFolder(file: TFile): string {
    const { attachmentPathMode, customAttachmentFolder, customTemplateFolder } = this.settings;
    const rawDir = file.parent?.path ?? '';
    const fileDir = rawDir === '/' ? '' : rawDir;

    switch (attachmentPathMode) {
      case 'obsidian': {
        const vaultWithConfig = this.app.vault as typeof this.app.vault & { getConfig(key: string): unknown };
        const setting = (vaultWithConfig.getConfig('attachmentFolderPath') as string | undefined) ?? 'attachments';
        if (setting === '/' || setting === '') return '';
        if (setting === './') return fileDir ? normalizePath(fileDir) : '';
        if (setting.startsWith('./')) {
          const sub = setting.slice(2);
          return normalizePath(fileDir ? `${fileDir}/${sub}` : sub);
        }
        return normalizePath(setting);
      }
      case 'custom': {
        const subFolder = (customAttachmentFolder || 'attachments').trim();
        return normalizePath(fileDir ? `${fileDir}/${subFolder}` : subFolder);
      }
      case 'samename': {
        const safeName = sanitizeFolderName(file.basename, this.settings.keepOriginalNoteName);
        return normalizePath(fileDir ? `${fileDir}/${safeName}` : safeName);
      }
      case 'customTemplate': {
        return this.formatPathTemplate(
          customTemplateFolder || DEFAULT_SETTINGS.customTemplateFolder,
          file
        );
      }
      default:
        return normalizePath('attachments');
    }
  }

  formatPathTemplate(template: string, file: TFile): string {
    return normalizePath(
      formatPathTemplate(template, {
        noteName: file.basename,
        notePath: file.parent?.path ?? '',
        keepSpaces: this.settings.keepOriginalNoteName,
      })
    );
  }

  formatNameTemplate(template: string, noteName: string, index: number, hash?: string): string {
    return formatNameTemplate(template, noteName, index, this.settings.keepOriginalNoteName, { hash });
  }

  private async getOrBuildFolderHashIndex(folderPath: string): Promise<Map<string, string>> {
    const existing = this.folderHashIndex.get(folderPath);
    if (existing) return existing;

    const inflight = this.folderIndexPromises.get(folderPath);
    if (inflight) return inflight;

    const promise = (async () => {
      try {
        const map = new Map<string, string>();
        const abstract = folderPath
          ? this.app.vault.getAbstractFileByPath(folderPath)
          : this.app.vault.getRoot();

        if (abstract instanceof TFolder) {
          const imageFiles = abstract.children.filter(
            (c): c is TFile => c instanceof TFile && IMAGE_EXTENSIONS.has(c.extension.toLowerCase())
          );
          // Guard against scanning massive flat directories (>500 images) on first hit
          if (imageFiles.length <= MAX_FOLDER_DEDUP_SCAN_FILES) {
            await runWithConcurrency(
              imageFiles.map(tf => async () => {
                try {
                  const buf = await this.app.vault.readBinary(tf);
                  const hash = await sha256Hex(buf);
                  if (!map.has(hash)) map.set(hash, tf.path);
                } catch {
                  // Skip unreadable files
                }
              }),
              4
            );
          }
        }

        this.folderHashIndex.set(folderPath, map);
        return map;
      } finally {
        this.folderIndexPromises.delete(folderPath);
      }
    })();

    this.folderIndexPromises.set(folderPath, promise);
    return promise;
  }

  private async createBinaryUnique(
    folder: string,
    baseName: string,
    buffer: ArrayBuffer
  ): Promise<{ destPath: string; tfile: TFile }> {
    const ext = baseName.match(/\.[^.]+$/)?.[0] ?? '';
    const stem = baseName.slice(0, baseName.length - ext.length);
    const joinFolder = (name: string) =>
      folder && folder !== '/' ? normalizePath(`${folder}/${name}`) : normalizePath(name);

    for (let attempt = 0; attempt <= 100; attempt++) {
      const suffix =
        attempt === 0
          ? ''
          : attempt <= 98
            ? `(${attempt + 1})`
            : `(${Date.now()}_${attempt})`;
      const candidate = joinFolder(`${stem}${suffix}${ext}`);

      if (this.reservedPaths.has(candidate)) continue;
      this.reservedPaths.add(candidate);

      try {
        if (await this.app.vault.adapter.exists(candidate)) {
          continue;
        }
        try {
          const tfile = await this.app.vault.createBinary(candidate, buffer);
          return { destPath: candidate, tfile };
        } catch (err) {
          // If another concurrent writer claimed candidate in the tiny window, retry with next suffix
          // rather than silently overwriting someone else's image!
          if (await this.app.vault.adapter.exists(candidate)) {
            continue;
          }
          throw err;
        }
      } finally {
        this.reservedPaths.delete(candidate);
      }
    }

    throw new Error(`Unable to allocate unique filename for ${baseName} in ${folder}`);
  }

  async downloadImagesInFile(
    file: TFile,
    optionsOrContent?: string | DownloadFileOptions
  ): Promise<FileDownloadStats> {
    const emptyStats: FileDownloadStats = {
      succeeded: 0,
      reused: 0,
      failed: 0,
      skipped: 0,
      failedUrls: [],
    };
    const opts: DownloadFileOptions =
      typeof optionsOrContent === 'string'
        ? { cachedContent: optionsOrContent, manual: true }
        : (optionsOrContent ?? {});
    const manual = opts.manual ?? false;
    const silent = opts.silent ?? false;

    // Capture immutable lock key in case Obsidian mutates file.path during a rename mid-download
    const lockKey = file.path;
    if (this.processingFiles.has(lockKey)) return emptyStats;
    this.processingFiles.add(lockKey);

    const t = this.t;
    let trackedTotal = 0;
    let trackedDone = 0;

    try {
      let content = opts.cachedContent;
      if (content === undefined) {
        try {
          content = await this.app.vault.read(file);
        } catch (err) {
          console.error(t.consoleReadError, err);
          return emptyStats;
        }
      }

      const extractOpts = this.getExtractOptions();
      const allRefs = extractImages(content, extractOpts);
      if (allRefs.length === 0) {
        if (manual && !silent) new Notice(t.noticeNoExternal(file.basename));
        return emptyStats;
      }

      // Deduplicate URLs preserving first-appearance order & filter ignored domains
      const urlMeta = new Map<string, { isDataUri: boolean }>();
      let skippedCount = 0;
      for (const ref of allRefs) {
        if (urlMeta.has(ref.fetchUrl)) continue;
        if (!ref.isDataUri && isUrlIgnored(ref.fetchUrl, this._ignoreDomains)) {
          skippedCount++;
          continue;
        }
        urlMeta.set(ref.fetchUrl, { isDataUri: ref.isDataUri });
      }

      const candidateUrls = [...urlMeta.keys()];

      // Manual triggers ALWAYS clear and retry previously failed URLs
      if (manual) {
        for (const u of candidateUrls) this.failedUrlTimestamps.delete(u);
      }

      const urlsToProcess = manual
        ? candidateUrls
        : candidateUrls.filter(u => !this.isFailedCached(u));

      if (urlsToProcess.length === 0) {
        if (manual && !silent) new Notice(t.noticeNoExternal(file.basename));
        return { ...emptyStats, skipped: skippedCount };
      }

      // Resolve page Referer from metadataCache with direct YAML frontmatter fallback
      const cachedMetadata = this.app.metadataCache.getFileCache(file);
      const pageReferer = extractSourceUrlFromFrontmatter(cachedMetadata?.frontmatter, content);
      if (pageReferer) {
        console.debug(t.consoleRefererResolved(pageReferer));
      } else {
        console.debug(t.consoleRefererFallback);
      }

      const attachmentFolder = this.resolveAttachmentFolder(file);
      await this.ensureFolder(attachmentFolder);

      const folderHashMap = this.settings.deduplicateByHash
        ? await this.getOrBuildFolderHashIndex(attachmentFolder)
        : null;

      const noteName = sanitizeNoteName(file.basename, this.settings.keepOriginalNoteName);
      const maxBytes = Math.max(1, this.settings.maxImageSizeMB) * 1024 * 1024;
      const minBytes = Math.max(0, this.settings.minImageBytes);
      const concurrency = Math.max(1, Math.min(10, this.settings.downloadConcurrency));

      trackedTotal = urlsToProcess.length;
      this.updateStatusBar(0, trackedTotal);

      interface PreparedDownload {
        url: string;
        ok: boolean;
        reason?: string;
        buffer?: ArrayBuffer;
        ext?: string;
        hash?: string;
      }

      const preparedResults = await runWithConcurrency<PreparedDownload>(
        urlsToProcess.map(url => async () => {
          try {
            const meta = urlMeta.get(url);
            let rawBuffer: ArrayBuffer;
            let ext: string;
            let mime: string;
            let isAnimated: boolean;

            if (meta?.isDataUri) {
              const decoded = decodeBase64DataUri(url);
              if (!decoded) {
                return { url, ok: false, reason: 'Invalid base64 data URI' };
              }
              const check = validateImagePayload(decoded.buffer, decoded.mime, 'data-uri', {
                minBytes,
                maxBytes,
              });
              if (!check.valid) {
                return { url, ok: false, reason: `${check.reason}: ${check.detail}` };
              }
              rawBuffer = decoded.buffer;
              ext = check.ext;
              mime = check.mime;
              isAnimated = check.isAnimated;
            } else {
              const res = await downloadImageWithRetry(this.obsidianFetch, url, {
                pageReferer,
                userAgent: this._userAgent,
                timeoutMs: this.settings.requestTimeoutMs,
                minBytes,
                maxBytes,
                onLog: (level, msg) => {
                  if (level === 'warn') console.warn(msg);
                  else console.debug(msg);
                },
              });
              if (!res.ok) {
                return { url, ok: false, reason: res.reason };
              }
              rawBuffer = res.buffer;
              ext = res.ext;
              mime = res.mime;
              isAnimated = res.isAnimated;
            }

            // Optional Canvas compression / WebP conversion
            const finalImg = await compressImageIfEnabled(rawBuffer, ext, mime, isAnimated, {
              enabled: this.settings.enableCompression,
              format: this.settings.compressionFormat,
              quality: this.settings.compressionQuality,
              maxWidth: this.settings.compressionMaxWidth,
            });

            const hash = await sha256Hex(finalImg.buffer);
            return {
              url,
              ok: true,
              buffer: finalImg.buffer,
              ext: finalImg.ext,
              hash,
            };
          } finally {
            trackedDone++;
            this.updateStatusBar(1, 0);
          }
        }),
        concurrency
      );

      const urlToLocal = new Map<string, { destPath: string; tfile: TFile | null }>();
      const failedUrls: string[] = [];
      let savedIndex = 0;
      let savedCount = 0;
      let reusedCount = 0;

      for (const item of preparedResults) {
        if (!item.ok || !item.buffer || !item.ext) {
          if (!item.url.startsWith('data:')) this.markFailedUrl(item.url);
          failedUrls.push(item.url);
          console.warn(t.consoleKeepOriginal(item.url, item.reason ?? 'unknown'));
          continue;
        }

        // SHA-256 content deduplication within note, target folder, and concurrent in-flight writes
        const dedupKey = folderHashMap && item.hash ? `${attachmentFolder}\0${item.hash}` : null;
        if (folderHashMap && item.hash && dedupKey) {
          const existingPath = folderHashMap.get(item.hash);
          if (existingPath) {
            const existingFile = this.app.vault.getAbstractFileByPath(existingPath);
            if (existingFile instanceof TFile) {
              urlToLocal.set(item.url, { destPath: existingPath, tfile: existingFile });
              reusedCount++;
              continue;
            }
            // Cached file was moved/deleted since indexing; drop stale entry
            folderHashMap.delete(item.hash);
          }

          const inflightCreate = this.inflightDedupCreates.get(dedupKey);
          if (inflightCreate) {
            try {
              const created = await inflightCreate;
              urlToLocal.set(item.url, created);
              reusedCount++;
              continue;
            } catch {
              // Concurrent creator failed; fall through and try creating ourselves
            }
          }
        }

        const stem = this.formatNameTemplate(
          this.settings.imageNameTemplate,
          noteName,
          savedIndex,
          item.hash
        );
        const rawName = `${stem}${item.ext}`;

        const createPromise = this.createBinaryUnique(attachmentFolder, rawName, item.buffer);
        if (dedupKey) this.inflightDedupCreates.set(dedupKey, createPromise);

        try {
          const { destPath, tfile } = await createPromise;
          urlToLocal.set(item.url, { destPath, tfile });
          if (folderHashMap && item.hash) {
            folderHashMap.set(item.hash, destPath);
          }
          savedIndex++;
          savedCount++;
        } catch (err) {
          if (!item.url.startsWith('data:')) this.markFailedUrl(item.url);
          failedUrls.push(item.url);
          console.error(t.consoleWriteFailed(rawName, err));
        } finally {
          if (dedupKey) this.inflightDedupCreates.delete(dedupKey);
        }
      }

      if (urlToLocal.size > 0) {
        const vaultWithConfig = this.app.vault as typeof this.app.vault & { getConfig(key: string): unknown };
        const useMarkdownLinks = (vaultWithConfig.getConfig('useMarkdownLinks') as boolean) ?? false;

        const urlToLinkText = new Map<string, string>();
        for (const [url, { destPath, tfile }] of urlToLocal) {
          urlToLinkText.set(url, this.resolveLinkText(tfile, destPath, file));
        }

        try {
          this.selfWriteTimestamps.set(file.path, Date.now());
          await this.app.vault.process(file, (currentContent) => {
            const { updated } = applyImageReplacements(currentContent, urlToLinkText, {
              ...extractOpts,
              useMarkdownLinks,
            });
            return updated;
          });
          this.selfWriteTimestamps.set(file.path, Date.now());
        } catch (err) {
          console.error(t.consoleWriteBackError, err);
          if (!silent) new Notice(t.noticeWriteError(file.basename));
          return {
            succeeded: savedCount,
            reused: reusedCount,
            failed: failedUrls.length,
            skipped: skippedCount,
            failedUrls,
          };
        }
      }

      const totalOk = savedCount + reusedCount;
      if (!silent) {
        if (failedUrls.length === 0 && totalOk > 0) {
          new Notice(t.noticeSuccess(savedCount, reusedCount, file.basename));
        } else if (failedUrls.length > 0) {
          new Notice(t.noticePartial(totalOk, failedUrls.length, file.basename), 8000);
          console.warn(t.consoleFailedUrls + '\n' + failedUrls.join('\n'));
        }
      } else if (failedUrls.length > 0) {
        console.warn(t.consoleFailedUrls + '\n' + failedUrls.join('\n'));
      }

      return {
        succeeded: savedCount,
        reused: reusedCount,
        failed: failedUrls.length,
        skipped: skippedCount,
        failedUrls,
      };
    } finally {
      if (trackedTotal > trackedDone) {
        this.updateStatusBar(trackedTotal - trackedDone, 0);
      }
      this.processingFiles.delete(lockKey);

      const shouldReprocess =
        this.pendingReprocess.delete(lockKey) || this.pendingReprocess.delete(file.path);
      if (shouldReprocess) {
        const refreshed = this.app.vault.getAbstractFileByPath(file.path);
        if (refreshed instanceof TFile && this.isWatched(refreshed.path)) {
          this.scheduleFileDownload(refreshed);
        }
      }
    }
  }

  // ── Batch download helpers ──────────────────────────────────────────────

  extractExternalUrls(content: string): string[] {
    const urls = extractUniqueFetchUrls(content, this.getExtractOptions());
    return urls.filter(u => u.startsWith('data:') || !isUrlIgnored(u, this._ignoreDomains));
  }

  private collectMarkdownFiles(folder: TFolder): TFile[] {
    const result: TFile[] = [];
    const stack: TFolder[] = [folder];
    while (stack.length > 0) {
      const cur = stack.pop()!;
      for (const child of cur.children) {
        if (child instanceof TFile && child.extension === 'md') {
          result.push(child);
        } else if (child instanceof TFolder) {
          stack.push(child);
        }
      }
    }
    return result;
  }

  private async scanExternalImages(files: TFile[]): Promise<ExternalImageScanResult[]> {
    const scanResults: ExternalImageScanResult[] = [];
    await runWithConcurrency(
      files.map(f => async () => {
        try {
          const content = await this.app.vault.read(f);
          const urls = this.extractExternalUrls(content);
          if (urls.length > 0) {
            scanResults.push({ file: f, content, imageCount: urls.length });
          }
        } catch (err) {
          console.warn(this.t.consoleReadError, err);
        }
      }),
      BATCH_FILE_CONCURRENCY
    );
    return scanResults;
  }

  async downloadFolderExternalImages(folder: TFolder): Promise<void> {
    const mdFiles = this.collectMarkdownFiles(folder);
    const label = folder.name || '/';
    await this.runBatchDownload(mdFiles, label);
  }

  async downloadWatchedFoldersExternalImages(): Promise<void> {
    const allMd = this.app.vault.getMarkdownFiles().filter(f => this.isWatched(f.path));
    const label = this._watchedFolders.join(', ') || 'Watched folders';
    await this.runBatchDownload(allMd, label);
  }

  private async runBatchDownload(mdFiles: TFile[], label: string): Promise<void> {
    const t = this.t;
    if (this.batchRunning || this.activeBatchAbort) {
      new Notice(t.noticeBatchAlreadyRunning);
      return;
    }

    if (mdFiles.length === 0) {
      new Notice(t.noticeFolderEmpty(label));
      return;
    }

    this.batchRunning = true;
    try {
      const scanResults = await this.scanExternalImages(mdFiles);
      const filesWithImages = scanResults.length;
      const totalImages = scanResults.reduce((sum, r) => sum + r.imageCount, 0);
      if (totalImages === 0) {
        new Notice(t.noticeNoExternal(label));
        return;
      }

      const confirmed = await this.confirmDialog(
        t.confirmTitle,
        t.confirmBody(filesWithImages, totalImages, label)
      );
      if (!confirmed) {
        new Notice(t.noticeCancelled);
        return;
      }

      const abortToken = { cancelled: false };
      this.activeBatchAbort = abortToken;

      let completedFiles = 0;
      let totalSaved = 0;
      let totalReused = 0;
      let totalFailed = 0;

      await runWithConcurrency(
        scanResults.map(result => async () => {
          if (abortToken.cancelled) return;
          // Omit stale pre-modal cachedContent so fresh note content is read right before downloading
          const stats = await this.downloadImagesInFile(result.file, {
            manual: true,
            silent: true,
          });
          totalSaved += stats.succeeded;
          totalReused += stats.reused;
          totalFailed += stats.failed;
          completedFiles++;
          if (
            !abortToken.cancelled &&
            (completedFiles % BATCH_PROGRESS_INTERVAL === 0 || completedFiles === scanResults.length)
          ) {
            new Notice(t.noticeBatchProgress(completedFiles, scanResults.length, label));
          }
        }),
        BATCH_FILE_CONCURRENCY
      );

      if (abortToken.cancelled) {
        new Notice(t.noticeCancelled);
      } else {
        new Notice(t.noticeBatchDone(label, totalSaved, totalReused, totalFailed), 8000);
      }
    } finally {
      this.activeBatchAbort = null;
      this.batchRunning = false;
      this.updateStatusBar(0, 0);
    }
  }

  private confirmDialog(title: string, body: string): Promise<boolean> {
    const t = this.t;
    return new Promise(resolve => {
      const modal = new Modal(this.app);
      let clicked = false;
      modal.titleEl.setText(title);
      modal.contentEl.createEl('p', { text: body });

      const btns = modal.contentEl.createDiv({ cls: 'modal-button-container' });
      const cancelBtn = btns.createEl('button', { text: t.cancel });
      cancelBtn.addEventListener('click', () => { modal.close(); });
      const okBtn = btns.createEl('button', { text: t.confirm, cls: 'mod-cta' });
      okBtn.addEventListener('click', () => {
        clicked = true;
        modal.close();
      });

      modal.onClose = () => {
        resolve(clicked);
      };
      modal.open();
    });
  }

  async ensureFolder(folderPath: string): Promise<void> {
    if (!folderPath || folderPath === '/') return;
    if (await this.app.vault.adapter.exists(folderPath)) return;

    const parts = folderPath.split('/').filter(Boolean);
    let current = '';
    for (const part of parts) {
      current = current ? `${current}/${part}` : part;
      if (!await this.app.vault.adapter.exists(current)) {
        try {
          await this.app.vault.createFolder(current);
        } catch (err) {
          if (!await this.app.vault.adapter.exists(current)) throw err;
        }
      }
    }
  }

  resolveLinkText(imageFile: TFile | null, destPath: string, noteFile: TFile): string {
    if (imageFile) {
      return this.app.metadataCache.fileToLinktext(imageFile, noteFile.path);
    }
    const posix = destPath.replace(/\\/g, '/');
    const tf = this.app.vault.getAbstractFileByPath(posix);
    if (tf instanceof TFile) {
      return this.app.metadataCache.fileToLinktext(tf, noteFile.path);
    }
    return posix;
  }

  async loadSettings(): Promise<void> {
    const saved = (await this.loadData()) as Partial<AutoDownloadSettings> | null;
    this.settings = Object.assign({}, DEFAULT_SETTINGS, saved ?? {});
    this.refreshCachedSettings();
    const { userAgent } = window.navigator;
    this._userAgent = userAgent ?? '';
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    this.refreshCachedSettings();
  }

  private refreshCachedSettings(): void {
    this._resolvedLang =
      this.settings.language === 'auto' ? detectObsidianLang() : this.settings.language;
    this._watchedFolders = parseFolderLines(String(this.settings.watchFolders ?? ''));
    this._excludeFolders = parseFolderLines(String(this.settings.excludeFolders ?? ''));
    this._ignoreDomains = String(this.settings.ignoreDomains ?? '')
      .split(/\r?\n/)
      .map(s => s.trim())
      .filter(Boolean);
    this._frontmatterImageProps = parseListItems(String(this.settings.frontmatterImageProps ?? ''));
  }
}
