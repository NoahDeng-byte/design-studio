#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..');

function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { stdio: 'inherit', ...opts });
}

function runQuiet(cmd, args, opts = {}) {
  return execFileSync(cmd, args, { encoding: 'utf8', ...opts });
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

export function buildReleaseArtifacts(outDir) {
  const manifest = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'plugin.json'), 'utf8'));
  const relJson = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'releases.json'), 'utf8'));
  const version = String(manifest.version || '1.0.0').replace(/^v/i, '');
  const assetName = `design-studio-v${version}.zip`;

  fs.mkdirSync(outDir, { recursive: true });
  const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-release-'));
  const targetDir = path.join(stage, 'design-studio');

  try {
    fs.mkdirSync(path.join(targetDir, 'ui', 'dist'), { recursive: true });
    fs.mkdirSync(path.join(targetDir, 'server'), { recursive: true });
    fs.mkdirSync(path.join(targetDir, 'scripts'), { recursive: true });

    for (const f of ['plugin.json', 'package.json', 'mcp_config.json', '.mcp.json', 'releases.json', 'README.md', 'CHANGELOG.md', 'INSTALL_AGENT.md', 'LICENSE']) {
      const src = path.join(PLUGIN_ROOT, f);
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(targetDir, f));
    }
    for (const d of ['.codex-plugin', 'assets', 'rules', 'skills']) {
      const src = path.join(PLUGIN_ROOT, d);
      if (fs.existsSync(src)) fs.cpSync(src, path.join(targetDir, d), { recursive: true });
    }
    const codexInstaller = path.join(PLUGIN_ROOT, 'scripts', 'install-codex.mjs');
    if (fs.existsSync(codexInstaller)) {
      fs.copyFileSync(codexInstaller, path.join(targetDir, 'scripts', 'install-codex.mjs'));
    }
    for (const entry of fs.readdirSync(path.join(PLUGIN_ROOT, 'server'))) {
      if (!entry.endsWith('.mjs') || entry === 'selftest.mjs') continue;
      fs.copyFileSync(path.join(PLUGIN_ROOT, 'server', entry), path.join(targetDir, 'server', entry));
    }
    fs.copyFileSync(path.join(PLUGIN_ROOT, 'ui', 'dist', 'app.html'), path.join(targetDir, 'ui', 'dist', 'app.html'));
    fs.cpSync(path.join(PLUGIN_ROOT, 'node_modules'), path.join(targetDir, 'node_modules'), { recursive: true });

    // Remove platform-specific dev-only esbuild binaries so the bundle is pure-JS & cross-platform
    for (const devPath of [
      path.join(targetDir, 'node_modules', 'esbuild'),
      path.join(targetDir, 'node_modules', '@esbuild'),
      path.join(targetDir, 'node_modules', '.bin', 'esbuild'),
    ]) {
      fs.rmSync(devPath, { recursive: true, force: true });
    }

    // Strip macOS metadata files
    const stripDsStore = (dir) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, e.name);
        if (e.name === '.DS_Store') fs.rmSync(full, { force: true });
        else if (e.isDirectory()) stripDsStore(full);
      }
    };
    stripDsStore(stage);

    const zipPath = path.join(outDir, assetName);
    fs.rmSync(zipPath, { force: true });
    run('zip', ['-rq', zipPath, 'design-studio'], { cwd: stage });

    const sha256 = sha256File(zipPath);
    const size = fs.statSync(zipPath).size;
    const checksums = {
      version,
      releaseDate: relJson.releaseDate || new Date().toISOString().slice(0, 10),
      assetName,
      sha256,
      size,
    };
    const checksumsPath = path.join(outDir, 'checksums.json');
    fs.writeFileSync(checksumsPath, JSON.stringify(checksums, null, 2) + '\n', 'utf8');

    const latestEntry = Array.isArray(relJson.releases) ? relJson.releases[0] : null;
    const notesLines = [`## Design Studio v${version}${latestEntry?.title ? ` — ${latestEntry.title}` : ''}`, ''];
    if (latestEntry?.highlights?.length) {
      for (const h of latestEntry.highlights) {
        notesLines.push(`- **${h.category}**：${h.text}`);
      }
    }
    notesLines.push('', '---', `> 本发行包为纯 JS 跨平台包（macOS / Windows 通用，无需 \`npm install\`）。已安装旧版的用户打开 Design Studio 将自动静默更新。`);

    return {
      version,
      tag: `v${version}`,
      assetName,
      zipPath,
      checksumsPath,
      sha256,
      size,
      notes: notesLines.join('\n'),
    };
  } finally {
    fs.rmSync(stage, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const outIdx = args.indexOf('--out-dir');
  const outDir = outIdx >= 0 && args[outIdx + 1]
    ? path.resolve(args[outIdx + 1])
    : path.join(os.tmpdir(), 'design-studio-release-out');
  const publish = args.includes('--publish');
  const repoIdx = args.indexOf('--repo');
  const repo = repoIdx >= 0 && args[repoIdx + 1] ? args[repoIdx + 1] : 'NoahDeng-byte/design-studio';

  run('npm', ['run', 'build:ui'], { cwd: PLUGIN_ROOT });
  run('npm', ['test'], { cwd: PLUGIN_ROOT });

  const info = buildReleaseArtifacts(outDir);
  console.log(`Built release ${info.tag}: ${info.zipPath} (${(info.size / 1048576).toFixed(2)} MB, sha256=${info.sha256.slice(0, 12)}...)`);

  if (publish) {
    const notesFile = path.join(outDir, 'release-notes.md');
    fs.writeFileSync(notesFile, info.notes, 'utf8');
    let exists = false;
    try {
      runQuiet('gh', ['release', 'view', info.tag, '--repo', repo]);
      exists = true;
    } catch {}
    if (exists) {
      run('gh', ['release', 'upload', info.tag, info.zipPath, info.checksumsPath, '--clobber', '--repo', repo]);
      run('gh', ['release', 'edit', info.tag, '--notes-file', notesFile, '--repo', repo]);
    } else {
      run('gh', [
        'release', 'create', info.tag,
        info.zipPath, info.checksumsPath,
        '--title', `Design Studio ${info.tag}`,
        '--notes-file', notesFile,
        '--repo', repo,
      ]);
    }
    console.log(`Published GitHub Release ${info.tag} to ${repo}`);
  }
}
