// Optional zero-dependency client-side image compression & resizing via HTML5 Canvas.
// Safely skips SVG, GIF, ICO, AVIF, and animated WebP; keeps original if output isn't smaller (unless resized).

import { CompressionFormat } from './types';
import { sniffImageFormat } from './validator';

export interface CompressionOptions {
  enabled: boolean;
  format: CompressionFormat;
  quality: number; // 10..100
  maxWidth: number; // 0 = no resize
}

export interface CompressionResult {
  buffer: ArrayBuffer;
  ext: string;
  mime: string;
  compressed: boolean;
}

const SKIP_EXTENSIONS = new Set(['.svg', '.gif', '.ico', '.avif']);

async function decodeToDrawable(
  blob: Blob
): Promise<{ width: number; height: number; draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void; cleanup: () => void }> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob);
    return {
      width: bitmap.width,
      height: bitmap.height,
      draw: (ctx, w, h) => ctx.drawImage(bitmap, 0, 0, w, h),
      cleanup: () => bitmap.close(),
    };
  }

  // Fallback using HTMLImageElement
  const objUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objUrl;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(objUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objUrl);
    throw err;
  }
}

export async function compressImageIfEnabled(
  buffer: ArrayBuffer,
  ext: string,
  mime: string,
  isAnimated: boolean,
  opts: CompressionOptions
): Promise<CompressionResult> {
  const unchanged: CompressionResult = { buffer, ext, mime, compressed: false };

  if (!opts.enabled) return unchanged;
  if (isAnimated || SKIP_EXTENSIONS.has(ext.toLowerCase())) return unchanged;
  if (typeof document === 'undefined' || typeof Blob === 'undefined') return unchanged;

  const targetMime = opts.format === 'jpeg' ? 'image/jpeg' : 'image/webp';
  const targetExt = opts.format === 'jpeg' ? '.jpg' : '.webp';
  const quality = Math.max(0.1, Math.min(1.0, (opts.quality || 85) / 100));

  let decoded: Awaited<ReturnType<typeof decodeToDrawable>> | null = null;
  let canvas: HTMLCanvasElement | null = null;
  try {
    const inputBlob = new Blob([buffer], { type: mime || 'image/png' });
    decoded = await decodeToDrawable(inputBlob);
    if (decoded.width <= 0 || decoded.height <= 0) return unchanged;

    let targetW = decoded.width;
    let targetH = decoded.height;
    let resized = false;
    if (opts.maxWidth > 0 && decoded.width > opts.maxWidth) {
      const ratio = opts.maxWidth / decoded.width;
      targetW = opts.maxWidth;
      targetH = Math.max(1, Math.round(decoded.height * ratio));
      resized = true;
    }

    canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return unchanged;

    // Fill white background when converting transparent images to JPEG
    if (targetMime === 'image/jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    decoded.draw(ctx, targetW, targetH);

    const activeCanvas = canvas;
    const outBlob = await new Promise<Blob | null>(resolve => {
      activeCanvas.toBlob(b => resolve(b), targetMime, quality);
    });
    if (!outBlob) return unchanged;

    const outBuffer = await outBlob.arrayBuffer();
    const sniffed = sniffImageFormat(outBuffer);
    // Reject if browser didn't support requested format and silently fell back (e.g., to PNG)
    if (!sniffed || sniffed.ext !== targetExt) return unchanged;

    // Only accept conversion if resized OR strictly smaller than original
    if (!resized && outBuffer.byteLength >= buffer.byteLength) {
      return unchanged;
    }

    return {
      buffer: outBuffer,
      ext: targetExt,
      mime: targetMime,
      compressed: true,
    };
  } catch {
    return unchanged;
  } finally {
    decoded?.cleanup();
    // Explicitly release Canvas backing store (important on iOS WKWebView during batch runs)
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}
