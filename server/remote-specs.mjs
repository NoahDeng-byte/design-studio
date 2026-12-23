import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';

const COMMON_SPEC_SUBPATHS = ['规范', '设计规范', 'specs', 'design-specs', 'docs/specs'];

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

function normalizeSubpath(raw) {
  if (!raw) return '';
  return String(raw)
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '');
}

/**
 * Parse flexible GitHub URL or owner/repo shorthand into normalized source descriptor.
 * Supports:
 * - https://github.com/owner/repo
 * - https://github.com/owner/repo/tree/main
 * - https://github.com/owner/repo/tree/main/规范
 * - owner/repo
 * - Local file:// or absolute git repo path (for local testing/intranet mirrors)
 */
export function parseGithubRepoInput(rawInput, opts = {}) {
  const input = String(rawInput || '').trim();
  if (!input) {
    throw new Error('请输入设计规范仓库链接（例如 https://github.com/owner/repo）');
  }

  // Local git repo path (for offline testing or LAN/shared-drive git mirrors)
  if (input.startsWith('file://') || input.startsWith('/')) {
    const localPath = input.startsWith('file://') ? decodeURIComponent(input.replace(/^file:\/\//, '')) : input;
    const resolved = path.resolve(localPath);
    const repoName = path.basename(resolved).replace(/\.git$/i, '') || 'local-specs';
    const branch = String(opts.branch || 'main').trim() || 'main';
    const subpath = normalizeSubpath(opts.subpath || '');
    const id = `git-local-${repoName.replace(/[^a-zA-Z0-9_-]/g, '-').toLowerCase()}`;
    return {
      id,
      provider: 'git-local',
      owner: 'local',
      repo: repoName,
      branch,
      subpath,
      explicitSubpath: Boolean(opts.subpath),
      url: resolved,
      cloneUrl: resolved,
      label: repoName,
    };
  }

  let owner = '';
  let repo = '';
  let branchFromUrl = '';
  let subpathFromUrl = '';

  const shortMatch = input.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/(.*))?$/);
  if (shortMatch && !input.includes('://') && !input.startsWith('github.com/')) {
    owner = shortMatch[1];
    repo = shortMatch[2].replace(/\.git$/i, '');
    if (shortMatch[3]) subpathFromUrl = shortMatch[3];
  } else {
    let urlStr = input;
    if (urlStr.startsWith('github.com/')) {
      urlStr = `https://${urlStr}`;
    }
    let parsed;
    try {
      parsed = new URL(urlStr);
    } catch {
      throw new Error('仓库链接格式不正确，请输入完整的 GitHub 链接（如 https://github.com/团队/仓库名）');
    }
    if (!/(^|\.)github\.com$/i.test(parsed.hostname)) {
      throw new Error('目前在线订阅仅支持 GitHub 仓库链接');
    }
    const parts = parsed.pathname.split('/').filter(Boolean).map((p) => {
      try { return decodeURIComponent(p); } catch { return p; }
    });
    if (parts.length < 2) {
      throw new Error('链接里缺少仓库名，格式应为 https://github.com/用户名/仓库名');
    }
    owner = parts[0];
    repo = parts[1].replace(/\.git$/i, '');
    if (parts[2] === 'tree' && parts.length >= 4) {
      branchFromUrl = parts[3];
      if (parts.length > 4) {
        subpathFromUrl = parts.slice(4).join('/');
      }
    }
  }

  const branch = String(opts.branch || branchFromUrl || 'main').trim() || 'main';
  const subpath = normalizeSubpath(opts.subpath !== undefined && opts.subpath !== '' ? opts.subpath : subpathFromUrl);
  const explicitSubpath = Boolean((opts.subpath && opts.subpath.trim()) || subpathFromUrl);
  const safeSlug = `${owner}-${repo}${subpath ? `-${subpath}` : ''}`
    .replace(/[^a-zA-Z0-9_\u4e00-\u9fa5-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 64);

  return {
    id: `gh-${safeSlug || 'repo'}`,
    provider: 'github',
    owner,
    repo,
    branch,
    subpath,
    explicitSubpath,
    url: `https://github.com/${owner}/${repo}`,
    cloneUrl: `https://github.com/${owner}/${repo}.git`,
    label: repo,
  };
}

let cachedGhToken = { value: null, checkedAt: 0 };
let cachedProxyEnv = { env: null, checkedAt: 0 };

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

async function getGhCliToken() {
  const now = Date.now();
  if (now - cachedGhToken.checkedAt < 60000) {
    return cachedGhToken.value;
  }
  try {
    const { stdout } = await execFileAsync('gh', ['auth', 'token'], { timeout: 5000 });
    const tok = String(stdout || '').trim();
    cachedGhToken = { value: tok || null, checkedAt: now };
    return cachedGhToken.value;
  } catch {
    cachedGhToken = { value: null, checkedAt: now };
    return null;
  }
}

async function resolveAuthToken(source) {
  if (source?.authMode === 'pat' && source.token) {
    return { token: source.token.trim(), method: 'pat' };
  }
  if (source?.token && source.token.trim()) {
    return { token: source.token.trim(), method: 'pat' };
  }
  const ghTok = await getGhCliToken();
  if (ghTok) {
    return { token: ghTok, method: 'gh' };
  }
  return { token: null, method: 'public' };
}

/**
 * Call GitHub REST API via curl (respects macOS/Windows HTTP_PROXY & system proxy cleanly).
 */
async function githubApiGet(apiPath, token) {
  const url = `https://api.github.com/${apiPath.replace(/^\/+/, '')}`;
  const args = [
    '-sS',
    '-w',
    '\n__DS_HTTP_STATUS__:%{http_code}',
    '-H',
    'Accept: application/vnd.github+json',
    '-H',
    'User-Agent: Design-Studio-Plugin/1.3',
    '-H',
    'X-GitHub-Api-Version: 2022-11-28',
  ];
  if (token) {
    args.push('-H', `Authorization: Bearer ${token}`);
  }
  args.push(url);

  const netEnv = await getNetworkEnv();
  const { stdout } = await execFileAsync('curl', args, { env: netEnv, timeout: 20000 });
  const marker = '\n__DS_HTTP_STATUS__:';
  const idx = stdout.lastIndexOf(marker);
  const body = idx >= 0 ? stdout.slice(0, idx) : stdout;
  const status = idx >= 0 ? Number(stdout.slice(idx + marker.length).trim()) : 0;

  let json = null;
  try {
    json = JSON.parse(body);
  } catch {
    json = null;
  }

  return { status, json, body };
}

function encodeGithubPath(p) {
  return normalizeSubpath(p)
    .split('/')
    .filter(Boolean)
    .map((seg) => encodeURIComponent(seg))
    .join('/');
}

function friendlyAuthError(status, method) {
  if (status === 401) {
    return method === 'pat'
      ? '访问凭证无效或已过期，请重新检查个人访问凭证（PAT）。'
      : '本机 GitHub 登录状态已失效，请重新登录 GitHub，或在高级选项中填入个人访问凭证。';
  }
  if (status === 403) {
    return '没有访问该仓库的权限或请求过于频繁，请确认你已被添加为仓库协作者。';
  }
  if (status === 404) {
    return method === 'public'
      ? '找不到该仓库（如果是私有仓库，请先在本机登录 GitHub，或在下方高级选项中填入个人访问凭证）。'
      : '找不到该仓库或对应分支，请确认仓库链接正确且你的账号有访问权限。';
  }
  return `连接 GitHub 失败（状态码 ${status || '网络异常'}），请检查网络后重试。`;
}

export async function detectGithubSubpathAndBranch(parsed, token) {
  if (parsed.provider === 'git-local') {
    const resolvedBranch = parsed.branch || 'main';
    let subpath = parsed.subpath || '';
    if (!parsed.explicitSubpath) {
      try {
        const { stdout } = await execFileAsync('git', ['-c', 'core.quotepath=false', '-C', parsed.cloneUrl, 'ls-tree', '--name-only', resolvedBranch], { timeout: 10000 });
        const topEntries = stdout.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
        const match = COMMON_SPEC_SUBPATHS.find((cand) => topEntries.includes(cand));
        if (match) subpath = match;
      } catch {}
    }
    return { branch: resolvedBranch, subpath };
  }

  const auth = token ? { token, method: 'pat' } : await resolveAuthToken({});
  const repoInfo = await githubApiGet(`repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`, auth.token);
  if (repoInfo.status !== 200 || !repoInfo.json) {
    throw new Error(friendlyAuthError(repoInfo.status, auth.method));
  }

  const defaultBranch = repoInfo.json.default_branch || 'main';
  const branch = parsed.branch || defaultBranch;
  let subpath = parsed.subpath || '';

  if (!parsed.explicitSubpath) {
    const rootRes = await githubApiGet(
      `repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}/contents?ref=${encodeURIComponent(branch)}`,
      auth.token,
    );
    if (rootRes.status === 200 && Array.isArray(rootRes.json)) {
      const dirNames = rootRes.json.filter((item) => item.type === 'dir').map((item) => item.name);
      const found = COMMON_SPEC_SUBPATHS.find((cand) => dirNames.includes(cand));
      if (found) {
        subpath = found;
      }
    }
  }

  return {
    branch,
    subpath,
    isPrivate: Boolean(repoInfo.json.private),
    repoDescription: repoInfo.json.description || '',
  };
}

/**
 * Lightweight check (1 HTTP request or local git rev-list) for spec commits newer than lastSyncedSha.
 */
export async function checkRemoteSpecSource(source) {
  const now = Date.now();
  const subpath = normalizeSubpath(source.subpath || '');

  if (source.provider === 'git-local') {
    const args = ['-C', source.cloneUrl || source.url, 'log', '-n', '5', '--format=%H%x1f%cI%x1f%s', source.branch || 'main'];
    if (subpath) args.push('--', subpath);
    const { stdout } = await execFileAsync('git', args, { timeout: 10000 });
    const commits = stdout
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [sha, date, message] = line.split('\x1f');
        return { sha, date, message: message || '' };
      });
    const latest = commits[0] || null;
    const pendingCommits = [];
    for (const c of commits) {
      if (source.lastSyncedSha && c.sha === source.lastSyncedSha) break;
      pendingCommits.push(c);
    }
    const hasUpdate = Boolean(latest && source.lastSyncedSha && latest.sha !== source.lastSyncedSha);
    return {
      ok: true,
      checkedAt: now,
      latestRemoteSha: latest?.sha || source.lastSyncedSha || null,
      latestRemoteDate: latest?.date || source.latestRemoteDate || '',
      latestRemoteMessage: latest?.message || source.latestRemoteMessage || '',
      pendingCommits: hasUpdate ? pendingCommits : [],
      hasUpdate,
      lastError: null,
    };
  }

  const auth = await resolveAuthToken(source);
  const params = new URLSearchParams({
    sha: source.branch || 'main',
    per_page: '5',
  });
  if (subpath) {
    params.set('path', subpath);
  }
  const res = await githubApiGet(
    `repos/${encodeURIComponent(source.owner)}/${encodeURIComponent(source.repo)}/commits?${params.toString()}`,
    auth.token,
  );
  if (res.status !== 200 || !Array.isArray(res.json)) {
    return {
      ok: false,
      checkedAt: now,
      hasUpdate: Boolean(source.hasUpdate),
      lastError: friendlyAuthError(res.status, auth.method),
    };
  }

  const commits = res.json.map((c) => ({
    sha: c.sha,
    date: c.commit?.committer?.date || c.commit?.author?.date || '',
    message: String(c.commit?.message || '').split(/\r?\n/)[0].trim(),
  }));
  const latest = commits[0] || null;
  const pendingCommits = [];
  for (const c of commits) {
    if (source.lastSyncedSha && c.sha === source.lastSyncedSha) break;
    pendingCommits.push(c);
  }
  const hasUpdate = Boolean(latest && source.lastSyncedSha && latest.sha !== source.lastSyncedSha);

  return {
    ok: true,
    checkedAt: now,
    latestRemoteSha: latest?.sha || source.lastSyncedSha || null,
    latestRemoteDate: latest?.date || source.latestRemoteDate || '',
    latestRemoteMessage: latest?.message || source.latestRemoteMessage || '',
    pendingCommits: hasUpdate ? pendingCommits : [],
    hasUpdate,
    lastError: null,
  };
}

