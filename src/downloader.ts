// Cross-platform HTTP/HTTPS image downloader with smart anti-hotlink Referer chain,
// exponential backoff for 429/408/5xx, domain filtering, and injectable transport for testing.

import { DownloadOutcome } from './types';
import { validateImagePayload } from './validator';

export interface HttpRequestParams {
  url: string;
  method: 'GET';
  headers: Record<string, string>;
  throw: false;
}

export interface HttpResponseData {
  status: number;
  headers: Record<string, string>;
  arrayBuffer: ArrayBuffer;
}

export type HttpFetchFn = (params: HttpRequestParams) => Promise<HttpResponseData>;

export interface DownloadOptions {
  pageReferer?: string;
  userAgent?: string;
  timeoutMs: number;
  minBytes: number;
  maxBytes: number;
  maxRetries?: number;
  baseRetryDelayMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
  onLog?: (level: 'debug' | 'warn', message: string) => void;
}

const DEFAULT_BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// Built-in Referer hints for popular anti-hotlink CDNs
const BUILTIN_DOMAIN_REFERERS: Array<{ suffix: string; referer: string }> = [
  { suffix: 'mmbiz.qpic.cn', referer: 'https://mp.weixin.qq.com/' },
  { suffix: 'mmbiz.qlogo.cn', referer: 'https://mp.weixin.qq.com/' },
  { suffix: 'qpic.cn', referer: 'https://mp.weixin.qq.com/' },
  { suffix: 'zhimg.com', referer: 'https://www.zhihu.com/' },
  { suffix: 'xhscdn.com', referer: 'https://www.xiaohongshu.com/' },
  { suffix: 'xiaohongshu.com', referer: 'https://www.xiaohongshu.com/' },
  { suffix: 'hdslb.com', referer: 'https://www.bilibili.com/' },
  { suffix: 'biliimg.com', referer: 'https://www.bilibili.com/' },
  { suffix: 'sinaimg.cn', referer: 'https://weibo.com/' },
  { suffix: 'jianshu.io', referer: 'https://www.jianshu.com/' },
  { suffix: 'jianshu.com', referer: 'https://www.jianshu.com/' },
  { suffix: 'sspai.com', referer: 'https://sspai.com/' },
  { suffix: 'toutiaoimg.com', referer: 'https://www.toutiao.com/' },
  { suffix: 'byteimg.com', referer: 'https://www.toutiao.com/' },
  { suffix: 'pstatp.com', referer: 'https://www.toutiao.com/' },
  { suffix: 'csdnimg.cn', referer: 'https://blog.csdn.net/' },
  { suffix: 'pximg.net', referer: 'https://www.pixiv.net/' },
  { suffix: 'twimg.com', referer: 'https://x.com/' },
  { suffix: 'doubanio.com', referer: 'https://www.douban.com/' },
];

