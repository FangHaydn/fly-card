import { build, context } from 'esbuild';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(await readFile(resolve(root, 'package.json'), 'utf8'));
const outfile = resolve(root, 'dist/fly-card.user.js');
const watch = process.argv.includes('--watch');

const metadata = [
  '// ==UserScript==',
  '// @name         fly-card',
  '// @namespace    https://github.com/fly-card',
  `// @version      ${pkg.version}`,
  '// @license      MIT',
  '// @description  Render posts from X, Weibo, Xiaohongshu and Instagram as images while preserving their original DOM appearance.',
  '// @match        https://x.com/*',
  '// @match        https://twitter.com/*',
  '// @match        https://mobile.x.com/*',
  '// @match        https://mobile.twitter.com/*',
  '// @match        https://weibo.com/*',
  '// @match        https://www.weibo.com/*',
  '// @match        https://m.weibo.com/*',
  '// @match        https://weibo.cn/*',
  '// @match        https://www.weibo.cn/*',
  '// @match        https://m.weibo.cn/*',
  '// @match        https://xiaohongshu.com/*',
  '// @match        https://www.xiaohongshu.com/*',
  '// @match        https://m.xiaohongshu.com/*',
  '// @match        https://instagram.com/*',
  '// @match        https://www.instagram.com/*',
  '// @match        https://m.instagram.com/*',
  '// @grant        none',
  '// @run-at       document-idle',
  '// ==/UserScript==',
  '',
].join('\n');

const options = {
  entryPoints: [resolve(root, 'src/main.ts')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: ['chrome110', 'edge110'],
  outfile,
  charset: 'utf8',
  legalComments: 'none',
  banner: { js: metadata },
  logLevel: 'info',
};

if (watch) {
  const ctx = await context(options);
  await ctx.watch();
  console.log('Watching for changes...');
} else {
  await build(options);
  const output = await readFile(outfile, 'utf8');
  if (!output.startsWith('// ==UserScript==')) {
    throw new Error('UserScript metadata header missing from build output');
  }
  if (!output.includes('@grant        none')) {
    throw new Error('UserScript @grant none metadata missing');
  }
  if (!output.includes(`// @version      ${pkg.version}`)) {
    throw new Error('UserScript version metadata missing or mismatched');
  }
  if (!output.includes('// @license      MIT')) {
    throw new Error('UserScript MIT license metadata missing');
  }
  console.log(`Built ${outfile}`);
}
