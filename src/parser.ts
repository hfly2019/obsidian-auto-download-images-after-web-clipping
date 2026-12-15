// Structure-aware Markdown, HTML <img>, and YAML Frontmatter image extractor & safe span-based replacer

import { ExtractedImageRef } from './types';

const SOURCE_FRONTMATTER_KEYS = [
  'source',
  'url',
  'link',
  'original_url',
  'source_url',
  'clip_source',
  'website',
  'from',
];

const LAZY_IMG_ATTRS = [
  'data-src',
  'data-original',
  'data-actualsrc',
  'data-lazy-src',
  'data-url',
  'data-echo',
];

const PLACEHOLDER_URL_RE = /(?:^data:image\/(?:gif|svg)|placeholder|spacer|blank\.(?:gif|png)|1x1|loading\.(?:gif|svg|png)|grey\.gif|gray\.gif|transparent\.png)/i;

// Single-pass HTML entity decoder (safe against double-unescaping)
export function decodeHtmlEntities(input: string): string {
  return input.replace(
    /&(?:(amp)|(lt)|(gt)|(quot)|(apos)|#(\d+)|#x([0-9a-fA-F]+));/gi,
    (full, amp, lt, gt, quot, apos, dec, hex) => {
      if (amp) return '&';
      if (lt) return '<';
      if (gt) return '>';
      if (quot) return '"';
      if (apos) return "'";
      if (dec) {
        const cp = parseInt(dec, 10);
        if (cp >= 0 && cp <= 0x10ffff) return String.fromCodePoint(cp);
      }
      if (hex) {
        const cp = parseInt(hex, 16);
        if (cp >= 0 && cp <= 0x10ffff) return String.fromCodePoint(cp);
      }
      return full;
    }
  );
}

export function normalizeFetchUrl(
  rawUrl: string,
  includeBase64 = false
): { fetchUrl: string; isDataUri: boolean } | null {
  const decoded = decodeHtmlEntities(rawUrl).trim();
  if (!decoded) return null;

  if (/^data:image\/[a-zA-Z0-9.+-]+(?:;[^,]*)?;base64,/i.test(decoded)) {
    return includeBase64 ? { fetchUrl: decoded, isDataUri: true } : null;
  }

  let candidate = decoded;
  if (candidate.startsWith('//')) {
    candidate = 'https:' + candidate;
  }

  if (!/^https?:\/\//i.test(candidate)) return null;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname) return null;
    return { fetchUrl: parsed.toString(), isDataUri: false };
  } catch {
    return null;
  }
}

export interface FrontmatterRange {
  start: number;
  end: number;
  yaml: string;
  yamlStart: number;
}

export function extractFrontmatterRange(content: string): FrontmatterRange | null {
  let offset = 0;
  if (content.charCodeAt(0) === 0xfeff) offset = 1;
  const openMatch = content.slice(offset).match(/^---[ \t]*\r?\n/);
  if (!openMatch) return null;

  const yamlStart = offset + openMatch[0].length;
  const rest = content.slice(yamlStart);
  const closeMatch = rest.match(/^(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/m);
  if (!closeMatch || closeMatch.index === undefined) return null;

  const yamlEnd = yamlStart + closeMatch.index;
  const end = yamlEnd + closeMatch[0].length;
  return {
    start: offset,
    end,
    yaml: content.slice(yamlStart, yamlEnd),
    yamlStart,
  };
}

function extractHttpUrlFromUnknown(val: unknown): string | undefined {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    // Capture only the leading URL token (strips any trailing inline YAML comment)
    const direct = trimmed.match(/^(https?:\/\/[^\s"'<>]+)/);
    if (direct?.[1]) return direct[1];
    const mdLink = trimmed.match(/\[[^\]]*\]\((https?:\/\/[^)\s]+)\)/);
    if (mdLink?.[1]) return mdLink[1].trim();
    return undefined;
  }
  if (Array.isArray(val)) {
    for (const item of val) {
      const found = extractHttpUrlFromUnknown(item);
      if (found) return found;
    }
  }
  return undefined;
}

// Direct YAML frontmatter source-URL parser (zero-latency fallback when metadataCache isn't ready yet)
export function extractSourceUrlFromYamlText(yaml: string): string | undefined {
  const lines = yaml.split(/\r?\n/);
  const foundByKey = new Map<string, string>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const keyMatch = line.match(/^([A-Za-z0-9_-]+)[ \t]*:[ \t]*(.*)$/);
    if (!keyMatch?.[1]) continue;
    const key = keyMatch[1].toLowerCase();
    if (!SOURCE_FRONTMATTER_KEYS.includes(key)) continue;

    let rawVal = (keyMatch[2] ?? '').trim();
    // Strip matching outer quotes
    if (
      (rawVal.startsWith('"') && rawVal.endsWith('"') && rawVal.length >= 2) ||
      (rawVal.startsWith("'") && rawVal.endsWith("'") && rawVal.length >= 2)
    ) {
      rawVal = rawVal.slice(1, -1).trim();
    }

    const inlineUrl = extractHttpUrlFromUnknown(rawVal);
    if (inlineUrl) {
      foundByKey.set(key, inlineUrl);
      continue;
    }

    // Check YAML block sequence items on following indented lines
    if (rawVal === '') {
      for (let j = i + 1; j < lines.length; j++) {
        const sub = lines[j]!;
        if (/^\S/.test(sub) && !/^[ \t]*#/.test(sub)) break;
        const itemMatch = sub.match(/^[ \t]*-[ \t]*(.+)$/);
        if (itemMatch?.[1]) {
          let itemVal = itemMatch[1].trim();
          if (
            (itemVal.startsWith('"') && itemVal.endsWith('"') && itemVal.length >= 2) ||
            (itemVal.startsWith("'") && itemVal.endsWith("'") && itemVal.length >= 2)
          ) {
            itemVal = itemVal.slice(1, -1).trim();
          }
          const listUrl = extractHttpUrlFromUnknown(itemVal);
          if (listUrl) {
            foundByKey.set(key, listUrl);
            break;
          }
        }
      }
    }
  }

  for (const key of SOURCE_FRONTMATTER_KEYS) {
    const u = foundByKey.get(key);
    if (u) return u;
  }
  return undefined;
}

export function extractSourceUrlFromFrontmatter(
  frontmatter: Record<string, unknown> | undefined | null,
  content?: string
): string | undefined {
  if (frontmatter) {
    // Build case-insensitive lookup
    const lowerMap = new Map<string, unknown>();
    for (const [k, v] of Object.entries(frontmatter)) {
      lowerMap.set(k.toLowerCase(), v);
    }
    for (const key of SOURCE_FRONTMATTER_KEYS) {
      const found = extractHttpUrlFromUnknown(lowerMap.get(key));
      if (found) return found;
    }
  }
  if (content) {
    const fm = extractFrontmatterRange(content);
    if (fm) return extractSourceUrlFromYamlText(fm.yaml);
  }
  return undefined;
}

// Detect blank line boundary starting at a '\n' (supports LF \n\n, CRLF \r\n\r\n, and whitespace-only lines)
function isBlankLineAfterNewline(content: string, newlineIdx: number, limit: number): boolean {
  let k = newlineIdx + 1;
  while (k < limit && (content[k] === ' ' || content[k] === '\t' || content[k] === '\r')) k++;
  return k < limit && content[k] === '\n';
}

// Unescape CommonMark ASCII punctuation backslash escapes in Markdown link destinations
function unescapeMarkdownDestination(raw: string): string {
  return raw.replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g, '$1');
}

// Compute character ranges [start, end) for block-level protected regions (YAML frontmatter & fenced code blocks).
// Inline code spans are skipped directly inside extractImages so backticks inside alt/title never split images.
export function computeProtectedRanges(content: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  const fm = extractFrontmatterRange(content);
  let scanFrom = 0;
  if (fm) {
    ranges.push([fm.start, fm.end]);
    scanFrom = fm.end;
  }

  // Scan fenced code blocks line-by-line
  let pos = scanFrom;
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;
  let fenceStart = 0;

  while (pos < content.length) {
    const lineEnd = content.indexOf('\n', pos);
    const nextPos = lineEnd === -1 ? content.length : lineEnd + 1;
    const rawLine = content.slice(pos, lineEnd === -1 ? content.length : lineEnd).replace(/\r$/, '');

    if (!inFence) {
      const openMatch = rawLine.match(/^[ ]{0,3}(`{3,}|~{3,})(.*)$/);
      if (openMatch?.[1]) {
        const ch = openMatch[1][0]!;
        const info = openMatch[2] ?? '';
        // CommonMark: backtick fence info string cannot contain backticks
        if (ch !== '`' || !info.includes('`')) {
          inFence = true;
          fenceChar = ch;
          fenceLen = openMatch[1].length;
          fenceStart = pos;
        }
      }
    } else {
      const closeRe = new RegExp(`^[ ]{0,3}${fenceChar}{${fenceLen},}[ \\t]*$`);
      if (closeRe.test(rawLine)) {
        ranges.push([fenceStart, nextPos]);
        inFence = false;
      }
    }

    pos = nextPos;
  }
  if (inFence) {
    ranges.push([fenceStart, content.length]);
  }

  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) {
      last[1] = Math.max(last[1], r[1]);
    } else {
      merged.push([r[0], r[1]]);
    }
  }
  return merged;
}

// Skip an inline code span starting at backtick position i within [i, limit); returns end index or -1
function matchInlineCodeSpanEnd(content: string, i: number, limit: number): number {
  let tickLen = 1;
  while (i + tickLen < limit && content[i + tickLen] === '`') tickLen++;

  let j = i + tickLen;
  while (j < limit) {
    if (content[j] === '\n' && isBlankLineAfterNewline(content, j, limit)) return -1;
    if (content[j] === '`') {
      let closeLen = 1;
      while (j + closeLen < limit && content[j + closeLen] === '`') closeLen++;
      if (closeLen === tickLen) return j + closeLen;
      j += closeLen;
      continue;
    }
    j++;
  }
  return -1;
}

function isPositionInMarkdownTable(content: string, start: number, end: number): boolean {
  const lineStart = content.lastIndexOf('\n', start - 1) + 1;
  let lineEnd = content.indexOf('\n', end);
  if (lineEnd === -1) lineEnd = content.length;

  const lineBefore = content.slice(lineStart, start);
  const lineAfter = content.slice(end, lineEnd);
  const trimmedStart = (lineBefore + lineAfter).trimStart();

  // Typical Markdown table row starts with '|' or has unescaped '|' outside the image expression
  if (trimmedStart.startsWith('|')) return true;
  const hasUnescapedPipe = (s: string) => /(?:^|[^\\])\|/.test(s);
  return hasUnescapedPipe(lineBefore) && hasUnescapedPipe(lineAfter);
}

interface ParsedMdImage {
  start: number;
  end: number;
  alt: string;
  rawUrl: string;
}

function parseMarkdownImageAt(content: string, start: number, limit: number): ParsedMdImage | null {
  if (start + 4 >= limit || content[start] !== '!' || content[start + 1] !== '[') return null;

  // 1. Parse alt text supporting escaped brackets and balanced nested [...]
  let i = start + 2;
  let bracketDepth = 1;
  while (i < limit && bracketDepth > 0) {
    const ch = content[i]!;
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '\n' && isBlankLineAfterNewline(content, i, limit)) return null;
    if (ch === '[') bracketDepth++;
    else if (ch === ']') bracketDepth--;
    i++;
  }
  if (bracketDepth !== 0) return null;
  const altEnd = i - 1;
  const alt = content.slice(start + 2, altEnd);

  // Expect '(' right after ']'
  if (i >= limit || content[i] !== '(') return null;
  i++;

  // Skip leading spaces/tabs
  while (i < limit && (content[i] === ' ' || content[i] === '\t')) i++;
  if (i >= limit) return null;

  // 2. Parse URL destination: <...> or bare URL with balanced parentheses
  let rawUrl = '';
  if (content[i] === '<') {
    const urlStart = i + 1;
    i++;
    while (i < limit && content[i] !== '>' && content[i] !== '\n') {
      if (content[i] === '\\' && i + 1 < limit) {
        i += 2;
        continue;
      }
      i++;
    }
    if (i >= limit || content[i] !== '>') return null;
    rawUrl = content.slice(urlStart, i);
    i++; // consume '>'
  } else {
    const urlStart = i;
    let parenDepth = 0;
    while (i < limit) {
      const ch = content[i]!;
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') break;
      if (ch === '\\' && i + 1 < limit) {
        i += 2;
        continue;
      }
      if (ch === '(') {
        parenDepth++;
      } else if (ch === ')') {
        if (parenDepth === 0) break;
        parenDepth--;
      }
      i++;
    }
    rawUrl = content.slice(urlStart, i);
  }

  if (!rawUrl) return null;

  // 3. Optional whitespace + optional title ("...", '...', or (...)) before closing ')'
  while (i < limit && (content[i] === ' ' || content[i] === '\t')) i++;
  if (i < limit && (content[i] === '"' || content[i] === "'")) {
    const q = content[i]!;
    i++;
    while (i < limit && content[i] !== q && content[i] !== '\n') {
      if (content[i] === '\\' && i + 1 < limit) {
        i += 2;
        continue;
      }
      i++;
    }
    if (i >= limit || content[i] !== q) return null;
    i++;
    while (i < limit && (content[i] === ' ' || content[i] === '\t')) i++;
  }

  if (i >= limit || content[i] !== ')') return null;
  const end = i + 1;

  return { start, end, alt, rawUrl: unescapeMarkdownDestination(rawUrl) };
}

function parseLinkDestinationAfterBracket(content: string, parenStart: number, limit: number): { linkUrl: string; end: number } | null {
  if (parenStart >= limit || content[parenStart] !== '(') return null;
  let i = parenStart + 1;
  while (i < limit && (content[i] === ' ' || content[i] === '\t')) i++;

  let linkUrl = '';
  if (content[i] === '<') {
    const start = i + 1;
    i++;
    while (i < limit && content[i] !== '>' && content[i] !== '\n') i++;
    if (i >= limit || content[i] !== '>') return null;
    linkUrl = content.slice(start, i);
    i++;
  } else {
    const start = i;
    let depth = 0;
    while (i < limit) {
      const ch = content[i]!;
      if (ch === '\n' || ch === '\r') return null;
      if (ch === '(') depth++;
      else if (ch === ')') {
        if (depth === 0) break;
        depth--;
      }
      i++;
    }
    linkUrl = content.slice(start, i).trim();
  }

  while (i < limit && (content[i] === ' ' || content[i] === '\t')) i++;
  if (i >= limit || content[i] !== ')') return null;
  if (!linkUrl) return null;
  return { linkUrl, end: i + 1 };
}

function parseHtmlImgTagAt(
  content: string,
  start: number,
  limit: number,
  includeBase64: boolean
): { end: number; rawUrl: string; fetchUrl: string; isDataUri: boolean; alt: string; width?: string } | null {
  if (content[start] !== '<') return null;
  const prefix = content.slice(start, Math.min(limit, start + 6));
  if (!/^<img(?:\s|\/|>)/i.test(prefix)) return null;

  // Scan to closing '>' while honoring quoted attribute values after '=' and aborting on blank lines
  let i = start + 4;
  let quote: '"' | "'" | '' = '';
  let afterEquals = false;
  while (i < limit) {
    const ch = content[i]!;
    if (ch === '\n' && isBlankLineAfterNewline(content, i, limit)) return null;
    if (quote) {
      if (ch === quote) quote = '';
    } else {
      if (ch === '=') {
        afterEquals = true;
      } else if (afterEquals && (ch === '"' || ch === "'")) {
        quote = ch;
        afterEquals = false;
      } else if (ch === '>') {
        break;
      } else if (ch !== ' ' && ch !== '\t' && ch !== '\r' && ch !== '\n') {
        afterEquals = false;
      }
    }
    i++;
  }
  if (i >= limit || content[i] !== '>') return null;
  const end = i + 1;
  const tagText = content.slice(start, end);
  // Strip closing '>' and optional self-closing '/' so unquoted attributes like src=https://a.com/x.png/> stay intact
  const innerTag = tagText.slice(0, -1).replace(/\/\s*$/, '');

  const attrs = new Map<string, string>();
  const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let m: RegExpExecArray | null;
  while ((m = attrRe.exec(innerTag)) !== null) {
    const key = m[1]!.toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? '';
    if (!attrs.has(key)) attrs.set(key, val);
  }

  const rawSrc = attrs.get('src') ?? '';
  const srcNorm = normalizeFetchUrl(rawSrc, includeBase64);

  // Check lazy-load attributes (WeChat data-src, Zhihu data-actualsrc, WordPress data-lazy-src, etc.)
  let lazyRaw = '';
  let lazyNorm: { fetchUrl: string; isDataUri: boolean } | null = null;
  for (const attr of LAZY_IMG_ATTRS) {
    const v = attrs.get(attr);
    if (!v) continue;
    const norm = normalizeFetchUrl(v, false);
    if (norm) {
      lazyRaw = v;
      lazyNorm = norm;
      break;
    }
  }

  let chosenRaw = '';
  let chosenNorm: { fetchUrl: string; isDataUri: boolean } | null = null;
  if (lazyNorm && (!srcNorm || srcNorm.isDataUri || PLACEHOLDER_URL_RE.test(rawSrc))) {
    chosenRaw = lazyRaw;
    chosenNorm = lazyNorm;
  } else if (srcNorm) {
    chosenRaw = rawSrc;
    chosenNorm = srcNorm;
  } else if (lazyNorm) {
    chosenRaw = lazyRaw;
    chosenNorm = lazyNorm;
  }

  if (!chosenNorm) return null;

  const alt = decodeHtmlEntities(attrs.get('alt') ?? '');
  let width: string | undefined;
  const rawWidth = (attrs.get('width') ?? '').trim();
  const widthMatch = rawWidth.match(/^(\d+)(?:px)?$/i);
  if (widthMatch?.[1]) {
    const px = parseInt(widthMatch[1], 10);
    if (px >= 16 && px <= 4096) width = String(px);
  }

  return {
    end,
    rawUrl: chosenRaw,
    fetchUrl: chosenNorm.fetchUrl,
    isDataUri: chosenNorm.isDataUri,
    alt,
    width,
  };
}

function extractFrontmatterImages(
  content: string,
  propNames: string[]
): ExtractedImageRef[] {
  if (propNames.length === 0) return [];
  const fm = extractFrontmatterRange(content);
  if (!fm) return [];

  const allowed = new Set(propNames.map(p => p.trim().toLowerCase()).filter(Boolean));
  if (allowed.size === 0) return [];

  const refs: ExtractedImageRef[] = [];
  const yaml = fm.yaml;
  let offset = 0;
  const lineRe = /^([ \t]*)([A-Za-z0-9_-]+)([ \t]*:[ \t]*)(["']?)(https?:\/\/[^\s"'#]+)\4([ \t]*(?:#.*)?)$/;

  for (const rawLine of yaml.split('\n')) {
    const cleanLine = rawLine.replace(/\r$/, '');
    const m = cleanLine.match(lineRe);
    if (m) {
      const key = m[2]!;
      const quote = (m[4] ?? '') as '"' | "'" | '';
      const rawUrl = m[5]!;
      if (allowed.has(key.toLowerCase())) {
        const norm = normalizeFetchUrl(rawUrl, false);
        if (norm) {
          const valPrefixLen = m[1]!.length + m[2]!.length + m[3]!.length;
          const valStart = fm.yamlStart + offset + valPrefixLen;
          const valEnd = valStart + quote.length + rawUrl.length + quote.length;
          refs.push({
            kind: 'frontmatter',
            rawMatch: content.slice(valStart, valEnd),
            start: valStart,
            end: valEnd,
            rawUrl,
            fetchUrl: norm.fetchUrl,
            isDataUri: false,
            alt: '',
            inTable: false,
            frontmatterKey: key,
            frontmatterQuote: quote,
          });
        }
      }
    }
    offset += rawLine.length + 1;
  }

  return refs;
}

export interface ExtractImagesOptions {
  includeBase64?: boolean;
  includeFrontmatterProps?: string[];
}

export function extractImages(content: string, opts: ExtractImagesOptions = {}): ExtractedImageRef[] {
  const includeBase64 = opts.includeBase64 ?? false;
  const refs: ExtractedImageRef[] = [];

  // 1. Optional frontmatter image properties
  if (opts.includeFrontmatterProps && opts.includeFrontmatterProps.length > 0) {
    refs.push(...extractFrontmatterImages(content, opts.includeFrontmatterProps));
  }

  // 2. Scan body outside protected ranges (frontmatter, fenced code blocks, inline code)
  const protectedRanges = computeProtectedRanges(content);

  // Build unprotected intervals
  const intervals: Array<[number, number]> = [];
  let cursor = 0;
  for (const [s, e] of protectedRanges) {
    if (cursor < s) intervals.push([cursor, s]);
    cursor = Math.max(cursor, e);
  }
  if (cursor < content.length) intervals.push([cursor, content.length]);

  for (const [segStart, segEnd] of intervals) {
    let i = segStart;
    while (i < segEnd) {
      const ch = content[i]!;

      // Skip escaped punctuation
      if (ch === '\\') {
        i += 2;
        continue;
      }

      // Skip inline code spans without splitting backticks inside image alt/attributes
      if (ch === '`') {
        const spanEnd = matchInlineCodeSpanEnd(content, i, segEnd);
        if (spanEnd !== -1) {
          i = spanEnd;
          continue;
        }
        let tickLen = 1;
        while (i + tickLen < segEnd && content[i + tickLen] === '`') tickLen++;
        i += tickLen;
        continue;
      }

      // Case A: Linked Markdown image [![alt](url)](linkUrl)
      if (ch === '[' && i + 2 < segEnd && content[i + 1] === '!' && content[i + 2] === '[') {
        const inner = parseMarkdownImageAt(content, i + 1, segEnd);
        if (inner && inner.end < segEnd && content[inner.end] === ']' && content[inner.end + 1] === '(') {
          const outer = parseLinkDestinationAfterBracket(content, inner.end + 1, segEnd);
          if (outer) {
            const norm = normalizeFetchUrl(inner.rawUrl, includeBase64);
            if (norm) {
              refs.push({
                kind: 'linked-markdown',
                rawMatch: content.slice(i, outer.end),
                start: i,
                end: outer.end,
                rawUrl: inner.rawUrl,
                fetchUrl: norm.fetchUrl,
                isDataUri: norm.isDataUri,
                alt: inner.alt,
                linkUrl: outer.linkUrl,
                inTable: isPositionInMarkdownTable(content, i, outer.end),
              });
              i = outer.end;
              continue;
            }
          }
        }
      }

      // Case B: Markdown image ![alt](url)
      if (ch === '!' && i + 1 < segEnd && content[i + 1] === '[') {
        const mdImg = parseMarkdownImageAt(content, i, segEnd);
        if (mdImg) {
          const norm = normalizeFetchUrl(mdImg.rawUrl, includeBase64);
          if (norm) {
            refs.push({
              kind: 'markdown',
              rawMatch: content.slice(mdImg.start, mdImg.end),
              start: mdImg.start,
              end: mdImg.end,
              rawUrl: mdImg.rawUrl,
              fetchUrl: norm.fetchUrl,
              isDataUri: norm.isDataUri,
              alt: mdImg.alt,
              inTable: isPositionInMarkdownTable(content, mdImg.start, mdImg.end),
            });
            i = mdImg.end;
            continue;
          }
        }
      }

      // Case C: HTML <img> tag
      if (ch === '<') {
        const htmlImg = parseHtmlImgTagAt(content, i, segEnd, includeBase64);
        if (htmlImg) {
          refs.push({
            kind: 'html',
            rawMatch: content.slice(i, htmlImg.end),
            start: i,
            end: htmlImg.end,
            rawUrl: htmlImg.rawUrl,
            fetchUrl: htmlImg.fetchUrl,
            isDataUri: htmlImg.isDataUri,
            alt: htmlImg.alt,
            width: htmlImg.width,
            inTable: isPositionInMarkdownTable(content, i, htmlImg.end),
          });
          i = htmlImg.end;
          continue;
        }
      }

      i++;
    }
  }

  return refs;
}

export function extractUniqueFetchUrls(content: string, opts: ExtractImagesOptions = {}): string[] {
  const refs = extractImages(content, opts);
  return [...new Set(refs.map(r => r.fetchUrl))];
}

function sanitizeAltForLink(alt: string, useMarkdownLinks: boolean, inTable: boolean): string {
  let clean = alt.replace(/\r?\n+/g, ' ').trim();
  if (useMarkdownLinks) {
    // Normalize existing \[ / \] escapes before re-escaping all brackets uniformly
    clean = clean.replace(/\\([\[\]])/g, '$1').replace(/([\[\]])/g, '\\$1');
    // Prevent an odd trailing backslash from escaping the closing ']' of ![alt](...)
    clean = clean.replace(/\\+$/, (bs) => (bs.length % 2 === 1 ? bs.slice(0, -1) : bs));
    if (inTable) clean = clean.replace(/\\?\|/g, (m) => (m === '\\|' ? m : '\\|'));
    return clean;
  }
  // Wikilink display text: strip leading '|' or '\|' (handles ![|300](url) and table-escaped \|300),
  // unescape brackets and remove ']' / '[' that would corrupt ![[...|...]] syntax, and strip trailing '\'
  clean = clean
    .replace(/^(?:\\?\|)+/, '')
    .replace(/\\([\[\]])/g, '$1')
    .replace(/[\[\]]+/g, '')
    .replace(/\\+$/, '')
    .trim();
  if (inTable) clean = clean.replace(/\\?\|/g, (m) => (m === '\\|' ? m : '\\|'));
  return clean;
}

export function formatImageReplacement(
  ref: ExtractedImageRef,
  linkText: string,
  useMarkdownLinks: boolean
): string {
  if (ref.kind === 'frontmatter') {
    const quote = ref.frontmatterQuote || '"';
    const escaped = quote === "'"
      ? linkText.replace(/'/g, "''")
      : linkText.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    if (useMarkdownLinks) {
      return `${quote}${escaped}${quote}`;
    }
    // YAML 1.2 parses unquoted [[foo]] as nested arrays; always quote wikilinks in frontmatter
    return `${quote}[[${escaped}]]${quote}`;
  }

  let effectiveAlt = sanitizeAltForLink(ref.alt, useMarkdownLinks, ref.inTable);
  // Preserve HTML width attribute when present and alt doesn't already specify a size suffix
  if (ref.kind === 'html' && ref.width && !/(?:^|\|)\d+(?:x\d+)?$/.test(effectiveAlt)) {
    const pipeSep = ref.inTable ? '\\|' : '|';
    effectiveAlt = effectiveAlt ? `${effectiveAlt}${pipeSep}${ref.width}` : ref.width;
  }

  if (ref.kind === 'linked-markdown' && useMarkdownLinks && ref.linkUrl) {
    const safeOuter = /[\s()<>]/.test(ref.linkUrl) ? `<${ref.linkUrl}>` : ref.linkUrl;
    return `[![${effectiveAlt}](<${linkText}>)](${safeOuter})`;
  }

  if (useMarkdownLinks) {
    return `![${effectiveAlt}](<${linkText}>)`;
  }

  const pipeSep = ref.inTable ? '\\|' : '|';
  return effectiveAlt ? `![[${linkText}${pipeSep}${effectiveAlt}]]` : `![[${linkText}]]`;
}

// Re-parse fresh content and splice replacements right-to-left (zero offset drift, zero regex injection)
export function applyImageReplacements(
  content: string,
  urlToLinkText: Map<string, string>,
  opts: ExtractImagesOptions & { useMarkdownLinks: boolean }
): { updated: string; replacedCount: number } {
  const refs = extractImages(content, opts);
  const matching = refs
    .filter(r => urlToLinkText.has(r.fetchUrl))
    .sort((a, b) => b.start - a.start);

  if (matching.length === 0) return { updated: content, replacedCount: 0 };

  let updated = content;
  let replacedCount = 0;
  let lastStart = Number.POSITIVE_INFINITY;

  for (const ref of matching) {
    // Guard against any hypothetical overlap
    if (ref.end > lastStart) continue;
    const linkText = urlToLinkText.get(ref.fetchUrl);
    if (!linkText) continue;
    const replacement = formatImageReplacement(ref, linkText, opts.useMarkdownLinks);
    updated = updated.slice(0, ref.start) + replacement + updated.slice(ref.end);
    lastStart = ref.start;
    replacedCount++;
  }

  return { updated, replacedCount };
}
