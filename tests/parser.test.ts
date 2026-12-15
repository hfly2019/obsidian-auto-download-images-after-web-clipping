import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyImageReplacements,
  decodeHtmlEntities,
  extractImages,
  extractSourceUrlFromFrontmatter,
} from '../src/parser';

test('decodeHtmlEntities performs single-pass entity decoding', () => {
  assert.equal(
    decodeHtmlEntities('https://mmbiz.qpic.cn/a?wx_fmt=png&amp;from=appmsg&amp;tp=webp'),
    'https://mmbiz.qpic.cn/a?wx_fmt=png&from=appmsg&tp=webp'
  );
  // Single pass must not double-decode &amp;lt;
  assert.equal(decodeHtmlEntities('&amp;lt;'), '&lt;');
});

test('skips fenced code blocks, inline code spans, and YAML frontmatter during extraction & replacement', () => {
  const md = [
    '---',
    'title: "Demo <img src=\\"https://example.com/in-yaml.png\\">"',
    'source: "https://blog.example.com/post"',
    '---',
    '',
    'Real image: ![ok](https://example.com/real.png)',
    '',
    'Inline code: `![code](https://example.com/inline.png)` and ``<img src="https://example.com/inline2.png">``',
    '',
    '```markdown',
    '![fenced](https://example.com/fenced.png)',
    '<img src="https://example.com/fenced-html.png" />',
    '```',
    '',
    '~~~html',
    '<img src="https://example.com/tilde.png">',
    '~~~',
  ].join('\n');

  const refs = extractImages(md);
  assert.equal(refs.length, 1);
  assert.equal(refs[0]!.fetchUrl, 'https://example.com/real.png');

  const map = new Map([
    ['https://example.com/real.png', 'assets/real.png'],
    ['https://example.com/fenced.png', 'assets/SHOULD_NOT_REPLACE.png'],
    ['https://example.com/inline.png', 'assets/SHOULD_NOT_REPLACE.png'],
  ]);
  const { updated, replacedCount } = applyImageReplacements(md, map, { useMarkdownLinks: false });
  assert.equal(replacedCount, 1);
  assert.ok(updated.includes('Real image: ![[assets/real.png|ok]]'));
  assert.ok(updated.includes('`![code](https://example.com/inline.png)`'));
  assert.ok(updated.includes('![fenced](https://example.com/fenced.png)'));
  assert.ok(updated.includes('<img src="https://example.com/tilde.png">'));
});

test('parses angle-bracket URLs, balanced parentheses URLs, escaped alt brackets, and linked images', () => {
  const md = [
    '![angle](<https://example.com/my photo (1).png> "title")',
    '![wiki](https://upload.wikimedia.org/wikipedia/commons/Foo_(bar).jpg)',
    '![fig \\[1\\]](https://example.com/fig1.png)',
    '[![click](https://example.com/thumb.png)](https://example.com/full)',
  ].join('\n');

  const refs = extractImages(md);
  assert.equal(refs.length, 4);
  assert.equal(refs[0]!.fetchUrl, 'https://example.com/my%20photo%20(1).png');
  assert.equal(refs[1]!.fetchUrl, 'https://upload.wikimedia.org/wikipedia/commons/Foo_(bar).jpg');
  assert.equal(refs[2]!.fetchUrl, 'https://example.com/fig1.png');
  assert.equal(refs[3]!.kind, 'linked-markdown');
  assert.equal(refs[3]!.fetchUrl, 'https://example.com/thumb.png');
  assert.equal(refs[3]!.linkUrl, 'https://example.com/full');

  const map = new Map([
    ['https://example.com/my%20photo%20(1).png', 'assets/a.png'],
    ['https://upload.wikimedia.org/wikipedia/commons/Foo_(bar).jpg', 'assets/b.jpg'],
    ['https://example.com/fig1.png', 'assets/c.png'],
    ['https://example.com/thumb.png', 'assets/d.png'],
  ]);

  const { updated: wikiOut } = applyImageReplacements(md, map, { useMarkdownLinks: false });
  assert.ok(wikiOut.includes('![[assets/a.png|angle]]'));
  assert.ok(wikiOut.includes('![[assets/b.jpg|wiki]]'));
  assert.ok(wikiOut.includes('![[assets/d.png|click]]'));

  const { updated: mdOut } = applyImageReplacements(md, map, { useMarkdownLinks: true });
  assert.ok(mdOut.includes('[![click](<assets/d.png>)](https://example.com/full)'));
});

