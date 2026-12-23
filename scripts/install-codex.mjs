#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SOURCE_ROOT = path.resolve(__dirname, '..');

function parseArg(argv, prefix) {
  for (const arg of argv) {
    if (arg.startsWith(prefix)) return arg.slice(prefix.length);
  }
  return null;
}

/**
 * Surgically remove [mcp_servers.<name>] and [mcp_servers.<name>.*] tables from a TOML string
 * without touching any other user settings or sections.
 */
export function removeTomlMcpSection(tomlText, serverName) {
  const lines = String(tomlText || '').split(/\r?\n/);
  const escaped = serverName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const targetHeaderRe = new RegExp(`^\\s*\\[mcp_servers\\.(?:"${escaped}"|${escaped})(?:\\.[^\\]]+)?\\]\\s*(?:#.*)?$`);
  const anyHeaderRe = /^\s*\[[^\]]+\]\s*(?:#.*)?$/;

  const out = [];
  let skipping = false;
  for (const line of lines) {
    if (targetHeaderRe.test(line)) {
      skipping = true;
      continue;
    }
    if (skipping && anyHeaderRe.test(line)) {
      skipping = false;
    }
    if (!skipping) {
      out.push(line);
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

export function buildTomlMcpBlock({ serverName = 'design_studio', nodePath, serverScriptPath }) {
  const tomlStr = (v) => JSON.stringify(String(v));
  const args = ['--no-warnings', serverScriptPath, '--host=codex'];
  return [
    `[mcp_servers.${serverName}]`,
    `command = ${tomlStr(nodePath)}`,
    `args = [${args.map(tomlStr).join(', ')}]`,
    'startup_timeout_sec = 30',
    '',
    `[mcp_servers.${serverName}.env]`,
    'NODE_USE_ENV_PROXY = "0"',
    '',
  ].join('\n');
}

export function upsertCodexConfigToml(tomlText, block, serverName = 'design_studio') {
  const cleaned = removeTomlMcpSection(tomlText, serverName).trimEnd();
  if (!cleaned) return block;
  return `${cleaned}\n\n${block}`;
}

function copyRuntimeFiles(srcRoot, destRoot) {
  fs.mkdirSync(destRoot, { recursive: true });
  const stageDir = path.join(path.dirname(destRoot), `.design-studio-codex-stage-${process.pid}-${Date.now()}`);
  const backupDir = path.join(path.dirname(destRoot), `.design-studio-codex-bak-${process.pid}-${Date.now()}`);
  try {
    fs.mkdirSync(path.join(stageDir, 'server'), { recursive: true });
    fs.mkdirSync(path.join(stageDir, 'ui', 'dist'), { recursive: true });
    fs.mkdirSync(path.join(stageDir, 'scripts'), { recursive: true });

    for (const f of ['plugin.json', 'package.json', 'mcp_config.json', '.mcp.json', 'releases.json', 'README.md', 'CHANGELOG.md', 'INSTALL_AGENT.md', 'LICENSE']) {
      const src = path.join(srcRoot, f);
      if (fs.existsSync(src)) fs.copyFileSync(src, path.join(stageDir, f));
    }
    for (const d of ['.codex-plugin', 'assets', 'rules', 'skills']) {
      const src = path.join(srcRoot, d);
      if (fs.existsSync(src)) fs.cpSync(src, path.join(stageDir, d), { recursive: true });
    }
    for (const entry of fs.readdirSync(path.join(srcRoot, 'server'))) {
      if (!entry.endsWith('.mjs')) continue;
      fs.copyFileSync(path.join(srcRoot, 'server', entry), path.join(stageDir, 'server', entry));
    }
    const installScript = path.join(srcRoot, 'scripts', 'install-codex.mjs');
    if (fs.existsSync(installScript)) {
      fs.copyFileSync(installScript, path.join(stageDir, 'scripts', 'install-codex.mjs'));
    }
    const uiHtml = path.join(srcRoot, 'ui', 'dist', 'app.html');
    if (!fs.existsSync(uiHtml)) {
      throw new Error('缺少已构建的界面文件 ui/dist/app.html，请先执行 npm run build:ui');
    }
    fs.copyFileSync(uiHtml, path.join(stageDir, 'ui', 'dist', 'app.html'));

    const nodeMods = path.join(srcRoot, 'node_modules');
    if (!fs.existsSync(nodeMods)) {
      throw new Error('缺少运行依赖 node_modules，请先下载正式版压缩包或运行 npm ci --omit=dev');
    }
    fs.cpSync(nodeMods, path.join(stageDir, 'node_modules'), { recursive: true });

    let movedOld = false;
    try {
      if (fs.existsSync(destRoot)) {
        fs.renameSync(destRoot, backupDir);
        movedOld = true;
      }
      fs.renameSync(stageDir, destRoot);
    } catch (err) {
      if (movedOld && fs.existsSync(backupDir) && !fs.existsSync(destRoot)) {
        try { fs.renameSync(backupDir, destRoot); } catch {}
      }
      throw err;
    }
    try { fs.rmSync(backupDir, { recursive: true, force: true }); } catch {}
  } finally {
    try { fs.rmSync(stageDir, { recursive: true, force: true }); } catch {}
  }
}

export function installForCodex({
  sourceRoot = SOURCE_ROOT,
  codexHome = path.join(os.homedir(), '.codex'),
  targetDir = null,
  nodePath = process.execPath,
  uninstall = false,
  dryRun = false,
} = {}) {
  const resolvedCodexHome = path.resolve(codexHome);
  const configTomlPath = path.join(resolvedCodexHome, 'config.toml');
  const skillDir = path.join(resolvedCodexHome, 'skills', 'design-studio');
  const skillLinkPath = path.join(skillDir, 'SKILL.md');
  const serverName = 'design_studio';

  if (uninstall) {
    if (!dryRun) {
      if (fs.existsSync(configTomlPath)) {
        const cur = fs.readFileSync(configTomlPath, 'utf8');
        fs.writeFileSync(`${configTomlPath}.bak-design-studio`, cur, 'utf8');
        fs.writeFileSync(configTomlPath, removeTomlMcpSection(cur, serverName), 'utf8');
      }
      fs.rmSync(skillDir, { recursive: true, force: true });
    }
    return { ok: true, action: 'uninstall', configTomlPath, skillDir };
  }

  const resolvedSource = path.resolve(sourceRoot);
  const agyPluginDir = path.resolve(path.join(os.homedir(), '.gemini', 'config', 'plugins', 'design-studio'));
  const defaultCodexPluginDir = path.resolve(path.join(resolvedCodexHome, 'design-studio'));

  // If already running from an installed permanent location (AGY plugin dir or ~/.codex/design-studio),
  // reuse it directly so Antigravity & Codex share ONE single auto-updating runtime!
  const isPermanentSource = !targetDir && (
    resolvedSource === agyPluginDir || resolvedSource === defaultCodexPluginDir
  );
  const installDir = targetDir
    ? path.resolve(targetDir)
    : (isPermanentSource ? resolvedSource : defaultCodexPluginDir);

  const serverScriptPath = path.join(installDir, 'server', 'index.mjs');
  const sourceSkillPath = path.join(installDir, 'skills', 'design-studio', 'SKILL.md');

  if (!fs.existsSync(path.join(resolvedSource, 'server', 'index.mjs'))) {
    throw new Error(`源目录缺少 server/index.mjs：${resolvedSource}`);
  }

  const existingToml = fs.existsSync(configTomlPath) ? fs.readFileSync(configTomlPath, 'utf8') : '';
  const block = buildTomlMcpBlock({ serverName, nodePath, serverScriptPath });
  const nextToml = upsertCodexConfigToml(existingToml, block, serverName);

  if (!dryRun) {
    if (installDir !== resolvedSource) {
      copyRuntimeFiles(resolvedSource, installDir);
    }

    fs.mkdirSync(resolvedCodexHome, { recursive: true });
    if (fs.existsSync(configTomlPath)) {
      fs.copyFileSync(configTomlPath, `${configTomlPath}.bak-design-studio`);
    }
    const tmpToml = path.join(resolvedCodexHome, `.config.toml.ds-${process.pid}-${Date.now()}.tmp`);
    fs.writeFileSync(tmpToml, nextToml, 'utf8');
    fs.renameSync(tmpToml, configTomlPath);

    // Install Design Studio skill into Codex skills directory (prefer symlink on POSIX for automatic sync)
    fs.mkdirSync(skillDir, { recursive: true });
    if (fs.existsSync(skillLinkPath) || (() => { try { fs.lstatSync(skillLinkPath); return true; } catch { return false; } })()) {
      fs.rmSync(skillLinkPath, { force: true });
    }
    if (process.platform !== 'win32') {
      try {
        fs.symlinkSync(sourceSkillPath, skillLinkPath);
      } catch {
        fs.copyFileSync(sourceSkillPath, skillLinkPath);
      }
    } else {
      fs.copyFileSync(sourceSkillPath, skillLinkPath);
    }
  }

  let version = '1.5.0';
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(resolvedSource, 'plugin.json'), 'utf8'));
    if (manifest.version) version = String(manifest.version);
  } catch {}

  return {
    ok: true,
    action: 'install',
    version,
    installDir,
    reusedExistingDir: installDir === resolvedSource,
    configTomlPath,
    skillPath: skillLinkPath,
    nodePath,
    serverScriptPath,
  };
}

