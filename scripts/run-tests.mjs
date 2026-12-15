import esbuild from 'esbuild';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const testsDir = path.join(root, 'tests');
const outDir = path.join(root, '.test-dist');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const testFiles = fs
  .readdirSync(testsDir)
  .filter(f => f.endsWith('.test.ts'))
  .sort()
  .map(f => path.join(testsDir, f));

if (testFiles.length === 0) {
  console.error('No test files found in tests/');
  process.exit(1);
}

await esbuild.build({
  entryPoints: testFiles,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'es2020',
  outdir: outDir,
  outExtension: { '.js': '.mjs' },
  sourcemap: 'inline',
  external: ['obsidian', 'node:*'],
});

const builtTests = fs
  .readdirSync(outDir)
  .filter(f => f.endsWith('.mjs'))
  .sort()
  .map(f => path.join(outDir, f));

try {
  execFileSync(process.execPath, ['--test', ...builtTests], { stdio: 'inherit' });
} finally {
  fs.rmSync(outDir, { recursive: true, force: true });
}
