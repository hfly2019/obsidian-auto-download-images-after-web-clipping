import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTemplatePreview,
  formatDateToken,
  formatNameTemplate,
  formatPathTemplate,
  isPathWatched,
  parseFolderLines,
} from '../src/template';

test('formatDateToken supports all tokens including SSS', () => {
  const dt = new Date(2026, 11, 15, 9, 5, 7, 42); // 2026-12-15 09:05:07.042
  assert.equal(formatDateToken('YYYY-MM-DD_HHmmss.SSS', dt), '2026-12-15_090507.042');
  assert.equal(formatDateToken('YY/M/D H:m:s', dt), '26/12/15 9:5:7');
});

test('formatPathTemplate handles root {notepath} and leading/trailing slashes without spurious attachments segments', () => {
  const dt = new Date(2026, 11, 15, 13, 0, 0);
  // Vault root parent path '/' should expand cleanly without inserting 'attachments/attachments'
  assert.equal(
    formatPathTemplate('{notepath}/assets/{{date:YYYYMM}}', {
      noteName: 'My Note',
      notePath: '/',
      date: dt,
    }),
    'assets/202612'
  );
  assert.equal(
    formatPathTemplate('/assets/{{date:YYYYMM}}/{{date:YYYYMMDD}}/', {
      noteName: 'My Note',
      notePath: '',
      date: dt,
    }),
    'assets/202612/20261215'
  );
  // Nested folder + traversal guard
  assert.equal(
    formatPathTemplate('{{notepath}}/../images/{{notename}}', {
      noteName: 'Save $100 & $& Now',
      notePath: 'Clippings/Tech',
      date: dt,
    }),
    'Clippings/Tech/images/Save-$100-&-$&-Now'
  );
});

test('formatNameTemplate supports date, random, index, hash, and dollar signs in noteName', () => {
  const dt = new Date(2026, 11, 15, 13, 5, 9);
  const hash = 'abcdef1234567890';
  assert.equal(
    formatNameTemplate('{notename}-{index:01}-{{hash:8}}', 'Price $100', 0, false, { date: dt, hash }),
    'Price-$100-01-abcdef12'
  );
  assert.equal(
    formatNameTemplate('{{notename}} {{index:001}}', 'My Note: Test', 4, true, { date: dt, hash }),
    'My Note_ Test 005'
  );
  const randName = formatNameTemplate('att_{{date:YYYYMMDDHHmmss}}_{{random:{length:6}}}', 'Note', 0, false, { date: dt });
  assert.match(randName, /^att_20261215130509_[0-9A-Z]{6}$/);
});

test('buildTemplatePreview expands both single and double brace notename/notepath', () => {
  const dt = new Date(2026, 11, 15, 13, 5, 9);
  const pathPreview = buildTemplatePreview('{{notepath}}/{{notename}}/{{date:YYYYMM}}', 'path', {
    noteNamePlaceholder: '笔记名',
    notePathPlaceholder: '笔记文件夹',
    keepSpaces: false,
    date: dt,
  });
  assert.equal(pathPreview, '笔记文件夹/笔记名/202612');

  const namePreview = buildTemplatePreview('{{notename}}_{{hash:6}}', 'filename', {
    noteNamePlaceholder: 'Note name',
    notePathPlaceholder: 'note/folder',
    keepSpaces: false,
    date: dt,
  });
  assert.equal(namePreview, 'Note name_9f86d0.webp');

  // Path template without hash must NOT emit a fake hardcoded hex literal
  assert.equal(
    formatPathTemplate('assets/{{hash:8}}', { noteName: 'Note', notePath: '', date: dt }),
    'assets'
  );
});

test('parseFolderLines & isPathWatched handle normalization, whole-vault wildcard, and excludes', () => {
  const watched = parseFolderLines('/Clippings/\nReadItLater\\Articles\n');
  assert.deepEqual(watched, ['Clippings', 'ReadItLater/Articles']);
  assert.equal(isPathWatched('Clippings/post.md', watched), true);
  assert.equal(isPathWatched('Clippings2/post.md', watched), false);
  assert.equal(isPathWatched('ReadItLater/Articles/a.md', watched), true);

  const allVault = parseFolderLines('/');
  const excludes = parseFolderLines('Templates\n90_Archives/');
  assert.equal(isPathWatched('root.md', allVault, excludes), true);
  assert.equal(isPathWatched('Clippings/x.md', allVault, excludes), true);
  assert.equal(isPathWatched('Templates/daily.md', allVault, excludes), false);
  assert.equal(isPathWatched('90_Archives/2025/old.md', allVault, excludes), false);
});
