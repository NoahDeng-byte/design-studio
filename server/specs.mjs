import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', '.next', 'coverage', '.gemini']);
const pageDetectCache = new Map(); // absPath -> { stamp, explicitSpec, platformKind }

function readPageSignals(filePath) {
  const resolved = path.resolve(filePath);
  let st;
  try {
    st = fs.statSync(resolved);
    if (!st.isFile()) return { explicitSpec: null, platformKind: null };
  } catch {
    return { explicitSpec: null, platformKind: null };
  }

  const stamp = `${st.mtimeMs}:${st.size}`;
  const cached = pageDetectCache.get(resolved);
  if (cached && cached.stamp === stamp) {
    return cached;
  }

  let head = '';
  try {
    head = fs.readFileSync(resolved, 'utf8').slice(0, 6144);
  } catch {
    return { explicitSpec: null, platformKind: null };
  }

  let explicitSpec = null;
  let platformKind = null;

  // 1. Explicit <meta name="design-spec" content="...">
  const metaSpecMatch = head.match(/<meta\s+[^>]*name=["']design-spec["'][^>]*content=["']([^"']+)["']/i)
    || head.match(/<meta\s+[^>]*content=["']([^"']+)["'][^>]*name=["']design-spec["']/i);
  if (metaSpecMatch && metaSpecMatch[1].trim()) {
    explicitSpec = metaSpecMatch[1].trim();
  }

  // 2. Explicit CSS/JS asset signatures
  if (/[a-z0-9_-]*admin\.(?:css|js)|vendor\/admin\/|backoffice\.css/i.test(head)) {
    platformKind = 'pc';
  } else if (/pos-tokens\.css|vendor\/pos\/|class=["'][^"']*\bpos-bar\b|PosOrder/i.test(head)) {
    platformKind = 'pos';
  } else if (/vendor\/qr\/|qr-tokens\.css|qr-order|QrOrder/i.test(head)) {
    platformKind = 'mobile';
  }

  // 3. Explicit <meta name="design-platform" content="...">
  if (!platformKind) {
    const metaPlatMatch = head.match(/<meta\s+[^>]*name=["']design-platform["'][^>]*content=["']([^"']+)["']/i)
      || head.match(/<meta\s+[^>]*content=["']([^"']+)["'][^>]*name=["']design-platform["']/i);
    if (metaPlatMatch) {
      const raw = metaPlatMatch[1].trim().toLowerCase();
      if (/^(pc|admin|backoffice|desktop)$/.test(raw)) platformKind = 'pc';
      else if (/^(pos)$/.test(raw)) platformKind = 'pos';
      else if (/^(mobile|h5|qr)$/.test(raw)) platformKind = 'mobile';
    }
  }

  // 4. Weighted scoring on <title>, folder/filename, and CSS cues
  if (!platformKind) {
    const titleMatch = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const titleText = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
    const relHint = `${path.basename(path.dirname(resolved))}/${path.basename(resolved)}`;
    const primary = `${titleText}\n${relHint}`;

    const scores = { pc: 0, pos: 0, mobile: 0 };
    if (/商家后台|商家後台|运营后台|營運後台|管理后台|管理後台|backoffice|\badmin\b|后台|後台/i.test(primary)) {
      scores.pc += 3;
    }
    if (/\bPOS\b|收银|收銀|交班|日结|日結|副屏|顾客屏|顧客屏|点餐机|點餐機|new-device/i.test(primary)) {
      scores.pos += 3;
    }
    if (/QR\s*点餐|QR\s*點餐|QR\s*点单|QR\s*點單|扫码|掃碼|\bH5\b|线上点单|線上點單|移动端|移動端|手机端|手機端|小程序|\bmobile\b|\bqr\b/i.test(primary)) {
      scores.mobile += 3;
    }
    if (/(?:max-)?width:\s*(?:375|390|414|430)px/i.test(head)) {
      scores.mobile += 2;
    }
    if (/1280\s*[×x]\s*800|1024\s*[×x]\s*768/i.test(head)) {
      scores.pos += 1;
    }

    const entries = Object.entries(scores).sort((a, b) => b[1] - a[1]);
    if (entries[0][1] > 0 && entries[0][1] > entries[1][1]) {
      platformKind = entries[0][0];
    }
  }

  const result = { stamp, explicitSpec, platformKind };
  pageDetectCache.set(resolved, result);
  if (pageDetectCache.size > 200) {
    pageDetectCache.delete(pageDetectCache.keys().next().value);
  }
  return result;
}

export function detectSpecForPage(filePath, specs) {
  if (!filePath || !Array.isArray(specs) || !specs.length) return null;
  const signals = readPageSignals(filePath);

  if (signals.explicitSpec) {
    const exact = specs.find((s) => s.id === signals.explicitSpec || s.name === signals.explicitSpec);
    if (exact) return exact;
    const partial = specs.find((s) => s.name.includes(signals.explicitSpec) || signals.explicitSpec.includes(s.name));
    if (partial) return partial;
  }

  if (signals.platformKind) {
    const projMatch = specs.find((s) => s.scope === 'project' && s.platformKind === signals.platformKind);
    if (projMatch) return projMatch;
    const globalMatch = specs.find((s) => s.platformKind === signals.platformKind);
    if (globalMatch) return globalMatch;
  }

  return null;
}

export function resolvePageSpec(filePath, { specs = [], specIdByPage = {}, fallbackSpec = null } = {}) {
  if (!Array.isArray(specs) || !specs.length) {
    return { spec: null, source: 'default' };
  }
  if (filePath) {
    const resolved = path.resolve(filePath);
    const boundId = specIdByPage?.[resolved];
    if (boundId) {
      const boundSpec = specs.find((s) => s.id === boundId || s.name === boundId);
      if (boundSpec) {
        return { spec: boundSpec, source: 'bound' };
      }
    }
    const detected = detectSpecForPage(resolved, specs);
    if (detected) {
      return { spec: detected, source: 'auto' };
    }
  }
  return { spec: fallbackSpec || specs[0] || null, source: 'default' };
}

export function defaultViewportForSpec(spec) {
  if (spec?.platformKind === 'mobile' && Array.isArray(spec.viewports)) {
    const mob = spec.viewports.find((v) => v.id === 'mobile-390') || spec.viewports.find((v) => v.width);
    if (mob) return mob.id;
  }
  return 'fit';
}

function isSpecDir(dir) {
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return false;
  if (fs.existsSync(path.join(dir, '01-AI入口.md'))) return true;
  if (
    fs.existsSync(path.join(dir, 'tokens.json'))
    && (
      fs.existsSync(path.join(dir, 'tokens.css'))
      || fs.existsSync(path.join(dir, 'pos-tokens.css'))
      || fs.existsSync(path.join(dir, 'README.md'))
    )
  ) {
    return true;
  }
  const manifestPath = path.join(dir, 'manifest.json');
  if (fs.existsSync(manifestPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (parsed && (typeof parsed.manifestVersion === 'number' || Array.isArray(parsed.components))) {
        return true;
      }
    } catch {
      return false;
    }
  }
  return false;
}

function inferPlatformKind(name, hintText) {
  const firstLines = String(hintText || '').split(/\r?\n/).slice(0, 6).join('\n');
  const primary = `${name}\n${firstLines}`;
  if (/商家后台|admin|PC（|1440\s*[×x]\s*900/i.test(primary)) {
    return 'pc';
  }
  if (/\bPOS\b|收银机|1280\s*[×x]\s*800.*1024\s*[×x]\s*768|1024\s*[×x]\s*768/i.test(primary)) {
    return 'pos';
  }
  if (/390\s*[×x]\s*844|375\s*[×x]\s*667|\bQR\b|扫码|手机|H5/i.test(primary)) {
    return 'mobile';
  }
  return 'pc';
}

function inferViewports(name, hintText) {
  const kind = inferPlatformKind(name, hintText);
  if (kind === 'mobile') {
    return [
      { id: 'fit', label: '自适应', width: null, height: null },
      { id: 'mobile-390', label: '390×844', width: 390, height: 844 },
      { id: 'mobile-375', label: '375×667', width: 375, height: 667 },
    ];
  }
  if (kind === 'pos') {
    return [
      { id: 'fit', label: '自适应', width: null, height: null },
      { id: 'pos-1280', label: '1280×800', width: 1280, height: 800 },
      { id: 'pos-1024', label: '1024×768', width: 1024, height: 768 },
    ];
  }
  // v2.14+ PC admin specs specify 1440x900 design size + 1920x1080 & 1366x768 checks
  if (/1920\s*[×x]\s*1080/i.test(hintText) && /1366\s*[×x]\s*768/i.test(hintText)) {
    return [
      { id: 'fit', label: '自适应', width: null, height: null },
      { id: 'pc-1440', label: '1440×900', width: 1440, height: 900 },
      { id: 'pc-1920', label: '1920×1080', width: 1920, height: 1080 },
      { id: 'pc-1366', label: '1366×768', width: 1366, height: 768 },
    ];
  }
  return [
    { id: 'fit', label: '自适应', width: null, height: null },
    { id: 'pc-1440', label: '1440×900', width: 1440, height: 900 },
    { id: 'pc-1280', label: '1280×800', width: 1280, height: 800 },
  ];
}

export function parseSpecChangelog(dir) {
  const candidates = ['更新记录.md', 'CHANGELOG.md', 'changelog.md'];
  const fileName = candidates.find((f) => fs.existsSync(path.join(dir, f)));
  const entries = [];

  if (fileName) {
    try {
      const raw = fs.readFileSync(path.join(dir, fileName), 'utf8');
      const lines = raw.split(/\r?\n/);
      let current = null;

      for (const line of lines) {
        // Pattern 1: - **2026-12-23 · v2.14 · 设计尺寸和商品中心**（optional trailing summary）
        const bulletHeader = line.match(/^\s*-\s+\*\*([^*]+)\*\*(?:[：:]\s*(.*))?$/);
        if (bulletHeader) {
          const headText = bulletHeader[1].trim();
          const verMatch = headText.match(/\b(v\d+\.\d+(?:\.\d+)?(?:-[a-zA-Z0-9.]+)?)\b/i);
          if (verMatch) {
            const dateMatch = headText.match(/\b(\d{4}-\d{2}-\d{2})\b/);
            const parts = headText.split(/\s*[·|]\s*/).map((s) => s.trim()).filter(Boolean);
            const titleParts = parts.filter((p) => p !== verMatch[1] && (!dateMatch || p !== dateMatch[1]));
            current = {
              version: verMatch[1],
              date: dateMatch ? dateMatch[1] : '',
              title: titleParts.join(' · ') || verMatch[1],
              summary: (bulletHeader[2] || '').trim(),
              items: [],
            };
            entries.push(current);
            continue;
          }
        }

        // Pattern 2: ## v1.2.0 (2026-12-10) or ### v1.2.0 - Title
        const mdHeader = line.match(/^#{2,3}\s+(.+)$/);
        if (mdHeader) {
          const headText = mdHeader[1].trim();
          const verMatch = headText.match(/\b(v\d+\.\d+(?:\.\d+)?(?:-[a-zA-Z0-9.]+)?)\b/i);
          if (verMatch) {
            const dateMatch = headText.match(/\b(\d{4}-\d{2}-\d{2})\b/);
            const cleanTitle = headText
              .replace(verMatch[0], '')
              .replace(dateMatch ? dateMatch[0] : '', '')
              .replace(/^[\s·\-—–:()（）]+|[\s·\-—–:()（）]+$/g, '');
            current = {
              version: verMatch[1],
              date: dateMatch ? dateMatch[1] : '',
              title: cleanTitle || verMatch[1],
              summary: '',
              items: [],
            };
            entries.push(current);
            continue;
          }
        }

        // Sub-bullets inside current release entry
        if (current) {
          const subBullet = line.match(/^\s{2,}-\s+(.+)$/) || (fileName !== '更新记录.md' ? line.match(/^\s*-\s+(.+)$/) : null);
          if (subBullet) {
            const text = subBullet[1].replace(/\*\*/g, '').replace(/`/g, '').trim();
            if (text && current.items.length < 12) {
              current.items.push(text);
            }
          }
        }
      }
    } catch {}
  }

  let specVersion = entries[0]?.version || null;
  let specUpdatedDate = entries[0]?.date || '';
  const latestChangeTitle = entries[0]?.title || '';

  if (!specVersion) {
    for (const f of ['README.md', '00-先看这里.md', '01-AI入口.md']) {
      const p = path.join(dir, f);
      if (!fs.existsSync(p)) continue;
      try {
        const snippet = fs.readFileSync(p, 'utf8').slice(0, 1200);
        const m = snippet.match(/\b(v\d+\.\d+(?:\.\d+)?)\b/i);
        if (m) {
          specVersion = m[1];
          break;
        }
      } catch {}
    }
  }

  return {
    changelogFile: fileName || null,
    specVersion,
    specUpdatedDate,
    latestChangeTitle,
    changelog: entries.slice(0, 10),
  };
}

function resolveFriendlySpecName(folderName, manifest) {
  if (manifest && typeof manifest.name === 'string' && manifest.name.trim()) {
    return manifest.name.trim();
  }
  const clean = String(folderName || '').trim();
  if (/^(商家后台|POS|扫码点餐)$/i.test(clean)) {
    if (clean.toUpperCase() === 'POS') return 'POS 设计规范';
    return `${clean}设计规范`;
  }
  return clean;
}

function canonicalSpecKey(spec) {
  const raw = String(spec?.name || '').toLowerCase().replace(/\s+/g, '');
  if (/商家后台|运营后台|管理后台|backoffice|admin/.test(raw)) return 'family:pc-admin';
  if (/pos|收银/.test(raw)) return 'family:pos';
  if (/扫码点餐|qr点餐|qr點餐|扫码|h5/.test(raw)) return 'family:mobile-qr';
  return `name:${raw}`;
}

function listTemplates(dir) {
  const tplDir = path.join(dir, 'templates');
  if (!fs.existsSync(tplDir) || !fs.statSync(tplDir).isDirectory()) return [];
  const entries = fs.readdirSync(tplDir, { withFileTypes: true });
  return entries
    .filter((e) => e.isFile() && /\.html?$/i.test(e.name))
    .map((e) => {
      const relPath = `templates/${e.name}`;
      const fullPath = path.join(tplDir, e.name);
      const title = extractHtmlTitle(fullPath) || e.name.replace(/\.html?$/i, '');
      return { relPath, name: title.replace(/\s*·\s*页面模板$/, '') };
    })
    .sort((a, b) => a.relPath.localeCompare(b.relPath));
}

function parseSpecDir(dir, scope, baseRoot, extraMeta = {}) {
  let manifest = null;
  const manifestPath = path.join(dir, 'manifest.json');
  if (fs.existsSync(manifestPath)) {
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    } catch {
      manifest = null;
    }
  }

  const folderName = path.basename(dir);
  const relFromBase = baseRoot ? path.relative(baseRoot, dir) || folderName : folderName;
  const id = extraMeta.idPrefix
    ? `${extraMeta.idPrefix}:${folderName}`
    : (scope === 'project' ? `project:${relFromBase}` : `global:${folderName}`);
  const name = resolveFriendlySpecName(folderName, manifest);

  const entryCandidates = ['01-AI入口.md', '00-先看这里.md', 'README.md'];
  const entryFile = entryCandidates.find((f) => fs.existsSync(path.join(dir, f))) || null;
  const readmeFile = fs.existsSync(path.join(dir, 'README.md')) ? 'README.md' : null;
  const indexHtml = fs.existsSync(path.join(dir, 'index.html')) ? 'index.html' : null;

  let tokensCss = null;
  if (fs.existsSync(path.join(dir, 'pos-tokens.css'))) tokensCss = 'pos-tokens.css';
  else if (fs.existsSync(path.join(dir, 'tokens.css'))) tokensCss = 'tokens.css';

  const checkCandidates = [
    path.join(dir, 'kit', 'check-tokens.js'),
    path.join(dir, 'tools', 'check-tokens.js'),
    path.join(dir, 'check-tokens.js'),
  ];
  const checkTokensPath = checkCandidates.find((p) => fs.existsSync(p)) || null;
  const hasCheckTokens = Boolean(checkTokensPath);

  let hintText = '';
  for (const f of ['00-先看这里.md', '01-AI入口.md', 'README.md']) {
    const p = path.join(dir, f);
    if (fs.existsSync(p)) {
      hintText += '\n' + fs.readFileSync(p, 'utf8').slice(0, 1800);
    }
  }

  const templates = listTemplates(dir);
  const platformKind = inferPlatformKind(name, hintText);
  const cl = parseSpecChangelog(dir);
  const specVersion = cl.specVersion || (manifest && typeof manifest.version === 'string' ? manifest.version : null);

  return {
    id,
    name,
    scope,
    sourceType: extraMeta.sourceType || (scope === 'project' ? 'project' : 'local'),
    remoteSourceId: extraMeta.remoteSourceId || null,
    remoteLabel: extraMeta.remoteLabel || '',
    dir,
    entryFile,
    readmeFile,
    indexHtml,
    tokensCss,
    hasCheckTokens,
    checkTokensPath,
    platformKind,
    templateCount: templates.length,
    templates,
    viewports: inferViewports(name, hintText),
    specVersion,
    specUpdatedDate: cl.specUpdatedDate,
    latestChangeTitle: cl.latestChangeTitle,
    hasChangelog: cl.changelog.length > 0,
    changelog: cl.changelog,
  };
}

function scanProjectSpecs(workspaceDir) {
  if (!workspaceDir || !fs.existsSync(workspaceDir)) return [];
  const found = [];
  const seenDirs = new Set();

  function maybeAdd(dir) {
    const resolved = path.resolve(dir);
    if (seenDirs.has(resolved)) return;
    if (isSpecDir(resolved)) {
      seenDirs.add(resolved);
      found.push(parseSpecDir(resolved, 'project', workspaceDir));
      return true;
    }
    return false;
  }

  maybeAdd(workspaceDir);

  const priorityFolders = ['docs', 'design', '.design', 'specs', '设计规范'];
  for (const name of priorityFolders) {
    const sub = path.join(workspaceDir, name);
    if (fs.existsSync(sub) && fs.statSync(sub).isDirectory()) {
      if (!maybeAdd(sub)) {
        for (const child of fs.readdirSync(sub, { withFileTypes: true })) {
          if (child.isDirectory() && !SKIP_DIRS.has(child.name)) {
            maybeAdd(path.join(sub, child.name));
          }
        }
      }
    }
  }

  return found;
}

function scanGlobalSpecs(globalRoots) {
  const found = [];
  const seenDirs = new Set();

  for (const root of globalRoots || []) {
    if (!root || !fs.existsSync(root) || !fs.statSync(root).isDirectory()) continue;
    const resolvedRoot = path.resolve(root);
    if (isSpecDir(resolvedRoot) && !seenDirs.has(resolvedRoot)) {
      seenDirs.add(resolvedRoot);
      found.push(parseSpecDir(resolvedRoot, 'global', path.dirname(resolvedRoot)));
      continue;
    }
    for (const entry of fs.readdirSync(resolvedRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
      const sub = path.resolve(resolvedRoot, entry.name);
      if (!seenDirs.has(sub) && isSpecDir(sub)) {
        seenDirs.add(sub);
        found.push(parseSpecDir(sub, 'global', resolvedRoot));
      }
    }
  }

  return found;
}

function scanRemoteSpecs(remoteSpecSources) {
  const found = [];
  const seenDirs = new Set();

  for (const src of remoteSpecSources || []) {
    if (!src?.cacheDir) continue;
    const sub = String(src.subpath || '').trim().replace(/^\/+|\/+$/g, '');
    const rootDir = sub ? path.join(src.cacheDir, sub) : src.cacheDir;
    if (!fs.existsSync(rootDir) || !fs.statSync(rootDir).isDirectory()) continue;
    const resolvedRoot = path.resolve(rootDir);
    const meta = {
      sourceType: 'remote',
      remoteSourceId: src.id,
      remoteLabel: src.label || src.repo || src.id,
      idPrefix: `remote:${src.id}`,
    };

    if (isSpecDir(resolvedRoot) && !seenDirs.has(resolvedRoot)) {
      seenDirs.add(resolvedRoot);
      found.push(parseSpecDir(resolvedRoot, 'global', path.dirname(resolvedRoot), meta));
      continue;
    }
    for (const entry of fs.readdirSync(resolvedRoot, { withFileTypes: true })) {
      if (!entry.isDirectory() || SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
      const subDir = path.resolve(resolvedRoot, entry.name);
      if (!seenDirs.has(subDir) && isSpecDir(subDir)) {
        seenDirs.add(subDir);
        found.push(parseSpecDir(subDir, 'global', resolvedRoot, meta));
      }
    }
  }

  return found;
}

/**
 * Discover project-level, remote-subscribed, and local global spec packages.
 * When remote specs are active and suppressDuplicateLocal is enabled, older duplicate
 * local global specs for the same spec family are hidden (never deleted from disk).
 */
export function discoverSpecs({
  workspaceDir,
  globalSpecRoots,
  remoteSpecSources = [],
  suppressDuplicateLocal = true,
  returnMeta = false,
}) {
  const projectSpecs = scanProjectSpecs(workspaceDir);
  const remoteSpecs = scanRemoteSpecs(remoteSpecSources);
  const localGlobalSpecs = scanGlobalSpecs(globalSpecRoots);

  const suppressedLocalSpecs = [];
  let keptLocalSpecs = localGlobalSpecs;

  if (suppressDuplicateLocal && remoteSpecs.length > 0) {
    const remoteKeyMap = new Map();
    for (const rs of remoteSpecs) {
      remoteKeyMap.set(canonicalSpecKey(rs), rs);
    }
    keptLocalSpecs = [];
    for (const ls of localGlobalSpecs) {
      const key = canonicalSpecKey(ls);
      const matchedRemote = remoteKeyMap.get(key);
      if (matchedRemote) {
        suppressedLocalSpecs.push({
          name: ls.name,
          dir: ls.dir,
          specVersion: ls.specVersion || null,
          replacedByName: matchedRemote.name,
          replacedByVersion: matchedRemote.specVersion || null,
        });
      } else {
        keptLocalSpecs.push(ls);
      }
    }
  }

  const all = [...projectSpecs, ...remoteSpecs, ...keptLocalSpecs];
  if (returnMeta) {
    return { specs: all, suppressedLocalSpecs };
  }
  return all;
}

export function extractHtmlTitle(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    const head = fs.readFileSync(filePath, 'utf8').slice(0, 4096);
    const m = head.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (!m) return null;
    return m[1].replace(/\s+/g, ' ').trim() || null;
  } catch {
    return null;
  }
}

export function discoverPagesInDir(pagePath, workspaceDir) {
  const seen = new Set();
  const pages = [];

  function addFile(fullPath) {
    const resolved = path.resolve(fullPath);
    if (seen.has(resolved) || !fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) return;
    seen.add(resolved);
    const title = extractHtmlTitle(resolved) || path.basename(resolved, path.extname(resolved));
    pages.push({ path: resolved, title });
  }

  if (pagePath && fs.existsSync(pagePath)) {
    const dir = path.dirname(pagePath);
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.isFile() && /\.html?$/i.test(entry.name)) {
        addFile(path.join(dir, entry.name));
      }
    }
  }

  if (workspaceDir && fs.existsSync(workspaceDir)) {
    const protoDir = path.join(workspaceDir, 'prototypes');
    if (fs.existsSync(protoDir) && fs.statSync(protoDir).isDirectory()) {
      for (const entry of fs.readdirSync(protoDir, { withFileTypes: true })) {
        if (entry.isFile() && /\.html?$/i.test(entry.name)) {
          addFile(path.join(protoDir, entry.name));
        } else if (entry.isDirectory() && !SKIP_DIRS.has(entry.name)) {
          const sub = path.join(protoDir, entry.name);
          for (const child of fs.readdirSync(sub, { withFileTypes: true })) {
            if (child.isFile() && /\.html?$/i.test(child.name)) {
              addFile(path.join(sub, child.name));
            }
          }
        }
      }
    }
  }

  return pages;
}

/**
 * Recursively scan workspaceDir for .html/.htm files up to depth 4, sorted newest-first.
 */
export function scanWorkspaceHtmlFiles(workspaceDir, limit = 30) {
  if (!workspaceDir || !fs.existsSync(workspaceDir)) return [];
  const root = path.resolve(workspaceDir);
  const results = [];

  function walk(dir, depth) {
    if (depth > 4) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath, depth + 1);
      } else if (entry.isFile() && /\.html?$/i.test(entry.name)) {
        try {
          const st = fs.statSync(fullPath);
          const relPath = path.relative(root, fullPath);
          results.push({
            path: fullPath,
            relPath,
            title: extractHtmlTitle(fullPath) || entry.name.replace(/\.html?$/i, ''),
            dirName: path.basename(path.dirname(fullPath)),
            mtimeMs: st.mtimeMs,
          });
        } catch {
          // Ignore unreadable files
        }
      }
    }
  }

  walk(root, 0);
  results.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return results.slice(0, limit);
}

export function inspectSpecRootDir(dir) {
  if (!dir) return { isSelfSpec: false, specCount: 0, specNames: [] };
  const resolved = path.resolve(dir);
  try {
    if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
      return { isSelfSpec: false, specCount: 0, specNames: [] };
    }
    if (isSpecDir(resolved)) {
      const parsed = parseSpecDir(resolved, 'global', path.dirname(resolved));
      return { isSelfSpec: true, specCount: 1, specNames: [parsed.name] };
    }
    const specNames = [];
    for (const entry of fs.readdirSync(resolved, { withFileTypes: true })) {
      if (!entry.isDirectory() || SKIP_DIRS.has(entry.name) || entry.name.startsWith('.')) continue;
      const sub = path.resolve(resolved, entry.name);
      if (isSpecDir(sub)) {
        const parsed = parseSpecDir(sub, 'global', resolved);
        specNames.push(parsed.name);
      }
    }
    specNames.sort((a, b) => a.localeCompare(b, 'zh-CN'));
    return { isSelfSpec: false, specCount: specNames.length, specNames };
  } catch {
    return { isSelfSpec: false, specCount: 0, specNames: [] };
  }
}

/**
 * Browse a directory inside os.homedir() for folders and .html/.htm files.
 */
export function browseDirectory(dirPath, query = '', workspaceDir = null, { dirsOnly = false, detectSpecs = false } = {}) {
  const homeDir = path.resolve(os.homedir());
  const docsDir = path.join(homeDir, 'Documents');
  const fallbackStart = detectSpecs
    ? (fs.existsSync(docsDir) ? docsDir : homeDir)
    : (workspaceDir || homeDir);
  const rawTarget = dirPath ? String(dirPath).trim() : fallbackStart;
  const expanded = rawTarget.startsWith('~/') ? path.join(homeDir, rawTarget.slice(2)) : rawTarget;
  const resolved = path.resolve(expanded);

  if (resolved !== homeDir && !resolved.startsWith(homeDir + path.sep)) {
    throw new Error('仅支持浏览用户主目录内的文件夹');
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
    throw new Error(`找不到文件夹：${resolved}`);
  }

  const q = String(query || '').trim().toLowerCase();
  const dirs = [];
  const htmlFiles = [];

  let entries = [];
  try {
    entries = fs.readdirSync(resolved, { withFileTypes: true });
  } catch (err) {
    throw new Error(`无法读取文件夹：${err.message}`);
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
    const full = path.join(resolved, entry.name);
    if (entry.isDirectory()) {
      if (!q || entry.name.toLowerCase().includes(q)) {
        if (detectSpecs) {
          const info = inspectSpecRootDir(full);
          dirs.push({
            name: entry.name,
            path: full,
            specCount: info.specCount,
            isSelfSpec: info.isSelfSpec,
            specNames: info.specNames,
          });
        } else {
          dirs.push({ name: entry.name, path: full });
        }
      }
    } else if (!dirsOnly && entry.isFile() && /\.html?$/i.test(entry.name)) {
      try {
        const st = fs.statSync(full);
        const title = extractHtmlTitle(full) || entry.name.replace(/\.html?$/i, '');
        if (!q || entry.name.toLowerCase().includes(q) || title.toLowerCase().includes(q)) {
          htmlFiles.push({
            name: entry.name,
            path: full,
            title,
            mtimeMs: st.mtimeMs,
          });
        }
      } catch {
        // Ignore unreadable files
      }
    }
  }

  if (detectSpecs) {
    dirs.sort((a, b) => {
      const aHas = (a.specCount || 0) > 0 ? 1 : 0;
      const bHas = (b.specCount || 0) > 0 ? 1 : 0;
      if (aHas !== bHas) return bHas - aHas;
      if ((b.specCount || 0) !== (a.specCount || 0)) return (b.specCount || 0) - (a.specCount || 0);
      return a.name.localeCompare(b.name, 'zh-CN');
    });
  } else {
    dirs.sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
  }
  htmlFiles.sort((a, b) => b.mtimeMs - a.mtimeMs);

  const parentDir = resolved === homeDir ? null : path.dirname(resolved);
  const quickCandidates = (detectSpecs
    ? [
        { label: '文稿', path: docsDir },
        { label: '桌面', path: path.join(homeDir, 'Desktop') },
        { label: '下载', path: path.join(homeDir, 'Downloads') },
        workspaceDir ? { label: '当前工作区', path: path.resolve(workspaceDir) } : null,
      ]
    : [
        workspaceDir ? { label: '当前工作区', path: path.resolve(workspaceDir) } : null,
        { label: '文稿', path: docsDir },
        { label: '桌面', path: path.join(homeDir, 'Desktop') },
        { label: '下载', path: path.join(homeDir, 'Downloads') },
      ]).filter(Boolean);

  const seenQuick = new Set();
  const quickRoots = quickCandidates.filter((item) => {
    if (seenQuick.has(item.path)) return false;
    seenQuick.add(item.path);
    return fs.existsSync(item.path) && fs.statSync(item.path).isDirectory();
  });

  return {
    currentDir: resolved,
    parentDir,
    quickRoots,
    dirs,
    htmlFiles,
    ...(detectSpecs ? { currentSpecInfo: inspectSpecRootDir(resolved) } : {}),
  };
}
