import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

export const DEFAULT_UPDATE_REPO = 'NoahDeng-byte/design-studio';

let updateInFlight = null;
let cachedProxyEnv = { env: null, checkedAt: 0 };

function execFileAsync(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { maxBuffer: 16 * 1024 * 1024, timeout: 60000, ...opts }, (err, stdout = '', stderr = '') => {
      if (err) {
        err.stdout = stdout;
        err.stderr = stderr;
        reject(err);
      } else {
        resolve({ stdout, stderr });
      }
    });
  });
}

async function getNetworkEnv() {
  if (process.env.HTTPS_PROXY || process.env.https_proxy || process.env.ALL_PROXY || process.env.all_proxy) {
    return process.env;
  }
  if (process.platform !== 'darwin') {
    return process.env;
  }
  const now = Date.now();
  if (cachedProxyEnv.env && now - cachedProxyEnv.checkedAt < 60000) {
    return cachedProxyEnv.env;
  }
  let extra = {};
  try {
    const { stdout } = await execFileAsync('scutil', ['--proxy'], { timeout: 3000 });
    const httpsOn = /HTTPSEnable\s*:\s*1\b/.test(stdout);
    const httpsHost = stdout.match(/HTTPSProxy\s*:\s*(\S+)/)?.[1];
    const httpsPort = stdout.match(/HTTPSPort\s*:\s*(\d+)/)?.[1];
    const socksOn = /SOCKSEnable\s*:\s*1\b/.test(stdout);
    const socksHost = stdout.match(/SOCKSProxy\s*:\s*(\S+)/)?.[1];
    const socksPort = stdout.match(/SOCKSPort\s*:\s*(\d+)/)?.[1];
    if (httpsOn && httpsHost && httpsPort) {
      const p = `http://${httpsHost}:${httpsPort}`;
      extra = { HTTPS_PROXY: p, HTTP_PROXY: p, https_proxy: p, http_proxy: p };
    } else if (socksOn && socksHost && socksPort) {
      const p = `socks5h://${socksHost}:${socksPort}`;
      extra = { HTTPS_PROXY: p, ALL_PROXY: p, https_proxy: p, all_proxy: p };
    }
  } catch {}
  const merged = { ...process.env, ...extra };
  cachedProxyEnv = { env: merged, checkedAt: now };
  return merged;
}

export function normalizeVersion(v) {
  return String(v || '').trim().replace(/^v/i, '');
}

/**
 * Compare two semver strings (e.g. "1.4.1" vs "1.4.0").
 * Returns > 0 if a > b, < 0 if a < b, 0 if equal.
 */
export function compareSemver(a, b) {
  const parse = (raw) => {
    const clean = normalizeVersion(raw).split('-')[0];
    const parts = clean.split('.').map((n) => parseInt(n, 10) || 0);
    return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
  };
  const [a1, a2, a3] = parse(a);
  const [b1, b2, b3] = parse(b);
  if (a1 !== b1) return a1 - b1;
  if (a2 !== b2) return a2 - b2;
  return a3 - b3;
}

export function resolveUpdateRepo(pluginRoot) {
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'plugin.json'), 'utf8'));
    const repoUrl = typeof manifest.repository === 'string'
      ? manifest.repository
      : manifest.repository?.url;
    if (repoUrl) {
      const m = String(repoUrl).match(/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)/i);
      if (m) return m[1].replace(/\.git$/i, '');
    }
  } catch {}
  return DEFAULT_UPDATE_REPO;
}

async function curlGetText(url, extraHeaders = []) {
  const env = await getNetworkEnv();
  const args = [
    '-sSL',
    '-w',
    '\n__DS_HTTP_STATUS__:%{http_code}',
    '-H',
    'User-Agent: Design-Studio-Updater/1.4',
    ...extraHeaders.flatMap((h) => ['-H', h]),
    url,
  ];
  const { stdout } = await execFileAsync('curl', args, { env, timeout: 20000 });
  const marker = '\n__DS_HTTP_STATUS__:';
  const idx = stdout.lastIndexOf(marker);
  const body = idx >= 0 ? stdout.slice(0, idx) : stdout;
  const status = idx >= 0 ? Number(stdout.slice(idx + marker.length).trim()) : 0;
  return { status, body };
}

