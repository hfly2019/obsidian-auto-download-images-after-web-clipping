// Pure template, path normalization, and folder matching utilities (no Obsidian runtime dependency)

export interface RandomTokenFormat {
  digits: boolean;
  letters: boolean;
  letterCase: 'lower' | 'mixed' | 'upper';
  length: number;
}

export interface TemplateContext {
  noteName: string;
  notePath?: string;
  index?: number;
  date?: Date;
  hash?: string;
  keepSpaces?: boolean;
}

export function zeroPad(num: number, width: number): string {
  let s = String(num);
  while (s.length < width) s = '0' + s;
  return s;
}

// Hand-written date formatter subset (no moment dependency).
// Supported tokens: YYYY YY MM M DD D HH H mm m ss s SSS
export function formatDateToken(token: string, date: Date = new Date()): string {
  const map: Record<string, string> = {
    'YYYY': String(date.getFullYear()),
    'YY': String(date.getFullYear()).slice(-2),
    'MM': zeroPad(date.getMonth() + 1, 2),
    'M': String(date.getMonth() + 1),
    'DD': zeroPad(date.getDate(), 2),
    'D': String(date.getDate()),
    'HH': zeroPad(date.getHours(), 2),
    'H': String(date.getHours()),
    'mm': zeroPad(date.getMinutes(), 2),
    'm': String(date.getMinutes()),
    'ss': zeroPad(date.getSeconds(), 2),
    's': String(date.getSeconds()),
    'SSS': zeroPad(date.getMilliseconds(), 3),
  };
  return token.replace(/YYYY|YY|MM|M|DD|D|HH|H|mm|m|ss|s|SSS/g, (m) => map[m] ?? m);
}

