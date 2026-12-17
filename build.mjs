// 한 개의 HTML로 묶기: node build.mjs  →  dist/index.html
import * as esbuild from 'esbuild';
import fs from 'node:fs';
const out = await esbuild.build({
  entryPoints: ['src/client/main.js'], bundle: true, minify: true, format: 'iife', target: ['es2020'],
  loader: { '.png': 'dataurl', '.webp': 'dataurl' }, write: false, legalComments: 'none',
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = fs.readFileSync('src/client/index.html', 'utf8').replace('<!--SCRIPT-->', () => `<script>${js}</script>`);
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/index.html', html);
fs.writeFileSync('index.html', html); // 루트에도 복사 (서버와 더블클릭 실행용)
console.log('dist/index.html', (html.length / 1024).toFixed(0) + 'KB');
