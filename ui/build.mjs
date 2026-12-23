import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const srcTs = path.join(__dirname, 'src', 'app.ts');
const srcCss = path.join(__dirname, 'src', 'styles.css');
const outDir = path.join(__dirname, 'dist');
const outHtml = path.join(outDir, 'app.html');

async function build() {
  const jsResult = await esbuild.build({
    entryPoints: [srcTs],
    bundle: true,
    minify: true,
    format: 'iife',
    target: ['es2022'],
    write: false,
  });

  const cssResult = await esbuild.build({
    entryPoints: [srcCss],
    bundle: true,
    minify: true,
    write: false,
  });

  const jsCode = jsResult.outputFiles[0].text;
  const cssCode = cssResult.outputFiles[0].text;

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Design Studio</title>
<style>${cssCode}</style>
</head>
<body>
<div id="app"></div>
<script>${jsCode}</script>
</body>
</html>
`;

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(outHtml, html, 'utf8');
  const bytes = Buffer.byteLength(html, 'utf8');
  console.log(`Built ${outHtml} (${(bytes / 1024).toFixed(1)} KB)`);
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