test('handles HTML img entities (&amp;), lazy-load data-src, width attr, and > inside alt', () => {
  const md = [
    '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" data-src="https://mmbiz.qpic.cn/mmbiz_png/xyz/640?wx_fmt=png&amp;from=appmsg" alt="A > B" width="420">',
    'Also markdown: ![](https://mmbiz.qpic.cn/mmbiz_png/xyz/640?wx_fmt=png&from=appmsg)',
  ].join('\n');

  const refs = extractImages(md);
  assert.equal(refs.length, 2);
  // Both normalize to the EXACT same decoded URL!
  assert.equal(refs[0]!.fetchUrl, 'https://mmbiz.qpic.cn/mmbiz_png/xyz/640?wx_fmt=png&from=appmsg');
  assert.equal(refs[1]!.fetchUrl, refs[0]!.fetchUrl);
  assert.equal(refs[0]!.alt, 'A > B');
  assert.equal(refs[0]!.width, '420');

  const map = new Map([[refs[0]!.fetchUrl, 'assets/wx.png']]);
  const { updated } = applyImageReplacements(md, map, { useMarkdownLinks: false });
  assert.ok(updated.includes('![[assets/wx.png|A > B|420]]'));
  assert.ok(updated.includes('Also markdown: ![[assets/wx.png]]'));
});

test('escapes wikilink pipe inside Markdown tables and cleans multiline alt', () => {
  const md = [
    '| Col 1 | Col 2 |',
    '| --- | --- |',
    '| text | ![my caption](https://example.com/t.png) |',
    '',
    '![|300](https://example.com/sized.png)',
    '![line1\nline2](https://example.com/multi.png)',
  ].join('\n');

  const map = new Map([
    ['https://example.com/t.png', 'assets/t.png'],
    ['https://example.com/sized.png', 'assets/sized.png'],
    ['https://example.com/multi.png', 'assets/multi.png'],
  ]);

  const { updated } = applyImageReplacements(md, map, { useMarkdownLinks: false });
  assert.ok(updated.includes('| text | ![[assets/t.png\\|my caption]] |'));
  assert.ok(updated.includes('![[assets/sized.png|300]]'));
  assert.ok(updated.includes('![[assets/multi.png|line1 line2]]'));
});

test('supports opt-in frontmatter cover localization (properly YAML-quoted) and Base64 localization', () => {
  const b64 = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const md = [
    '---',
    'source: "https://example.com/article"',
    'cover: https://cdn.example.com/hero.jpg',
    "banner: 'https://cdn.example.com/banner.webp'",
    '---',
    '',
    `Inline b64: ![dot](${b64})`,
  ].join('\n');

  const opts = {
    includeBase64: true,
    includeFrontmatterProps: ['cover', 'banner', 'image'],
  };
  const refs = extractImages(md, opts);
  assert.equal(refs.length, 3);
  assert.equal(refs[0]!.kind, 'frontmatter');
  assert.equal(refs[0]!.frontmatterKey, 'cover');
  assert.equal(refs[1]!.kind, 'frontmatter');
  assert.equal(refs[1]!.frontmatterKey, 'banner');
  assert.equal(refs[2]!.isDataUri, true);

  const map = new Map([
    ['https://cdn.example.com/hero.jpg', 'assets/hero.jpg'],
    ['https://cdn.example.com/banner.webp', 'assets/banner.webp'],
    [b64, 'assets/dot.png'],
  ]);
  const { updated } = applyImageReplacements(md, map, { ...opts, useMarkdownLinks: false });
  assert.ok(updated.includes('source: "https://example.com/article"'));
  assert.ok(updated.includes('cover: "[[assets/hero.jpg]]"'));
  assert.ok(updated.includes("banner: '[[assets/banner.webp]]'"));
  assert.ok(updated.includes('Inline b64: ![[assets/dot.png|dot]]'));
});