/**
 * Resolve the actual local directory containing the synced specs for a remote source.
 */
export function getSyncedSpecRootPath(source) {
  if (!source?.cacheDir) return null;
  const sub = normalizeSubpath(source.subpath || '');
  return sub ? path.join(source.cacheDir, sub) : source.cacheDir;
}

/**
 * Sync ONLY the target spec subpath from GitHub (or local git mirror) via shallow partial sparse-checkout.
 * Uses an atomic temp staging swap so existing offline cache is never corrupted on network failure.
 */
export async function syncRemoteSpecSource(source, cacheRootDir) {
  const safeId = String(source.id || 'remote').replace(/[^a-zA-Z0-9_\u4e00-\u9fa5-]/g, '-');
  const finalDir = path.resolve(cacheRootDir, safeId);
  fs.mkdirSync(cacheRootDir, { recursive: true });

  const stageDir = path.resolve(cacheRootDir, `.stage-${safeId}-${process.pid}-${Date.now()}`);
  const backupDir = path.resolve(cacheRootDir, `.bak-${safeId}-${process.pid}-${Date.now()}`);
  const subpath = normalizeSubpath(source.subpath || '');
  const branch = source.branch || 'main';

  const auth = source.provider === 'git-local'
    ? { token: null, method: 'local' }
    : await resolveAuthToken(source);

  const gitCommonArgs = [];
  if (auth.token && source.provider === 'github') {
    const basic = Buffer.from(`x-access-token:${auth.token}`, 'utf8').toString('base64');
    gitCommonArgs.push('-c', `http.https://github.com/.extraheader=AUTHORIZATION: basic ${basic}`);
  }
  // Ensure non-UTF8 / Chinese paths don't get octal-quoted and never prompt interactively
  gitCommonArgs.push('-c', 'core.quotepath=false');

  const netEnv = source.provider === 'git-local' ? process.env : await getNetworkEnv();
  const gitEnv = {
    ...netEnv,
    GIT_TERMINAL_PROMPT: '0',
  };

  try {
    const cloneUrl = source.provider === 'git-local'
      ? (source.cloneUrl || source.url)
      : `https://github.com/${source.owner}/${source.repo}.git`;

    if (source.provider === 'git-local') {
      const cloneArgs = [...gitCommonArgs, 'clone', '--depth=1', '--no-checkout', '--branch', branch, cloneUrl, stageDir];
      await execFileAsync('git', cloneArgs, { env: gitEnv, timeout: 60000 });
    } else {
      const cloneArgs = [
        ...gitCommonArgs,
        'clone',
        '--depth=1',
        '--filter=blob:none',
        '--no-checkout',
        '--sparse',
        '--branch',
        branch,
        cloneUrl,
        stageDir,
      ];
      try {
        await execFileAsync('git', cloneArgs, { env: gitEnv, timeout: 90000 });
      } catch (err) {
        // Fallback if remote/older git rejects --filter=blob:none
        fs.rmSync(stageDir, { recursive: true, force: true });
        const fallbackArgs = [...gitCommonArgs, 'clone', '--depth=1', '--no-checkout', '--sparse', '--branch', branch, cloneUrl, stageDir];
        await execFileAsync('git', fallbackArgs, { env: gitEnv, timeout: 90000 });
      }
    }

    if (subpath) {
      if (source.provider === 'git-local') {
        await execFileAsync('git', [...gitCommonArgs, '-C', stageDir, 'sparse-checkout', 'init', '--cone'], { env: gitEnv, timeout: 15000 });
      }
      await execFileAsync('git', [...gitCommonArgs, '-C', stageDir, 'sparse-checkout', 'set', '--cone', subpath], { env: gitEnv, timeout: 60000 });
    }
    await execFileAsync('git', [...gitCommonArgs, '-C', stageDir, 'checkout', branch], { env: gitEnv, timeout: 90000 });

    // Read commit info for the synced subpath
    const logArgs = ['-C', stageDir, 'log', '-n', '1', '--format=%H%x1f%cI%x1f%s'];
    if (subpath) logArgs.push('--', subpath);
    let sha = '';
    let commitDate = '';
    let commitMsg = '';
    try {
      const { stdout } = await execFileAsync('git', logArgs, { env: gitEnv, timeout: 10000 });
      const parts = stdout.trim().split('\x1f');
      sha = parts[0] || '';
      commitDate = parts[1] || '';
      commitMsg = parts[2] || '';
    } catch {}
    if (!sha) {
      const { stdout } = await execFileAsync('git', ['-C', stageDir, 'rev-parse', 'HEAD'], { env: gitEnv, timeout: 10000 });
      sha = stdout.trim();
    }

    // Remove .git directory inside cache so cache is a clean read-only snapshot without stale git metadata
    fs.rmSync(path.join(stageDir, '.git'), { recursive: true, force: true });

    const targetSpecDir = subpath ? path.join(stageDir, subpath) : stageDir;
    if (!fs.existsSync(targetSpecDir) || !fs.statSync(targetSpecDir).isDirectory()) {
      throw new Error(`仓库中找不到目录「${subpath || '/'}」，请检查子目录路径是否正确。`);
    }

    // Atomic swap into finalDir
    let hadPrevious = false;
    if (fs.existsSync(finalDir)) {
      hadPrevious = true;
      fs.renameSync(finalDir, backupDir);
    }
    try {
      fs.renameSync(stageDir, finalDir);
    } catch (swapErr) {
      if (hadPrevious && fs.existsSync(backupDir) && !fs.existsSync(finalDir)) {
        fs.renameSync(backupDir, finalDir);
      }
      throw swapErr;
    }
    if (fs.existsSync(backupDir)) {
      fs.rmSync(backupDir, { recursive: true, force: true });
    }

    // For GitHub repos, prefer exact subpath commit metadata from checkRemoteSpecSource if shallow clone log lacked subpath history
    let finalSha = sha;
    let finalDate = commitDate;
    let finalMsg = commitMsg;
    if (source.provider === 'github') {
      const checkInfo = await checkRemoteSpecSource({ ...source, lastSyncedSha: null });
      if (checkInfo.ok && checkInfo.latestRemoteSha) {
        finalSha = checkInfo.latestRemoteSha;
        finalDate = checkInfo.latestRemoteDate || finalDate;
        finalMsg = checkInfo.latestRemoteMessage || finalMsg;
      }
    }

    const now = Date.now();
    return {
      cacheDir: finalDir,
      lastSyncedSha: finalSha,
      lastSyncedAt: now,
      lastSyncedMessage: finalMsg,
      lastCheckedAt: now,
      latestRemoteSha: finalSha,
      latestRemoteDate: finalDate,
      latestRemoteMessage: finalMsg,
      pendingCommits: [],
      hasUpdate: false,
      lastError: null,
    };
  } catch (err) {
    fs.rmSync(stageDir, { recursive: true, force: true });
    const rawMsg = `${err.stderr || ''} ${err.message || ''}`;
    if (/Authentication failed|could not read Username|Repository not found|403|401/i.test(rawMsg)) {
      throw new Error(
        auth.method === 'pat'
          ? '同步失败：访问凭证无效或没有该仓库权限，请检查个人访问凭证。'
          : '同步失败：私有仓库需要访问权限。请先在本机登录 GitHub，或在高级选项中填入个人访问凭证。',
      );
    }
    if (/Remote branch .* not found/i.test(rawMsg)) {
      throw new Error(`找不到分支「${branch}」，请检查分支名（常见为 main 或 master）。`);
    }
    throw new Error(err.message || '同步设计规范失败，请检查网络连接后重试。');
  }
}

