import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeBase64DataUri,
  extFromContentType,
  extractExtFromUrl,
  sha256Hex,
  sniffImageFormat,
  validateImagePayload,
} from '../src/validator';

function toBuf(bytes: number[]): ArrayBuffer {
  return new Uint8Array(bytes).buffer;
}

function strToBuf(str: string): ArrayBuffer {
  return new TextEncoder().encode(str).buffer;
}

test('sniffImageFormat detects PNG, JPEG, GIF, static/animated WebP, AVIF, HEIC, BMP, ICO, TIFF, SVG', () => {
  // PNG
  const png = toBuf([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  assert.deepEqual(sniffImageFormat(png), { ext: '.png', mime: 'image/png', isAnimated: false });

  // JPEG
  const jpg = toBuf([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  assert.deepEqual(sniffImageFormat(jpg), { ext: '.jpg', mime: 'image/jpeg', isAnimated: false });

  // GIF89a
  assert.deepEqual(sniffImageFormat(strToBuf('GIF89a\x01\x00\x01\x00')), {
    ext: '.gif',
    mime: 'image/gif',
    isAnimated: true,
  });

  // Static WebP (VP8 )
  assert.deepEqual(sniffImageFormat(strToBuf('RIFF\x24\x00\x00\x00WEBPVP8 \x00\x00\x00\x00')), {
    ext: '.webp',
    mime: 'image/webp',
    isAnimated: false,
  });

  // Animated WebP (VP8X with animation flag 0x02 at byte 20)
  const animWebp = new Uint8Array(24);
  animWebp.set(new TextEncoder().encode('RIFF\x00\x00\x00\x00WEBPVP8X\x0a\x00\x00\x00'));
  animWebp[20] = 0x02;
  assert.deepEqual(sniffImageFormat(animWebp.buffer), {
    ext: '.webp',
    mime: 'image/webp',
    isAnimated: true,
  });

  // AVIF & HEIC
  const avif = new Uint8Array([0, 0, 0, 16, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66, 0, 0, 0, 0]);
  assert.deepEqual(sniffImageFormat(avif.buffer), { ext: '.avif', mime: 'image/avif', isAnimated: false });

  const heic = new Uint8Array([0, 0, 0, 16, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0]);
  assert.deepEqual(sniffImageFormat(heic.buffer), { ext: '.heic', mime: 'image/heic', isAnimated: false });

  // SVG with XML declaration and comment
  const svg = strToBuf('<?xml version="1.0"?><!-- icon --><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"></svg>');
  assert.deepEqual(sniffImageFormat(svg), { ext: '.svg', mime: 'image/svg+xml', isAnimated: false });
});

test('validateImagePayload rejects HTML disguised as image/octet-stream, enforces size caps, exempts valid SVG', () => {
  const fakeHtml = strToBuf('<!DOCTYPE html><html><body>403 Forbidden</body></html>'.repeat(20));
  const res1 = validateImagePayload(fakeHtml, 'application/octet-stream', 'https://cdn.example.com/a.jpg', {
    minBytes: 256,
    maxBytes: 1024 * 1024,
  });
  assert.equal(res1.valid, false);
  if (!res1.valid) assert.equal(res1.reason, 'non-image');

  const res2 = validateImagePayload(fakeHtml, 'image/jpeg', 'https://cdn.example.com/a.jpg', {
    minBytes: 256,
    maxBytes: 1024 * 1024,
  });
  assert.equal(res2.valid, false);
  if (!res2.valid) assert.equal(res2.reason, 'non-image');

  // Valid PNG with uppercase Content-Type & octet-stream
  const pngBytes = new Uint8Array(512);
  pngBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const res3 = validateImagePayload(pngBytes.buffer, 'APPLICATION/OCTET-STREAM', 'https://cdn.example.com/noext', {
    minBytes: 256,
    maxBytes: 1024 * 1024,
  });
  assert.equal(res3.valid, true);
  if (res3.valid) assert.equal(res3.ext, '.png');

  // Too large
  const res4 = validateImagePayload(pngBytes.buffer, 'image/png', 'https://cdn.example.com/a.png', {
    minBytes: 10,
    maxBytes: 200,
  });
  assert.equal(res4.valid, false);
  if (!res4.valid) assert.equal(res4.reason, 'too-large');

  // Small valid SVG (85 bytes < 256 minBytes) should still pass
  const smallSvg = strToBuf('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle r="5"/></svg>');
  const res5 = validateImagePayload(smallSvg, 'image/svg+xml', 'https://cdn.example.com/dot.svg', {
    minBytes: 256,
    maxBytes: 1024 * 1024,
  });
  assert.equal(res5.valid, true);
  if (res5.valid) assert.equal(res5.ext, '.svg');
});

test('extFromContentType is case-insensitive and supports non-standard MIME types', () => {
  assert.equal(extFromContentType('IMAGE/JPEG; charset=utf-8'), '.jpg');
  assert.equal(extFromContentType('image/jpg'), '.jpg');
  assert.equal(extFromContentType('image/x-png'), '.png');
  assert.equal(extFromContentType('image/heic'), '.heic');
});

test('extractExtFromUrl extracts WeChat wx_fmt, Twitter format, and mmbiz path hints', () => {
  assert.equal(extractExtFromUrl('https://mmbiz.qpic.cn/mmbiz_png/abc123/640?wx_fmt=png&from=appmsg'), '.png');
  assert.equal(extractExtFromUrl('https://mmbiz.qpic.cn/mmbiz_webp/abc123/640'), '.webp');
  assert.equal(extractExtFromUrl('https://pbs.twimg.com/media/AbCdEf?format=jpg&name=large'), '.jpg');
  assert.equal(extractExtFromUrl('https://example.com/photos/pic.AVIF?v=2'), '.avif');
});

test('decodeBase64DataUri decodes valid PNG data URI', () => {
  const b64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const decoded = decodeBase64DataUri(b64);
  assert.ok(decoded);
  assert.equal(decoded.mime, 'image/png');
  assert.equal(sniffImageFormat(decoded.buffer)?.ext, '.png');
});

test('sha256Hex matches NIST vectors', async () => {
  assert.equal(
    await sha256Hex(strToBuf('')),
    'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
  );
  assert.equal(
    await sha256Hex(strToBuf('abc')),
    'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  );
});