export function sanitizeUserAgent(rawUa?: string): string {
  if (!rawUa) return DEFAULT_BROWSER_UA;
  const cleaned = rawUa
    .replace(/\s*Electron\/[^\s]+/gi, '')
    .replace(/\s*Obsidian\/[^\s]+/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
  if (!cleaned || !/Mozilla\//i.test(cleaned)) return DEFAULT_BROWSER_UA;
  return cleaned;
}

export function getDomainHintReferer(hostname: string): string | undefined {
  const lower = hostname.toLowerCase();
  for (const entry of BUILTIN_DOMAIN_REFERERS) {
    if (lower === entry.suffix || lower.endsWith('.' + entry.suffix)) {
      return entry.referer;
    }
  }
  return undefined;
}

// Ordered, deduplicated Referer strategy:
// 1) Page source URL from frontmatter
// 2) Known CDN domain hint (e.g. WeChat, Zhihu, Bilibili, Xiaohongshu)
// 3) No Referer header (null) — many strict CDNs allow no-referrer but reject wrong origin
// 4) Image's own origin
export function buildRefererChain(url: string, pageReferer?: string): Array<string | null> {
  const chain: Array<string | null> = [];
  const pushUnique = (val: string | null | undefined) => {
    if (val === undefined) return;
    if (!chain.includes(val)) chain.push(val);
  };

  if (pageReferer && /^https?:\/\//i.test(pageReferer.trim())) {
    // Normalize via new URL() so non-ASCII paths/IDNs are percent/punycode-encoded for HTTP Referer header
    try {
      const parsedRef = new URL(pageReferer.trim());
      if (parsedRef.protocol === 'http:' || parsedRef.protocol === 'https:') {
        parsedRef.hash = '';
        pushUnique(parsedRef.toString());
      }
    } catch {
      // Ignore malformed pageReferer instead of poisoning the Referer header
    }
  }

  try {
    const parsed = new URL(url);
    const domainHint = getDomainHintReferer(parsed.hostname);
    if (domainHint) pushUnique(domainHint);
    pushUnique(null); // Omit Referer header
    pushUnique(parsed.origin);
  } catch {
    pushUnique(null);
  }

  return chain;
}

export function isUrlIgnored(url: string, ignorePatterns: string[]): boolean {
  if (ignorePatterns.length === 0) return false;
  let hostname = '';
  try {
    hostname = new URL(url).hostname.toLowerCase();
  } catch {
    return false;
  }
  const lowerUrl = url.toLowerCase();

  for (const raw of ignorePatterns) {
    const pattern = raw.trim().toLowerCase();
    if (!pattern) continue;
    // Domain suffix match when pattern is a bare host (no '/' or '*')
    if (!pattern.includes('/') && !pattern.includes('*')) {
      const cleanHost = pattern.replace(/^\.+/, '');
      if (hostname === cleanHost || hostname.endsWith('.' + cleanHost)) return true;
    } else if (pattern.includes('*')) {
      const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
      if (new RegExp(escaped, 'i').test(lowerUrl)) return true;
    } else if (lowerUrl.includes(pattern)) {
      return true;
    }
  }
  return false;
}

export function getHeaderCaseInsensitive(
  headers: Record<string, string> | undefined,
  name: string
): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return v ?? '';
  }
  return '';
}

export function parseRetryAfterMs(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) {
    const sec = parseInt(trimmed, 10);
    return Math.max(500, Math.min(30000, sec * 1000));
  }
  const ts = Date.parse(trimmed);
  if (!Number.isNaN(ts)) {
    const delta = ts - Date.now();
    if (delta > 0) return Math.max(500, Math.min(30000, delta));
  }
  return null;
}