// Random token semantics ported from obsidian-custom-attachment-location:
// {{random:{length:6}}} -> 6 chars from 0-9A-Z
export function parseRandomTokenFormat(raw?: string): RandomTokenFormat {
  const format: RandomTokenFormat = { digits: true, letters: true, letterCase: 'upper', length: 6 };
  if (!raw) return format;
  const text = raw.trim();
  if (/^\d+$/.test(text)) {
    format.length = Math.max(1, Math.min(64, parseInt(text, 10)));
    return format;
  }
  const lengthMatch = text.match(/length:\s*(\d+)/i);
  if (lengthMatch?.[1]) {
    format.length = Math.max(1, Math.min(64, parseInt(lengthMatch[1], 10)));
  }
  if (/\bdigits:\s*false\b/i.test(text)) format.digits = false;
  if (/\bletters:\s*false\b/i.test(text)) format.letters = false;
  const caseMatch = text.match(/letterCase:\s*['"]?(lower|mixed|upper)['"]?/i);
  if (caseMatch?.[1]) {
    format.letterCase = caseMatch[1].toLowerCase() as RandomTokenFormat['letterCase'];
  }
  return format;
}

export function fillRandomToken(raw?: string): string {
  const format = parseRandomTokenFormat(raw);
  let symbols = '';
  if (format.digits) symbols += '0123456789';
  if (format.letters) {
    if (format.letterCase === 'lower') symbols += 'abcdefghijklmnopqrstuvwxyz';
    else if (format.letterCase === 'mixed') symbols += 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
    else symbols += 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  }
  if (!symbols) return '';
  let result = '';
  for (let i = 0; i < format.length; i++) {
    result += symbols[Math.floor(Math.random() * symbols.length)];
  }
  return result;
}

export function sanitizeNoteName(basename: string, keepSpaces = false): string {
  let out = basename.replace(/[\\/:*?"<>|]/g, '_');
  if (!keepSpaces) out = out.replace(/\s+/g, '-');
  return out;
}

// Sanitize a single folder segment. Returns empty string if segment becomes empty or traversal-like.
export function sanitizeFolderSegment(name: string, keepSpaces = false): string {
  let out = name.replace(/[\\/:*?"<>|]/g, '_');
  if (!keepSpaces) out = out.replace(/\s+/g, '-');
  out = out.replace(/^[.\s]+|[.\s]+$/g, '');
  if (!out || out === '.' || out === '..') return '';
  return out;
}

export function sanitizeFolderName(name: string, keepSpaces = false): string {
  return sanitizeFolderSegment(name, keepSpaces) || 'attachments';
}

export function normalizeVaultPath(rawPath: string): string {
  const cleaned = rawPath.replace(/\\/g, '/').replace(/\/+/g, '/').trim();
  if (cleaned === '/' || cleaned === '') return '';
  return cleaned.replace(/^\/+|\/+$/g, '');
}

function expandTokensInText(
  input: string,
  ctx: Required<Pick<TemplateContext, 'noteName' | 'index' | 'date' | 'hash'>>
): string {
  let out = input;
  out = out.replace(/\{{1,2}date:([^}]+)\}{1,2}/g, (_, fmt: string) => formatDateToken(fmt, ctx.date));
  out = out.replace(/\{{1,2}random(?::(\{[^{}]*\}|[^}]+))?\}{1,2}/gi, (_, raw?: string) => fillRandomToken(raw));
  out = out.replace(/\{{1,2}hash(?::(\d+))?\}{1,2}/gi, (_, lenStr?: string) => {
    if (!ctx.hash) return '';
    const len = lenStr ? Math.max(1, Math.min(64, parseInt(lenStr, 10))) : 8;
    return ctx.hash.slice(0, len);
  });
  // Use callback replacement so '$' characters in noteName are never interpreted as regex backrefs
  out = out.replace(/\{{1,2}notename\}{1,2}/gi, () => ctx.noteName);
  out = out.replace(/\{{1,2}index:(\d+)\}{1,2}/gi, (_, digits: string) => {
    const width = digits.length;
    const start = parseInt(digits, 10);
    return zeroPad(start + ctx.index, width);
  });
  return out;
}

// Resolve a filename template to a safe stem (without extension)
export function formatNameTemplate(
  template: string,
  noteName: string,
  index: number,
  keepSpaces = false,
  extra?: { date?: Date; hash?: string }
): string {
  const expanded = expandTokensInText(template, {
    noteName,
    index,
    date: extra?.date ?? new Date(),
    hash: extra?.hash ?? '',
  });
  let out = expanded.replace(/[\\/:*?"<>|]/g, '_');
  if (!keepSpaces) out = out.replace(/\s+/g, '-');
  out = out.replace(/^[.\s]+|[.\s]+$/g, '');
  return out || `att_${index + 1}`;
}

// Resolve a vault-root path template cleanly (fixes root {notepath} & leading/trailing '/' bugs)
export function formatPathTemplate(template: string, ctx: TemplateContext): string {
  const keepSpaces = ctx.keepSpaces ?? false;
  const safeNoteName = sanitizeNoteName(ctx.noteName, keepSpaces);
  const cleanNotePath = normalizeVaultPath(ctx.notePath ?? '');

  // Expand {notepath} / {{notepath}} first since it may contain multiple '/' segments
  const withNotePath = template
    .replace(/\\/g, '/')
    .replace(/\{{1,2}notepath\}{1,2}/gi, () => cleanNotePath);

  const segments = withNotePath
    .split('/')
    .filter(seg => seg.trim().length > 0)
    .map(seg => {
      const expanded = expandTokensInText(seg, {
        noteName: safeNoteName,
        index: ctx.index ?? 0,
        date: ctx.date ?? new Date(),
        hash: ctx.hash ?? '',
      });
      return sanitizeFolderSegment(expanded, keepSpaces);
    })
    .filter(seg => seg.length > 0);

  return segments.length > 0 ? segments.join('/') : 'attachments';
}

// Render live preview for settings UI (supports BOTH single and double braces consistently)
export function buildTemplatePreview(
  template: string,
  mode: 'path' | 'filename',
  opts: {
    noteNamePlaceholder: string;
    notePathPlaceholder: string;
    keepSpaces: boolean;
    date?: Date;
  }
): string {
  const NAME_SENTINEL = '\uE000';
  const PATH_SENTINEL = '\uE001';
  const date = opts.date ?? new Date();
  const sampleHash = '9f86d081884c7d65';

  const restore = (s: string): string =>
    s.split(PATH_SENTINEL).join(opts.notePathPlaceholder).split(NAME_SENTINEL).join(opts.noteNamePlaceholder);

  const guarded = template
    .replace(/\{{1,2}notepath\}{1,2}/gi, PATH_SENTINEL)
    .replace(/\{{1,2}notename\}{1,2}/gi, NAME_SENTINEL);

  if (mode === 'path') {
    const rendered = formatPathTemplate(guarded, {
      noteName: NAME_SENTINEL,
      notePath: PATH_SENTINEL,
      index: 0,
      date,
      hash: '',
      keepSpaces: opts.keepSpaces,
    });
    return restore(rendered);
  }

  const stem = formatNameTemplate(guarded, NAME_SENTINEL, 0, opts.keepSpaces, {
    date,
    hash: sampleHash,
  });
  return restore(stem) + '.webp';
}

// Parse newline-separated folder config into normalized vault prefixes ('/' or '*' means whole vault)
export function parseFolderLines(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed === '/' || trimmed === '*' || trimmed === '.') {
      if (!seen.has('*')) {
        seen.add('*');
        out.push('*');
      }
      continue;
    }
    const norm = normalizeVaultPath(trimmed);
    if (norm && !seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  return out;
}

export function parseListItems(raw: string): string[] {
  return raw
    .split(/[\r\n,]+/)
    .map(s => s.trim())
    .filter(s => s.length > 0);
}

export function isPathWatched(
  filePath: string,
  watchFolders: string[],
  excludeFolders: string[] = []
): boolean {
  const normFile = normalizeVaultPath(filePath);
  if (!normFile) return false;

  // Exclude rules take precedence
  for (const ex of excludeFolders) {
    if (ex === '*') return false;
    if (normFile === ex || normFile.startsWith(ex + '/')) return false;
  }

  return watchFolders.some(folder => {
    if (folder === '*') return true;
    return normFile.startsWith(folder + '/');
  });
}
