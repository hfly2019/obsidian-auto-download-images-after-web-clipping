// Pure binary validation, magic-byte sniffing, extension inference, base64 decoding & SHA-256

import { PayloadValidationResult } from './types';

export const DEFAULT_EXT = '.jpg';

export const MIME_EXT_MAP: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/pjpeg': '.jpg',
  'image/png': '.png',
  'image/x-png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
  'image/svg+xml': '.svg',
  'image/avif': '.avif',
  'image/bmp': '.bmp',
  'image/x-ms-bmp': '.bmp',
  'image/x-icon': '.ico',
  'image/vnd.microsoft.icon': '.ico',
  'image/tiff': '.tiff',
  'image/heic': '.heic',
  'image/heif': '.heif',
};

const EXT_NORMALIZE_MAP: Record<string, string> = {
  jpg: '.jpg',
  jpeg: '.jpg',
  jpe: '.jpg',
  png: '.png',
  gif: '.gif',
  webp: '.webp',
  svg: '.svg',
  avif: '.avif',
  bmp: '.bmp',
  ico: '.ico',
  tif: '.tiff',
  tiff: '.tiff',
  heic: '.heic',
  heif: '.heif',
};

const QUERY_FORMAT_KEYS = ['wx_fmt', 'format', 'fm', 'f', 'ext', 'type', 'image_type'];

export interface SniffedImage {
  ext: string;
  mime: string;
  isAnimated: boolean;
}

function bytesAscii(bytes: Uint8Array, start: number, length: number): string {
  let s = '';
  const end = Math.min(bytes.length, start + length);
  for (let i = start; i < end; i++) {
    s += String.fromCharCode(bytes[i]!);
  }
  return s;
}

function decodePrefixUtf8(bytes: Uint8Array, maxLen: number): string {
  const slice = bytes.subarray(0, Math.min(bytes.length, maxLen));
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8', { fatal: false }).decode(slice);
  }
  let s = '';
  for (let i = 0; i < slice.length; i++) s += String.fromCharCode(slice[i]!);
  return s;
}

function isSvgBuffer(bytes: Uint8Array): boolean {
  if (bytes.length < 16) return false;
  let offset = 0;
  // Strip UTF-8 BOM
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) offset = 3;
  const text = decodePrefixUtf8(bytes.subarray(offset), 1024);
  // Strip leading whitespace, XML declaration, comments, and SVG DOCTYPE
  let trimmed = text.trimStart();
  let changed = true;
  while (changed) {
    changed = false;
    if (/^<\?xml\b[^>]*\?>/i.test(trimmed)) {
      trimmed = trimmed.replace(/^<\?xml\b[^>]*\?>/i, '').trimStart();
      changed = true;
    } else if (trimmed.startsWith('<!--')) {
      const endComment = trimmed.indexOf('-->');
      if (endComment === -1) return false;
      trimmed = trimmed.slice(endComment + 3).trimStart();
      changed = true;
    } else if (/^<!doctype\s+svg\b[^>]*>/i.test(trimmed)) {
      trimmed = trimmed.replace(/^<!doctype\s+svg\b[^>]*>/i, '').trimStart();
      changed = true;
    }
  }
  return /^<svg(?:\s|>|\/)/i.test(trimmed);
}

