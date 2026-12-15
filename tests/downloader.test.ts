import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HttpFetchFn,
  buildRefererChain,
  downloadImageWithRetry,
  isUrlIgnored,
  sanitizeUserAgent,
} from '../src/downloader';

function makePngBuffer(size = 512): ArrayBuffer {
  const bytes = new Uint8Array(size);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return bytes.buffer;
}

const noSleep = async () => {};

test('sanitizeUserAgent strips Electron and Obsidian tokens', () => {
  const ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130.0.0.0 Obsidian/1.8.7 Electron/32.2.0 Safari/537.36';
  const clean = sanitizeUserAgent(ua);
  assert.equal(clean.includes('Electron'), false);
  assert.equal(clean.includes('Obsidian'), false);
  assert.ok(clean.includes('Chrome/130.0.0.0'));
});

test('buildRefererChain produces ordered deduplicated strategy including domain hint and no-referer', () => {
  const chain = buildRefererChain(
    'https://mmbiz.qpic.cn/mmbiz_png/abc/640?wx_fmt=png',
    'https://example.com/repost'
  );
  assert.deepEqual(chain, [
    'https://example.com/repost',
    'https://mp.weixin.qq.com/',
    null,
    'https://mmbiz.qpic.cn',
  ]);
});

test('isUrlIgnored matches exact/subdomain hostnames and wildcards without false positives', () => {
  const patterns = ['shields.io', '*/tracking/*', 'analytics.example.com'];
  assert.equal(isUrlIgnored('https://img.shields.io/badge/v-1.svg', patterns), true);
  assert.equal(isUrlIgnored('https://shields.io/a.svg', patterns), true);
  assert.equal(isUrlIgnored('https://notshields.io/a.svg', patterns), false);
  assert.equal(isUrlIgnored('https://cdn.site.com/tracking/pixel.png', patterns), true);
});

test('downloadImageWithRetry falls back across 403 and fake-200-HTML to no-Referer and succeeds', async () => {
  const seenReferers: Array<string | undefined> = [];
  const fakeHtml = new TextEncoder().encode('<!DOCTYPE html><html>Hotlink blocked</html>'.repeat(20)).buffer;
  const realPng = makePngBuffer();

  const mockFetch: HttpFetchFn = async (params) => {
    seenReferers.push(params.headers['Referer']);
    if (seenReferers.length === 1) {
      return { status: 403, headers: {}, arrayBuffer: new ArrayBuffer(0) };
    }
    if (seenReferers.length === 2) {
      // Simulate CDN returning 200 OK with HTML block page for wrong Referer
      return { status: 200, headers: { 'Content-Type': 'text/html' }, arrayBuffer: fakeHtml };
    }
    // 3rd attempt has no Referer header -> succeeds!
    assert.equal('Referer' in params.headers, false);
    return { status: 200, headers: { 'Content-Type': 'image/png' }, arrayBuffer: realPng };
  };

  const result = await downloadImageWithRetry(
    mockFetch,
    'https://mmbiz.qpic.cn/mmbiz_png/abc/640',
    {
      pageReferer: 'https://thirdparty.site/post',
      timeoutMs: 5000,
      minBytes: 256,
      maxBytes: 1024 * 1024,
      sleepFn: noSleep,
    }
  );

  assert.equal(result.ok, true);
  if (result.ok) assert.equal(result.ext, '.png');
  assert.deepEqual(seenReferers, [
    'https://thirdparty.site/post',
    'https://mp.weixin.qq.com/',
    undefined,
  ]);
});

test('downloadImageWithRetry retries 429 and 503 with backoff, gives up immediately on 404', async () => {
  let calls429 = 0;
  const delays: number[] = [];
  const realPng = makePngBuffer();

  const fetch429: HttpFetchFn = async () => {
    calls429++;
    if (calls429 === 1) {
      return { status: 429, headers: { 'Retry-After': '2' }, arrayBuffer: new ArrayBuffer(0) };
    }
    return { status: 200, headers: { 'content-type': 'image/png' }, arrayBuffer: realPng };
  };

  const okRes = await downloadImageWithRetry(fetch429, 'http://localhost:8080/a.png', {
    timeoutMs: 5000,
    minBytes: 256,
    maxBytes: 1024 * 1024,
    sleepFn: async (ms) => { delays.push(ms); },
  });
  assert.equal(okRes.ok, true);
  assert.equal(calls429, 2);
  assert.deepEqual(delays, [2000]);

  // 404 gives up on first attempt
  let calls404 = 0;
  const fetch404: HttpFetchFn = async () => {
    calls404++;
    return { status: 404, headers: {}, arrayBuffer: new ArrayBuffer(0) };
  };
  const failRes = await downloadImageWithRetry(fetch404, 'https://example.com/missing.png', {
    pageReferer: 'https://example.com/page',
    timeoutMs: 5000,
    minBytes: 256,
    maxBytes: 1024 * 1024,
    sleepFn: noSleep,
  });
  assert.equal(failRes.ok, false);
  assert.equal(calls404, 1);
});

test('downloadImageWithRetry aborts early after maxRetries on network errors (no referer multiplication)', async () => {
  let calls = 0;
  const failingFetch: HttpFetchFn = async () => {
    calls++;
    throw new Error('ECONNREFUSED');
  };

  const res = await downloadImageWithRetry(
    failingFetch,
    'https://mmbiz.qpic.cn/mmbiz_png/abc/640',
    {
      pageReferer: 'https://example.com/post',
      timeoutMs: 5000,
      minBytes: 256,
      maxBytes: 1024 * 1024,
      maxRetries: 3,
      sleepFn: noSleep,
    }
  );

  assert.equal(res.ok, false);
  assert.equal(calls, 3); // Strictly 3 attempts, NOT 3 * 4 = 12
});

test('regression: Unicode pageReferer is percent-encoded to ASCII and header TypeError falls back to next referer', async () => {
  const chain = buildRefererChain(
    'https://cdn.example.com/a.png',
    'https://zh.wikipedia.org/wiki/黑曜石#section'
  );
  assert.equal(chain[0], 'https://zh.wikipedia.org/wiki/%E9%BB%91%E6%9B%9C%E7%9F%B3');
  // Must be strictly ASCII so HTTP headers never reject it
  assert.match(chain[0]!, /^[\x20-\x7E]+$/);

  let calls = 0;
  const realPng = makePngBuffer();
  const typeErrFetch: HttpFetchFn = async (params) => {
    calls++;
    if (params.headers['Referer']) {
      throw new TypeError('Invalid character in header content');
    }
    return { status: 200, headers: { 'content-type': 'image/png' }, arrayBuffer: realPng };
  };
  const res = await downloadImageWithRetry(typeErrFetch, 'https://cdn.example.com/a.png', {
    pageReferer: 'https://example.com/page',
    timeoutMs: 5000,
    minBytes: 256,
    maxBytes: 1024 * 1024,
    sleepFn: noSleep,
  });
  assert.equal(res.ok, true);
  assert.equal(calls, 2);
});