test('extractSourceUrlFromFrontmatter supports multiple keys, arrays, markdown links, and raw YAML fallback', () => {
  assert.equal(
    extractSourceUrlFromFrontmatter({ url: ['[Article](https://zhuanlan.zhihu.com/p/123)'] }),
    'https://zhuanlan.zhihu.com/p/123'
  );

  // Direct YAML fallback when metadataCache is null on newly created note
  const rawMd = [
    '---',
    'title: Test',
    'original_url:',
    '  - "https://mp.weixin.qq.com/s/abc123"',
    '---',
    'body',
  ].join('\n');
  assert.equal(
    extractSourceUrlFromFrontmatter(null, rawMd),
    'https://mp.weixin.qq.com/s/abc123'
  );

  // Strips trailing inline YAML comment
  const commentMd = [
    '---',
    'source: https://zh.wikipedia.org/wiki/黑曜石 # trailing comment',
    '---',
    'body',
  ].join('\n');
  assert.equal(
    extractSourceUrlFromFrontmatter(null, commentMd),
    'https://zh.wikipedia.org/wiki/黑曜石'
  );
});

test('regression: malformed HTML img tags, unquoted apostrophes, and self-closing unquoted src never delete paragraphs', () => {
  const brokenTag = '<img src="https://example.com/a.png"\n\nIMPORTANT USER TEXT\n\n> blockquote';
  assert.equal(extractImages(brokenTag).length, 0);

  const apostropheTag = `<img alt=don't src="https://example.com/a.png">\n\nKEEP ME\n\n> quote`;
  const refsA = extractImages(apostropheTag);
  assert.equal(refsA.length, 1);
  assert.equal(refsA[0]!.fetchUrl, 'https://example.com/a.png');
  const { updated: outA } = applyImageReplacements(
    apostropheTag,
    new Map([['https://example.com/a.png', 'assets/a.png']]),
    { useMarkdownLinks: false }
  );
  assert.ok(outA.includes('KEEP ME'));
  assert.ok(outA.includes('> quote'));

  // Self-closing unquoted src=https://example.com/a.png/> must NOT capture trailing '/'
  const selfClose = '<img src=https://example.com/a.png/>';
  const refsSC = extractImages(selfClose);
  assert.equal(refsSC.length, 1);
  assert.equal(refsSC[0]!.fetchUrl, 'https://example.com/a.png');
});

test('regression: backticks inside alt/HTML attributes, escaped parens in URLs, CRLF blank lines, bracketed alt, and spaced outer links', () => {
  // Backticks in alt & HTML attributes should NOT split image tokens
  const backtickMd = '![The `useState` hook](https://example.com/hook.png)\n<img src="https://example.com/b.png" alt="run `git`">';
  assert.equal(extractImages(backtickMd).length, 2);

  // CommonMark escaped parens \( \) in bare URLs
  const escapedParen = '![wiki](https://upload.wikimedia.org/Foo_\\(bar\\).jpg)';
  const refsEP = extractImages(escapedParen);
  assert.equal(refsEP.length, 1);
  assert.equal(refsEP[0]!.fetchUrl, 'https://upload.wikimedia.org/Foo_(bar).jpg');

  // Unclosed alt across CRLF blank line must NOT swallow paragraphs
  const crlfUnclosed = '![unclosed alt\r\n\r\nIMPORTANT PARAGRAPH\r\n\r\n](https://example.com/x.png)';
  assert.equal(extractImages(crlfUnclosed).length, 0);

  // Bracketed alt sanitization in Markdown & Wikilink modes
  const bracketMd = '![fig \\[1\\]](https://example.com/fig.png)\n<img src="https://example.com/arr.png" alt="arr[0]">';
  const bMap = new Map([
    ['https://example.com/fig.png', 'assets/fig.png'],
    ['https://example.com/arr.png', 'assets/arr.png'],
  ]);
  const { updated: mdMode } = applyImageReplacements(bracketMd, bMap, { useMarkdownLinks: true });
  assert.ok(mdMode.includes('![fig \\[1\\]](<assets/fig.png>)'));
  assert.ok(mdMode.includes('![arr\\[0\\]](<assets/arr.png>)'));
  const { updated: wikiMode } = applyImageReplacements(bracketMd, bMap, { useMarkdownLinks: false });
  assert.ok(wikiMode.includes('![[assets/fig.png|fig 1]]'));
  assert.ok(wikiMode.includes('![[assets/arr.png|arr0]]'));

  // Linked image with spaces in angle-bracketed outer link preserves <...>
  const spacedOuter = '[![click](https://example.com/a.png)](<https://example.com/my page>)';
  const { updated: outerOut } = applyImageReplacements(
    spacedOuter,
    new Map([['https://example.com/a.png', 'assets/a.png']]),
    { useMarkdownLinks: true }
  );
  assert.equal(outerOut, '[![click](<assets/a.png>)](<https://example.com/my page>)');
});