export function sniffImageFormat(buffer: ArrayBuffer): SniffedImage | null {
  const bytes = new Uint8Array(buffer);
  const len = bytes.length;
  if (len < 4) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    len >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return { ext: '.png', mime: 'image/png', isAnimated: false };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: '.jpg', mime: 'image/jpeg', isAnimated: false };
  }

  // GIF: GIF87a / GIF89a (conservatively mark isAnimated=true to never flatten GIFs during compression)
  if (len >= 6) {
    const hdr = bytesAscii(bytes, 0, 6);
    if (hdr === 'GIF87a' || hdr === 'GIF89a') {
      return { ext: '.gif', mime: 'image/gif', isAnimated: true };
    }
  }

  // WebP: RIFF....WEBP
  if (len >= 12 && bytesAscii(bytes, 0, 4) === 'RIFF' && bytesAscii(bytes, 8, 4) === 'WEBP') {
    let isAnimated = false;
    if (len >= 21 && bytesAscii(bytes, 12, 4) === 'VP8X') {
      // VP8X flags byte at offset 20, bit 1 (0x02) indicates animation
      isAnimated = ((bytes[20] ?? 0) & 0x02) !== 0;
    }
    return { ext: '.webp', mime: 'image/webp', isAnimated };
  }

  // BMP: 42 4D
  if (bytes[0] === 0x42 && bytes[1] === 0x4d) {
    return { ext: '.bmp', mime: 'image/bmp', isAnimated: false };
  }

  // ICO: 00 00 01 00
  if (bytes[0] === 0x00 && bytes[1] === 0x00 && bytes[2] === 0x01 && bytes[3] === 0x00) {
    return { ext: '.ico', mime: 'image/x-icon', isAnimated: false };
  }

  // TIFF: II*\0 or MM\0*
  if (
    (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
    (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a)
  ) {
    return { ext: '.tiff', mime: 'image/tiff', isAnimated: false };
  }

  // ISO BMFF (AVIF / HEIC / HEIF): offset 4..7 === 'ftyp'
  if (len >= 12 && bytesAscii(bytes, 4, 4) === 'ftyp') {
    const brands: string[] = [bytesAscii(bytes, 8, 4)];
    const boxSize = Math.min(len, ((bytes[0]! << 24) | (bytes[1]! << 16) | (bytes[2]! << 8) | bytes[3]!) >>> 0, 64);
    for (let pos = 16; pos + 4 <= boxSize; pos += 4) {
      brands.push(bytesAscii(bytes, pos, 4));
    }
    if (brands.includes('avif') || brands.includes('avis')) {
      return { ext: '.avif', mime: 'image/avif', isAnimated: brands.includes('avis') };
    }
    if (brands.some(b => b === 'heic' || b === 'heix' || b === 'hevc' || b === 'hevx')) {
      return { ext: '.heic', mime: 'image/heic', isAnimated: false };
    }
    if (brands.some(b => b === 'mif1' || b === 'msf1' || b === 'heif')) {
      return { ext: '.heif', mime: 'image/heif', isAnimated: false };
    }
  }

  // SVG (UTF-8 XML text)
  if (isSvgBuffer(bytes)) {
    return { ext: '.svg', mime: 'image/svg+xml', isAnimated: false };
  }

  return null;
}

export function looksLikeHtmlOrText(buffer: ArrayBuffer): boolean {
  const bytes = new Uint8Array(buffer);
  if (bytes.length === 0) return true;
  const text = decodePrefixUtf8(bytes, 512).trimStart().toLowerCase();
  if (
    text.startsWith('<!doctype html') ||
    text.startsWith('<html') ||
    text.startsWith('<head') ||
    text.startsWith('<body') ||
    text.startsWith('<script') ||
    text.startsWith('<title') ||
    text.startsWith('<?xml') ||
    text.startsWith('{"error') ||
    text.startsWith('{"message') ||
    text.startsWith('{"code') ||
    text.startsWith('{"status') ||
    /^40[0-9]\s|^50[0-9]\s|^access denied|^forbidden/i.test(text)
  ) {
    return true;
  }
  return false;
}

export function extFromContentType(contentType: string): string | null {
  const mimeKey = (contentType.split(';')[0] ?? '').trim().toLowerCase();
  return MIME_EXT_MAP[mimeKey] ?? null;
}

export function extractExtFromUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    // 1. Check common CDN query parameters (?wx_fmt=png, ?format=jpg, ?fm=webp)
    for (const key of QUERY_FORMAT_KEYS) {
      const val = parsed.searchParams.get(key);
      if (val) {
        const clean = val.trim().toLowerCase().replace(/^\./, '');
        if (EXT_NORMALIZE_MAP[clean]) return EXT_NORMALIZE_MAP[clean]!;
      }
    }
    // 2. Check WeChat path hint (/mmbiz_png/, /mmbiz_jpg/, /mmbiz_gif/, /mmbiz_webp/)
    const wxMatch = parsed.pathname.match(/\/mmbiz_(png|jpe?g|gif|webp|bmp)\//i);
    if (wxMatch?.[1]) {
      const norm = EXT_NORMALIZE_MAP[wxMatch[1].toLowerCase()];
      if (norm) return norm;
    }
    // 3. Check pathname extension
    const dotMatch = parsed.pathname.match(/\.([a-z0-9]{2,5})$/i);
    if (dotMatch?.[1]) {
      const norm = EXT_NORMALIZE_MAP[dotMatch[1].toLowerCase()];
      if (norm) return norm;
    }
  } catch {
    // Fallback for non-URL strings
    const noQuery = (url.split('?')[0] ?? url).split('#')[0] ?? url;
    const dotMatch = noQuery.match(/\.([a-z0-9]{2,5})$/i);
    if (dotMatch?.[1]) {
      const norm = EXT_NORMALIZE_MAP[dotMatch[1].toLowerCase()];
      if (norm) return norm;
    }
  }
  return null;
}