async function fetchWithTimeout(
  fetchFn: HttpFetchFn,
  params: HttpRequestParams,
  timeoutMs: number
): Promise<HttpResponseData> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`Request timeout after ${timeoutMs}ms`)), timeoutMs);
  });
  try {
    return await Promise.race([fetchFn(params), timeoutPromise]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

export async function downloadImageWithRetry(
  fetchFn: HttpFetchFn,
  url: string,
  opts: DownloadOptions
): Promise<DownloadOutcome> {
  const maxRetries = opts.maxRetries ?? 3;
  const baseDelayMs = opts.baseRetryDelayMs ?? 1200;
  const sleep = opts.sleepFn ?? defaultSleep;
  const userAgent = sanitizeUserAgent(opts.userAgent);
  const referers = buildRefererChain(url, opts.pageReferer);

  let lastFailure: DownloadOutcome = { ok: false, reason: 'Download failed', retryable: true };

  for (let rIdx = 0; rIdx < referers.length; rIdx++) {
    const referer = referers[rIdx]!;
    const headers: Record<string, string> = {
      'User-Agent': userAgent,
      'Accept': 'image/avif,image/webp,image/png,image/svg+xml,image/*,*/*;q=0.8',
      'Sec-Fetch-Dest': 'image',
      'Sec-Fetch-Mode': 'no-cors',
    };
    if (referer !== null) {
      headers['Referer'] = referer;
    }

    let switchToNextReferer = false;

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      let res: HttpResponseData;
      try {
        res = await fetchWithTimeout(
          fetchFn,
          { url, method: 'GET', headers, throw: false },
          opts.timeoutMs
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        lastFailure = { ok: false, reason: msg, retryable: true };
        // Header-validation TypeError (e.g. strict header rejection) should try next Referer instead of aborting
        if (err instanceof TypeError && referer !== null && rIdx + 1 < referers.length) {
          opts.onLog?.('warn', `[AutoDL] Request header error with referer=${referer}, trying fallback: ${msg}`);
          switchToNextReferer = true;
          break;
        }
        if (attempt < maxRetries) {
          const delay = baseDelayMs * Math.pow(2, attempt - 1);
          opts.onLog?.('warn', `[AutoDL] Attempt ${attempt} network error, retrying in ${delay}ms: ${url} (${msg})`);
          await sleep(delay);
          continue;
        }
        // Network/timeout exhaustion won't be cured by trying 3 more Referers — abort early
        opts.onLog?.('warn', `[AutoDL] Network error after ${attempt} attempts, giving up: ${url} (${msg})`);
        return lastFailure;
      }

      const status = res.status;

      if (status >= 200 && status < 300) {
        const contentType = getHeaderCaseInsensitive(res.headers, 'content-type');
        const check = validateImagePayload(res.arrayBuffer, contentType, url, {
          minBytes: opts.minBytes,
          maxBytes: opts.maxBytes,
        });

        if (check.valid) {
          return {
            ok: true,
            buffer: res.arrayBuffer,
            ext: check.ext,
            mime: check.mime,
            isAnimated: check.isAnimated,
          };
        }

        if (check.reason === 'too-large') {
          opts.onLog?.('warn', `[AutoDL] File too large (${check.detail}), skipping: ${url}`);
          return { ok: false, reason: `File too large (${check.detail})`, retryable: false, status };
        }

        // Some CDNs return 200 OK with an HTML anti-hotlink block page or tiny pixel for wrong Referer:
        // try the next Referer candidate before giving up!
        lastFailure = {
          ok: false,
          reason: check.reason === 'too-small'
            ? `File too small (${check.detail})`
            : `Non-image response (${check.detail})`,
          retryable: false,
          status,
        };
        opts.onLog?.('warn', `[AutoDL] ${lastFailure.reason} (referer=${referer ?? 'none'}): ${url}`);
        switchToNextReferer = true;
        break;
      }

      // Hotlink / auth block: try next Referer
      if (status === 403 || status === 401) {
        lastFailure = { ok: false, reason: `HTTP ${status}`, retryable: true, status };
        opts.onLog?.('warn', `[AutoDL] HTTP ${status} (referer=${referer ?? 'none'}), trying fallback referer: ${url}`);
        switchToNextReferer = true;
        break;
      }

      // Transient rate limit / timeout / server error: backoff & retry
      if (status === 429 || status === 408 || status >= 500) {
        lastFailure = { ok: false, reason: `HTTP ${status}`, retryable: true, status };
        if (attempt < maxRetries) {
          const retryAfter = parseRetryAfterMs(getHeaderCaseInsensitive(res.headers, 'retry-after'));
          const delay = retryAfter ?? baseDelayMs * Math.pow(2, attempt - 1);
          opts.onLog?.('warn', `[AutoDL] HTTP ${status}, retrying in ${delay}ms (attempt ${attempt}/${maxRetries}): ${url}`);
          await sleep(delay);
          continue;
        }
        opts.onLog?.('warn', `[AutoDL] HTTP ${status} after ${attempt} attempts, giving up: ${url}`);
        return lastFailure;
      }

      // Permanent 4xx (404, 410, 400, etc.): give up immediately
      opts.onLog?.('warn', `[AutoDL] HTTP ${status}, giving up: ${url}`);
      return { ok: false, reason: `HTTP ${status}`, retryable: false, status };
    }

    if (!switchToNextReferer) break;
  }

  return lastFailure;
}