async function downloadFile(url, destPath) {
  if (url.startsWith('file://')) {
    const localSrc = decodeURIComponent(url.replace(/^file:\/\//, ''));
    fs.copyFileSync(localSrc, destPath);
    return;
  }
  const env = await getNetworkEnv();
  await execFileAsync(
    'curl',
    ['-fsSL', '-H', 'User-Agent: Design-Studio-Updater/1.4', '-o', destPath, url],
    { env, timeout: 90000 },
  );
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function summarizeReleaseBody(rawBody) {
  if (!rawBody) return '';
  const lines = String(rawBody)
    .split(/\r?\n/)
    .map((l) => l.replace(/^[\s#*\-•]+/, '').replace(/\*\*/g, '').trim())
    .filter((l) => l && !/^sha256|checksum/i.test(l));
  return lines.slice(0, 3).join('；').slice(0, 180);
}

/**
 * Check latest published release from GitHub Releases (with Atom feed fallback on rate limits).
 * Also supports `releaseFeedUrl` (file:// or http://) for offline selftesting.
 */
export async function checkPluginUpdate({
  pluginRoot,
  currentVersion,
  releaseRepo,
  releaseFeedUrl,
}) {
  const checkedAt = Date.now();
  const curVer = normalizeVersion(currentVersion);
  const repo = releaseRepo || resolveUpdateRepo(pluginRoot);

  // Local/custom release manifest feed (used for offline testing or intranet mirror)
  if (releaseFeedUrl) {
    let raw = '';
    if (releaseFeedUrl.startsWith('file://')) {
      raw = fs.readFileSync(decodeURIComponent(releaseFeedUrl.replace(/^file:\/\//, '')), 'utf8');
    } else {
      const res = await curlGetText(releaseFeedUrl, ['Accept: application/json']);
      if (res.status !== 200) {
        return { ok: false, checkedAt, currentVersion: curVer, hasUpdate: false, error: `检查更新失败（${res.status}）` };
      }
      raw = res.body;
    }
    const parsed = JSON.parse(raw);
    const latestVersion = normalizeVersion(parsed.version || parsed.tag_name || '');
    const hasUpdate = Boolean(latestVersion && compareSemver(latestVersion, curVer) > 0);
    return {
      ok: true,
      checkedAt,
      currentVersion: curVer,
      latestVersion: latestVersion || curVer,
      hasUpdate,
      releaseDate: parsed.releaseDate || parsed.published_at?.slice(0, 10) || '',
      releaseTitle: parsed.title || parsed.name || `v${latestVersion}`,
      releaseNotes: parsed.notes || summarizeReleaseBody(parsed.body || ''),
      releaseUrl: parsed.releaseUrl || parsed.html_url || `https://github.com/${repo}/releases`,
      downloadUrl: parsed.downloadUrl || null,
      checksumUrl: parsed.checksumUrl || null,
      expectedSha256: parsed.sha256 || null,
      error: null,
    };
  }

  // Primary: GitHub Releases Latest API (public repo, zero auth needed)
  try {
    const apiUrl = `https://api.github.com/repos/${repo}/releases/latest`;
    const res = await curlGetText(apiUrl, [
      'Accept: application/vnd.github+json',
      'X-GitHub-Api-Version: 2022-11-28',
    ]);

    if (res.status === 200) {
      const data = JSON.parse(res.body);
      const latestVersion = normalizeVersion(data.tag_name || data.name || '');
      const assets = Array.isArray(data.assets) ? data.assets : [];
      const zipAsset = assets.find((a) => /^design-studio-.*\.zip$/i.test(a.name))
        || assets.find((a) => /\.zip$/i.test(a.name));
      const checksumAsset = assets.find((a) => /^checksums\.json$/i.test(a.name));
      const hasUpdate = Boolean(latestVersion && zipAsset?.browser_download_url && compareSemver(latestVersion, curVer) > 0);
      return {
        ok: true,
        checkedAt,
        currentVersion: curVer,
        latestVersion: latestVersion || curVer,
        hasUpdate,
        releaseDate: (data.published_at || '').slice(0, 10),
        releaseTitle: data.name || `v${latestVersion}`,
        releaseNotes: summarizeReleaseBody(data.body || ''),
        releaseUrl: data.html_url || `https://github.com/${repo}/releases`,
        downloadUrl: zipAsset?.browser_download_url || null,
        checksumUrl: checksumAsset?.browser_download_url || null,
        expectedSha256: null,
        error: null,
      };
    }

    if (res.status === 404) {
      return {
        ok: true,
        checkedAt,
        currentVersion: curVer,
        latestVersion: curVer,
        hasUpdate: false,
        releaseUrl: `https://github.com/${repo}/releases`,
        error: null,
      };
    }

    // Rate-limit fallback (403 / 429): read public releases.atom (no API rate limit!)
    if (res.status === 403 || res.status === 429) {
      const atom = await curlGetText(`https://github.com/${repo}/releases.atom`);
      if (atom.status === 200 && atom.body) {
        const tagMatch = atom.body.match(/\/releases\/tag\/(v?\d+\.\d+\.\d+[^"<\s]*)/i);
        if (tagMatch) {
          const tag = tagMatch[1];
          const latestVersion = normalizeVersion(tag);
          const hasUpdate = Boolean(latestVersion && compareSemver(latestVersion, curVer) > 0);
          return {
            ok: true,
            checkedAt,
            currentVersion: curVer,
            latestVersion,
            hasUpdate,
            releaseDate: '',
            releaseTitle: `v${latestVersion}`,
            releaseNotes: '',
            releaseUrl: `https://github.com/${repo}/releases/tag/${tag}`,
            downloadUrl: `https://github.com/${repo}/releases/download/${tag}/design-studio-v${latestVersion}.zip`,
            checksumUrl: `https://github.com/${repo}/releases/download/${tag}/checksums.json`,
            expectedSha256: null,
            error: null,
          };
        }
      }
    }

    return {
      ok: false,
      checkedAt,
      currentVersion: curVer,
      hasUpdate: false,
      error: `暂时无法连接更新服务（状态码 ${res.status || '网络异常'}）`,
    };
  } catch (err) {
    return {
      ok: false,
      checkedAt,
      currentVersion: curVer,
      hasUpdate: false,
      error: err.message || '检查更新失败，请检查网络连接',
    };
  }
}

async function extractZip(zipPath, outDir) {
  fs.mkdirSync(outDir, { recursive: true });
  if (process.platform === 'win32') {
    await execFileAsync(
      'powershell',
      ['-NoProfile', '-Command', `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${outDir.replace(/'/g, "''")}' -Force`],
      { timeout: 60000 },
    );
  } else {
    await execFileAsync('unzip', ['-qo', zipPath, '-d', outDir], { timeout: 60000 });
  }
}

function findExtractedPluginRoot(extractDir) {
  const direct = path.join(extractDir, 'design-studio');
  if (fs.existsSync(path.join(direct, 'plugin.json'))) return direct;
  if (fs.existsSync(path.join(extractDir, 'plugin.json'))) return extractDir;
  for (const entry of fs.readdirSync(extractDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const cand = path.join(extractDir, entry.name);
    if (fs.existsSync(path.join(cand, 'plugin.json'))) return cand;
  }
  return null;
}

function moveDirSafe(src, dest) {
  try {
    fs.renameSync(src, dest);
  } catch (err) {
    if (err.code !== 'EXDEV') throw err;
    fs.cpSync(src, dest, { recursive: true });
    fs.rmSync(src, { recursive: true, force: true });
  }
}

/**
 * Safely download, SHA-256 verify, validate, atomically swap, and rollback-protect a plugin update.
 * Never touches user personal dataDir (~/.gemini/config/plugin-data/design-studio).
 */
export async function installPluginUpdate({
  pluginRoot,
  updatesWorkDir,
  checkResult,
}) {
  if (updateInFlight) {
    return updateInFlight;
  }

  const run = async () => {
    if (!checkResult?.hasUpdate || !checkResult.downloadUrl || !checkResult.latestVersion) {
      return { ok: false, error: '当前已是最新版本，无需更新' };
    }

    const targetVersion = normalizeVersion(checkResult.latestVersion);
    const resolvedPluginRoot = path.resolve(pluginRoot);
    const pluginParent = path.dirname(resolvedPluginRoot);
    const workRoot = path.resolve(updatesWorkDir);
    fs.mkdirSync(workRoot, { recursive: true });

    const stageSession = path.join(workRoot, `.upd-${targetVersion}-${process.pid}-${Date.now()}`);
    const zipFile = path.join(stageSession, `design-studio-v${targetVersion}.zip`);
    const extractDir = path.join(stageSession, 'extracted');
    const backupDir = path.join(pluginParent, `.design-studio.bak-${process.pid}-${Date.now()}`);

    fs.mkdirSync(stageSession, { recursive: true });

    try {
      // 1. Download release zip
      await downloadFile(checkResult.downloadUrl, zipFile);
      if (!fs.existsSync(zipFile) || fs.statSync(zipFile).size < 1024) {
        throw new Error('下载的安装包不完整，已取消更新');
      }

      // 2. Verify SHA-256 checksum (if checksumUrl or expectedSha256 is provided)
      let expectedSha = checkResult.expectedSha256 || null;
      if (!expectedSha && checkResult.checksumUrl) {
        try {
          const csPath = path.join(stageSession, 'checksums.json');
          await downloadFile(checkResult.checksumUrl, csPath);
          const csJson = JSON.parse(fs.readFileSync(csPath, 'utf8'));
          if (typeof csJson?.sha256 === 'string' && csJson.sha256.length === 64) {
            expectedSha = csJson.sha256.toLowerCase();
          }
        } catch {}
      }
      if (expectedSha) {
        const actualSha = sha256File(zipFile).toLowerCase();
        if (actualSha !== expectedSha.toLowerCase()) {
          throw new Error('安装包完整性校验未通过，已自动取消更新以保护当前版本');
        }
      }

      // 3. Extract & pre-flight validate before touching live plugin
      await extractZip(zipFile, extractDir);
      const extractedRoot = findExtractedPluginRoot(extractDir);
      if (!extractedRoot) {
        throw new Error('安装包结构异常（缺少 plugin.json），已取消更新');
      }

      const requiredRelPaths = [
        'plugin.json',
        'mcp_config.json',
        path.join('server', 'index.mjs'),
        path.join('ui', 'dist', 'app.html'),
      ];
      for (const rel of requiredRelPaths) {
        if (!fs.existsSync(path.join(extractedRoot, rel))) {
          throw new Error(`安装包缺少关键文件（${rel}），已取消更新`);
        }
      }

      const newManifest = JSON.parse(fs.readFileSync(path.join(extractedRoot, 'plugin.json'), 'utf8'));
      const bundledVersion = normalizeVersion(newManifest.version || '');
      if (bundledVersion && bundledVersion !== targetVersion) {
        throw new Error(`安装包版本不匹配（期望 v${targetVersion}，实际 v${bundledVersion}），已取消更新`);
      }

      // Syntax check server entrypoint with current Node runtime before swapping
      await execFileAsync(process.execPath, ['--check', path.join(extractedRoot, 'server', 'index.mjs')], { timeout: 10000 });

      // 4. Atomic swap with guaranteed rollback on error
      // Stage into same parent directory first if possible so rename is atomic
      const stagedSibling = path.join(pluginParent, `.design-studio.new-${process.pid}-${Date.now()}`);
      moveDirSafe(extractedRoot, stagedSibling);

      let movedOldToBackup = false;
      try {
        if (fs.existsSync(resolvedPluginRoot)) {
          fs.renameSync(resolvedPluginRoot, backupDir);
          movedOldToBackup = true;
        }
        fs.renameSync(stagedSibling, resolvedPluginRoot);
      } catch (swapErr) {
        // Automatic rollback!
        if (movedOldToBackup && fs.existsSync(backupDir) && !fs.existsSync(resolvedPluginRoot)) {
          try { fs.renameSync(backupDir, resolvedPluginRoot); } catch {}
        }
        try { fs.rmSync(stagedSibling, { recursive: true, force: true }); } catch {}
        throw new Error(`替换插件文件失败，已自动回滚到旧版本：${swapErr.message}`);
      }

      // Cleanup backup & staging
      try { fs.rmSync(backupDir, { recursive: true, force: true }); } catch {}

      // Best-effort sync of copied Codex skill if installed as a regular file (symlinks auto-sync)
      try {
        const srcSkill = path.join(resolvedPluginRoot, 'skills', 'design-studio', 'SKILL.md');
        const codexSkill = path.join(os.homedir(), '.codex', 'skills', 'design-studio', 'SKILL.md');
        if (fs.existsSync(srcSkill) && fs.existsSync(codexSkill)) {
          const st = fs.lstatSync(codexSkill);
          if (!st.isSymbolicLink() && st.isFile()) {
            fs.copyFileSync(srcSkill, codexSkill);
          }
        }
      } catch {}

      return {
        ok: true,
        previousVersion: normalizeVersion(checkResult.currentVersion),
        appliedVersion: targetVersion,
        appliedAt: Date.now(),
        releaseNotes: checkResult.releaseNotes || '',
        releaseTitle: checkResult.releaseTitle || `v${targetVersion}`,
      };
    } catch (err) {
      return {
        ok: false,
        error: err.message || '自动更新失败，当前版本未受影响',
      };
    } finally {
      try { fs.rmSync(stageSession, { recursive: true, force: true }); } catch {}
    }
  };

  updateInFlight = run().finally(() => {
    updateInFlight = null;
  });
  return updateInFlight;
}

/**
 * Best-effort delayed MCP server refresh so the newly installed server code takes over cleanly.
 */
export function scheduleSelfRefresh(hostMode = 'antigravity') {
  if (hostMode !== 'antigravity') return false;
  const csrf = process.env.ANTIGRAVITY_CSRF_TOKEN;
  if (!csrf) return false;
  const addr = process.env.ANTIGRAVITY_LS_ADDRESS || 'localhost:5387';
  setTimeout(() => {
    execFile(
      'curl',
      [
        '-sf',
        '-H', 'Content-Type: application/json',
        '-H', `x-codeium-csrf-token: ${csrf}`,
        '-d', '{"serverName":"design-studio_canvas"}',
        `http://${addr}/exa.language_server_pb.LanguageServerService/RefreshMcpServers`,
      ],
      { timeout: 8000 },
      () => {},
    );
  }, 600);
  return true;
}