export function validateImagePayload(
  buffer: ArrayBuffer,
  contentType: string,
  url: string,
  opts: { minBytes: number; maxBytes: number }
): PayloadValidationResult {
  const size = buffer.byteLength;
  if (size > opts.maxBytes) {
    return { valid: false, reason: 'too-large', detail: `${size}B > ${opts.maxBytes}B` };
  }

  const sniffed = sniffImageFormat(buffer);
  if (sniffed) {
    // Exempt valid SVG files >= 32B from minBytes check (small vector icons can be < 256B)
    const minRequired = sniffed.ext === '.svg' ? Math.min(32, opts.minBytes) : opts.minBytes;
    if (size < minRequired) {
      return { valid: false, reason: 'too-small', detail: `${size}B` };
    }
    return {
      valid: true,
      ext: sniffed.ext,
      mime: sniffed.mime,
      isAnimated: sniffed.isAnimated,
    };
  }

  // Magic bytes didn't match a known image signature:
  // Reject HTML / JSON / error text masquerading as binary or image
  if (looksLikeHtmlOrText(buffer)) {
    return { valid: false, reason: 'non-image', detail: contentType || 'html/text payload' };
  }

  const lowerCt = contentType.trim().toLowerCase();
  if (lowerCt.startsWith('image/')) {
    if (size < opts.minBytes) {
      return { valid: false, reason: 'too-small', detail: `${size}B` };
    }
    const ext = extFromContentType(lowerCt) ?? extractExtFromUrl(url) ?? DEFAULT_EXT;
    return {
      valid: true,
      ext,
      mime: (lowerCt.split(';')[0] ?? 'image/jpeg').trim(),
      isAnimated: ext === '.gif',
    };
  }

  return { valid: false, reason: 'non-image', detail: contentType || 'unrecognized binary' };
}

// Pure JS Base64 decoder (works identically on Desktop, Mobile WebView, and Node without Buffer)
export function decodeBase64DataUri(dataUri: string): { buffer: ArrayBuffer; mime: string } | null {
  const match = dataUri.match(/^data:(image\/[a-zA-Z0-9.+-]+)(?:;[^,]*)?;base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match?.[1] || !match[2]) return null;

  const mime = match[1].toLowerCase();
  const b64 = match[2].replace(/\s+/g, '');
  if (!b64) return null;

  try {
    if (typeof atob === 'function') {
      const bin = atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return { buffer: out.buffer, mime };
    }
  } catch {
    return null;
  }

  // Pure JS fallback when atob is absent
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Int16Array(128).fill(-1);
  for (let i = 0; i < alphabet.length; i++) lookup[alphabet.charCodeAt(i)] = i;

  const clean = b64.replace(/=+$/, '');
  const outLen = Math.floor((clean.length * 3) / 4);
  const out = new Uint8Array(outLen);
  let pos = 0;
  let bits = 0;
  let bitCount = 0;
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    const val = code < 128 ? lookup[code]! : -1;
    if (val < 0) return null;
    bits = (bits << 6) | val;
    bitCount += 6;
    if (bitCount >= 8) {
      bitCount -= 8;
      out[pos++] = (bits >>> bitCount) & 0xff;
    }
  }
  return { buffer: out.buffer, mime };
}

// Pure JS SHA-256 fallback (FIPS 180-4) for runtimes where crypto.subtle is unavailable
const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256PureJs(bytes: Uint8Array): string {
  const bitLen = bytes.length * 8;
  const paddedLen = Math.ceil((bytes.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const w15 = w[i - 15]!;
      const w2 = w[i - 2]!;
      const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
      const s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }

    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0;
      d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }

    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map(v => v.toString(16).padStart(8, '0'))
    .join('');
}

export async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  try {
    if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
      const digest = await globalThis.crypto.subtle.digest('SHA-256', buffer);
      const arr = new Uint8Array(digest);
      let hex = '';
      for (let i = 0; i < arr.length; i++) hex += arr[i]!.toString(16).padStart(2, '0');
      return hex;
    }
  } catch {
    // Fall back to pure JS SHA-256
  }
  return sha256PureJs(new Uint8Array(buffer));
}