export function removeRemoteSpecCache(source) {
  if (source?.cacheDir && fs.existsSync(source.cacheDir)) {
    try {
      fs.rmSync(source.cacheDir, { recursive: true, force: true });
    } catch {}
  }
}

export function sanitizeRemoteSourcesForUi(sources) {
  return (sources || []).map((s) => ({
    id: s.id,
    provider: s.provider || 'github',
    owner: s.owner || '',
    repo: s.repo || '',
    branch: s.branch || 'main',
    subpath: s.subpath || '',
    url: s.url || '',
    label: s.label || s.repo || s.id,
    authMode: s.authMode || 'auto',
    hasToken: Boolean(s.token),
    cacheDir: s.cacheDir || '',
    lastSyncedSha: s.lastSyncedSha || null,
    lastSyncedAt: s.lastSyncedAt || 0,
    lastSyncedMessage: s.lastSyncedMessage || '',
    lastCheckedAt: s.lastCheckedAt || 0,
    latestRemoteSha: s.latestRemoteSha || null,
    latestRemoteDate: s.latestRemoteDate || '',
    latestRemoteMessage: s.latestRemoteMessage || '',
    pendingCommits: Array.isArray(s.pendingCommits) ? s.pendingCommits : [],
    hasUpdate: Boolean(s.hasUpdate),
    lastError: s.lastError || null,
  }));
}