function findCodexBinary() {
  const candidates = [
    '/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex',
    '/usr/local/bin/codex',
    '/opt/homebrew/bin/codex',
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) return c;
  }
  return null;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const argv = process.argv.slice(2);
  const uninstall = argv.includes('--uninstall');
  const dryRun = argv.includes('--dry-run');
  const codexHome = parseArg(argv, '--codex-home=') || path.join(os.homedir(), '.codex');
  const targetDir = parseArg(argv, '--target-dir=');

  const res = installForCodex({ codexHome, targetDir, uninstall, dryRun });
  if (uninstall) {
    console.log(`[design-studio] Removed Codex MCP config & skill from ${codexHome}`);
    process.exit(0);
  }

  console.log(`[design-studio] Codex 适配安装完成（v${res.version}）`);
  console.log(`  - 插件目录：${res.installDir}${res.reusedExistingDir ? '（与现有安装共享，自动更新同步生效）' : ''}`);
  console.log(`  - MCP 配置：${res.configTomlPath} -> [mcp_servers.design_studio]`);
  console.log(`  - 工作流 Skill：${res.skillPath}`);

  if (!dryRun && codexHome === path.join(os.homedir(), '.codex')) {
    const codexBin = findCodexBinary();
    if (codexBin) {
      try {
        const out = execFileSync(codexBin, ['mcp', 'get', 'design_studio'], { encoding: 'utf8', timeout: 8000 });
        console.log('[design-studio] Codex CLI 验证通过：\n' + out.trim());
      } catch (err) {
        console.warn('[design-studio] Codex CLI 校验提示：', err.message);
      }
    }
  }
}
