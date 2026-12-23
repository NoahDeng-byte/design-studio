import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/server';
import { z } from 'zod';
import { createStateStore } from './state.mjs';
import {
  discoverSpecs,
  discoverPagesInDir,
  extractHtmlTitle,
  scanWorkspaceHtmlFiles,
  browseDirectory,
  inspectSpecRootDir,
  resolvePageSpec,
  defaultViewportForSpec,
} from './specs.mjs';
import {
  getAppDataDir,
  indexConversations,
  detectActiveConversationId,
} from './conversations.mjs';
import { runTokenCheck } from './check-tokens.mjs';
import { startPreviewServer } from './preview-http.mjs';
import {
  parseGithubRepoInput,
  detectGithubSubpathAndBranch,
  checkRemoteSpecSource,
  syncRemoteSpecSource,
  removeRemoteSpecCache,
  sanitizeRemoteSourcesForUi,
  getSyncedSpecRootPath,
} from './remote-specs.mjs';
import {
  checkPluginUpdate,
  installPluginUpdate,
  compareSemver,
  resolveUpdateRepo,
  scheduleSelfRefresh,
} from './self-update.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const UI_HTML_PATH = path.join(PLUGIN_ROOT, 'ui', 'dist', 'app.html');
const APP_URI = 'ui://design-studio/canvas.html';
const HOME_APP_URI = 'ui://design-studio/home.html';

function loadPluginMeta(dataDir, pluginRoot = PLUGIN_ROOT) {
  let manifest = {};
  let relData = {};
  try {
    manifest = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'plugin.json'), 'utf8'));
  } catch {}
  try {
    relData = JSON.parse(fs.readFileSync(path.join(pluginRoot, 'releases.json'), 'utf8'));
  } catch {}
  const version = String(manifest.version || relData.version || '1.0.0');
  const releases = Array.isArray(relData.releases) ? relData.releases : [];
  return {
    name: String(manifest.name || 'design-studio'),
    displayName: String(manifest.displayName || 'Design Studio'),
    version,
    releaseDate: String(relData.releaseDate || releases[0]?.date || ''),
    channel: String(relData.channel || '正式版'),
    summary: String(relData.summary || manifest.description || ''),
    nodeVersion: process.version,
    platform: process.platform,
    pluginDir: pluginRoot,
    dataDir: dataDir ? path.dirname(dataDir) : '',
    releases,
  };
}

function readUiHtml(surface, extraBootScript = '') {
  let html = '';
  if (fs.existsSync(UI_HTML_PATH)) {
    html = fs.readFileSync(UI_HTML_PATH, 'utf8');
  } else {
    html = '<!doctype html><html><body><p>Design Studio UI 尚未构建，请运行 npm run build:ui。</p></body></html>';
  }
  const bootTag = `<script>window.__DS_SURFACE__=${JSON.stringify(surface)};${extraBootScript}</script>`;
  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (m) => `${m}${bootTag}`);
  }
  return `${bootTag}${html}`;
}

function findCommonDirectory(filePaths) {
  const dirs = filePaths
    .filter(Boolean)
    .map((p) => path.dirname(path.resolve(p)));
  if (!dirs.length) return null;
  let common = dirs[0];
  for (let i = 1; i < dirs.length; i++) {
    while (common && common !== path.dirname(common)) {
      if (dirs[i] === common || dirs[i].startsWith(common + path.sep)) break;
      common = path.dirname(common);
    }
  }
  return common || dirs[0];
}

function makeCodexScopeId(scopeDir) {
  const normalized = path.resolve(scopeDir || os.homedir());
  const hash = crypto.createHash('sha1').update(normalized).digest('hex').slice(0, 10);
  return `codex:${hash}`;
}

function writeSystemClipboard(text) {
  return new Promise((resolve) => {
    const str = String(text ?? '');
    let cmd = null;
    let args = [];
    if (process.platform === 'darwin') {
      cmd = 'pbcopy';
    } else if (process.platform === 'win32') {
      cmd = 'clip';
    } else {
      resolve(false);
      return;
    }
    try {
      const child = spawn(cmd, args, { stdio: ['pipe', 'ignore', 'ignore'] });
      child.on('error', () => resolve(false));
      child.on('close', (code) => resolve(code === 0));
      child.stdin.end(str, 'utf8');
    } catch {
      resolve(false);
    }
  });
}

function parseArg(argv, prefix) {
  for (const arg of argv) {
    if (arg.startsWith(prefix)) {
      return arg.slice(prefix.length);
    }
  }
  return null;
}

function extractConversationIdFromExtra(extra) {
  const meta = extra?._meta;
  if (!meta || typeof meta !== 'object') return null;
  const keys = [
    'antigravity.google/root_conversation_id',
    'antigravity.google/conversation_id',
    'com.google.antigravity/root_conversation_id',
    'com.google.antigravity/conversation_id',
    'rootConversationId',
    'conversationId',
  ];
  for (const key of keys) {
    const val = meta[key];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return null;
}

function summarizeSpecs(specs) {
  return specs.map((s, idx) => ({
    id: s.id,
    name: s.name,
    scope: s.scope,
    sourceType: s.sourceType || (s.scope === 'project' ? 'project' : 'local'),
    remoteSourceId: s.remoteSourceId || null,
    remoteLabel: s.remoteLabel || '',
    dir: s.dir,
    entryFile: s.entryFile,
    readmeFile: s.readmeFile,
    indexHtml: s.indexHtml,
    tokensCss: s.tokensCss,
    hasCheckTokens: s.hasCheckTokens,
    platformKind: s.platformKind || 'pc',
    templateCount: typeof s.templateCount === 'number' ? s.templateCount : (s.templates?.length || 0),
    templates: s.templates,
    viewports: s.viewports,
    specVersion: s.specVersion || null,
    specUpdatedDate: s.specUpdatedDate || '',
    latestChangeTitle: s.latestChangeTitle || '',
    hasChangelog: Boolean(s.hasChangelog),
    specIndex: idx,
  }));
}

function resolveActiveSpec(specs, requestedSpecId) {
  if (!specs.length) return null;
  if (requestedSpecId) {
    const exact = specs.find((s) => s.id === requestedSpecId);
    if (exact) return exact;
    const byName = specs.find((s) => s.name === requestedSpecId || s.name.includes(requestedSpecId));
    if (byName) return byName;
    const stripped = String(requestedSpecId).replace(/^(?:global|project|remote:[^:]+):/, '').replace(/设计规范$/, '').trim();
    if (stripped) {
      const fuzzy = specs.find((s) => s.name.includes(stripped) || stripped.includes(s.name.replace(/设计规范$/, '').trim()));
      if (fuzzy) return fuzzy;
    }
  }
  return specs[0];
}

function recordRecentPage(recentItems, pagePath) {
  if (!pagePath || !fs.existsSync(pagePath)) return recentItems || [];
  const resolved = path.resolve(pagePath);
  const title = extractHtmlTitle(resolved) || path.basename(resolved, path.extname(resolved));
  const dirName = path.basename(path.dirname(resolved));
  const next = [
    { path: resolved, title, dirName, openedAt: Date.now() },
    ...(recentItems || []).filter((item) => item && item.path && path.resolve(item.path) !== resolved),
  ];
  return next.slice(0, 15);
}

function mergePageLists(primaryList, extraList) {
  const seen = new Set();
  const merged = [];
  for (const item of [...(primaryList || []), ...(extraList || [])]) {
    if (!item || !item.path) continue;
    const resolved = path.resolve(item.path);
    if (seen.has(resolved) || !fs.existsSync(resolved)) continue;
    seen.add(resolved);
    merged.push({
      path: resolved,
      title: item.title || extractHtmlTitle(resolved) || path.basename(resolved, path.extname(resolved)),
    });
  }
  return merged;
}

async function main() {
  const argv = process.argv.slice(2);
  const rawHost = (parseArg(argv, '--host=') || process.env.DESIGN_STUDIO_HOST || 'antigravity').trim().toLowerCase();
  const hostMode = rawHost === 'codex' || rawHost === 'standalone' ? rawHost : 'antigravity';
  const isStandaloneHost = hostMode !== 'antigravity';
  const noOpenBrowser = argv.includes('--no-open-browser') || process.env.DESIGN_STUDIO_NO_OPEN === '1';
  const dataDir = parseArg(argv, '--data-dir=');
  const appDataDir = getAppDataDir(parseArg(argv, '--app-data-dir='));
  const activePluginRoot = parseArg(argv, '--plugin-root=')
    ? path.resolve(parseArg(argv, '--plugin-root='))
    : PLUGIN_ROOT;
  const customUpdateFeedUrl = parseArg(argv, '--update-feed-url=') || null;
  const store = createStateStore(dataDir, { hostMode });
  const remoteSpecCacheRoot = path.join(path.dirname(store.statePath), 'remote-specs');
  const updatesWorkDir = path.join(path.dirname(store.statePath), 'updates');
  const bootMeta = loadPluginMeta(store.statePath, activePluginRoot);
  const runningVersion = bootMeta.version;
  const localToolHandlers = new Map();

  function buildPluginUpdateInfo(state) {
    const raw = state.pluginUpdateState && typeof state.pluginUpdateState === 'object'
      ? state.pluginUpdateState
      : {};
    const repo = resolveUpdateRepo(activePluginRoot);
    const appliedVer = raw.appliedVersion || null;
    const isAppliedPendingRestart = Boolean(appliedVer && compareSemver(appliedVer, runningVersion) > 0);
    const latestVer = raw.latestVersion || runningVersion;
    const isAvailable = !isAppliedPendingRestart && Boolean(latestVer && compareSemver(latestVer, runningVersion) > 0 && raw.downloadUrl);

    let status = 'idle';
    if (isAppliedPendingRestart) status = 'applied';
    else if (isAvailable) status = 'available';
    else if (raw.error) status = 'error';

    return {
      autoUpdateEnabled: state.autoUpdateEnabled !== false,
      repo,
      currentVersion: runningVersion,
      status,
      latestVersion: isAppliedPendingRestart ? appliedVer : latestVer,
      appliedVersion: isAppliedPendingRestart ? appliedVer : null,
      previousVersion: isAppliedPendingRestart ? (raw.previousVersion || runningVersion) : null,
      releaseTitle: raw.releaseTitle || '',
      releaseNotes: raw.releaseNotes || '',
      releaseDate: raw.releaseDate || '',
      releaseUrl: raw.releaseUrl || `https://github.com/${repo}/releases`,
      checkedAt: raw.checkedAt || 0,
      appliedAt: isAppliedPendingRestart ? (raw.appliedAt || 0) : 0,
      error: status === 'error' ? (raw.error || null) : null,
    };
  }

  function discoverSpecsForState(state, workspaceDir) {
    return discoverSpecs({
      workspaceDir: workspaceDir ?? state.workspaceDir,
      globalSpecRoots: state.globalSpecRoots,
      remoteSpecSources: state.remoteSpecSources || [],
      suppressDuplicateLocal: state.suppressDuplicateLocal !== false,
      returnMeta: true,
    });
  }

  let currentContextMode = 'conversation';
  let currentContextConvId = null;
  let currentActivePagePath = null;
  let draftState = {
    activeSpecId: null,
    specPreviewRelPath: null,
    viewport: 'fit',
  };

  const preview = await startPreviewServer({
    hostMode,
    getAppHtml: ({ hostMode: hm, token }) => readUiHtml(
      'conversation',
      `window.__DS_STANDALONE__=${JSON.stringify({ hostMode: hm, token })};`,
    ),
    onToolCall: async (name, toolArgs) => {
      if (!name || !name.startsWith('app_')) {
        return { isError: true, content: [{ type: 'text', text: `不允许的工具调用：${name}` }] };
      }
      const handler = localToolHandlers.get(name);
      if (typeof handler !== 'function') {
        return { isError: true, content: [{ type: 'text', text: `未找到工具：${name}` }] };
      }
      return handler(toolArgs || {}, {});
    },
    getContext: () => {
      const state = store.load();
      const { specs } = discoverSpecsForState(state, state.workspaceDir);
      let reqSpecId = state.activeSpecId;
      if (currentContextMode === 'global') {
        reqSpecId = state.globalState?.activeSpecId || state.activeSpecId;
      } else if (currentContextConvId && state.conversationStates?.[currentContextConvId]?.activeSpecId) {
        reqSpecId = state.conversationStates[currentContextConvId].activeSpecId;
      }
      const fallbackSpec = resolveActiveSpec(specs, reqSpecId);
      const activeSpec = currentActivePagePath
        ? resolvePageSpec(currentActivePagePath, {
            specs,
            specIdByPage: state.specIdByPage,
            fallbackSpec,
          }).spec
        : fallbackSpec;
      return {
        workspaceDir: state.workspaceDir,
        specs,
        activeSpec,
      };
    },
  });

  console.error(`[design-studio] preview HTTP server listening at ${preview.origin} (host=${hostMode})`);

  function resolveCodexScope({ explicitId, workspaceDir, pagePaths = [], state }) {
    if (explicitId) {
      return {
        scopeId: explicitId,
        projectTitle: state.conversationStates?.[explicitId]?.projectTitle || explicitId,
        scopeDir: state.conversationStates?.[explicitId]?.workspaceDir || workspaceDir || null,
      };
    }
    const existingPages = pagePaths.filter(Boolean).map((p) => path.resolve(p));
    // Reuse an existing codex:* project scope if one already owns any of these pages
    if (existingPages.length > 0) {
      const convStates = state.conversationStates || {};
      const pageSet = new Set(existingPages);
      for (const [cid, cs] of Object.entries(convStates)) {
        if (!cid.startsWith('codex:')) continue;
        const owned = [
          ...(Array.isArray(cs?.extraPages) ? cs.extraPages.map((p) => p?.path) : []),
          ...(Array.isArray(cs?.hiddenPages) ? cs.hiddenPages : []),
          cs?.activePagePath,
        ].filter(Boolean).map((p) => path.resolve(p));
        if (owned.some((p) => pageSet.has(p))) {
          const scopeDir = cs.workspaceDir || findCommonDirectory(existingPages);
          return {
            scopeId: cid,
            projectTitle: cs.projectTitle || (scopeDir ? path.basename(scopeDir) : 'Codex 原型'),
            scopeDir,
          };
        }
      }
      const commonDir = findCommonDirectory(existingPages);
      const scopeDir = commonDir || workspaceDir || os.homedir();
      return {
        scopeId: makeCodexScopeId(scopeDir),
        projectTitle: path.basename(scopeDir) || 'Codex 原型',
        scopeDir,
      };
    }
    if (state.lastCodexScopeId && state.conversationStates?.[state.lastCodexScopeId]) {
      const cs = state.conversationStates[state.lastCodexScopeId];
      return {
        scopeId: state.lastCodexScopeId,
        projectTitle: cs.projectTitle || (cs.workspaceDir ? path.basename(cs.workspaceDir) : 'Codex 原型'),
        scopeDir: cs.workspaceDir || workspaceDir || null,
      };
    }
    if (workspaceDir) {
      const resolvedWs = path.resolve(workspaceDir);
      return {
        scopeId: makeCodexScopeId(resolvedWs),
        projectTitle: path.basename(resolvedWs) || 'Codex 原型',
        scopeDir: resolvedWs,
      };
    }
    return {
      scopeId: 'codex:default',
      projectTitle: 'Codex 原型工作台',
      scopeDir: null,
    };
  }

  function buildCodexVirtualConvIndex(state, effectiveWorkspace) {
    const convStates = state.conversationStates || {};
    const allTopLevel = [];
    for (const [cid, cs] of Object.entries(convStates)) {
      if (!cid.startsWith('codex:')) continue;
      const merged = mergePageLists(
        cs?.extraPages || [],
        cs?.activePagePath ? [{ path: cs.activePagePath }] : [],
      );
      if (!merged.length) continue;
      const wsDir = cs?.workspaceDir || findCommonDirectory(merged.map((p) => p.path));
      const updatedAtMs = Number(cs?.updatedAtMs)
        || Math.max(...merged.map((p) => { try { return fs.statSync(p.path).mtimeMs; } catch { return 0; } }), 0);
      allTopLevel.push({
        conversationId: cid,
        title: cs?.projectTitle || (wsDir ? path.basename(wsDir) : 'Codex 原型'),
        archived: false,
        inCurrentProject: Boolean(
          !effectiveWorkspace
          || (wsDir && (path.resolve(wsDir) === path.resolve(effectiveWorkspace) || path.resolve(wsDir).startsWith(path.resolve(effectiveWorkspace) + path.sep))),
        ),
        workspacePaths: wsDir ? [wsDir] : [],
        updatedAtMs,
        lastUserViewMs: updatedAtMs,
        producedCount: merged.length,
        artifactCount: merged.length,
        artifacts: merged,
      });
    }
    allTopLevel.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    return {
      allTopLevel,
      conversationsWithArtifacts: allTopLevel,
      filteredConversations: allTopLevel,
      latestConversationId: (state.lastCodexScopeId && allTopLevel.some((c) => c.conversationId === state.lastCodexScopeId))
        ? state.lastCodexScopeId
        : (allTopLevel[0]?.conversationId || null),
      resolveRootId: (id) => id,
    };
  }

  function getExcludedRoots(state) {
    const remoteCaches = (state.remoteSpecSources || []).map((s) => s.cacheDir).filter(Boolean);
    return [
      ...(state.globalSpecRoots || []),
      remoteSpecCacheRoot,
      updatesWorkDir,
      ...remoteCaches,
      path.join(os.homedir(), '.gemini', 'config', 'plugins'),
      path.join(appDataDir, 'builtin'),
    ];
  }

  function mutateScope(state, { surfaceMode = 'conversation', conversationId }, updater) {
    if (surfaceMode === 'global') {
      const nextGlobal = updater({ ...state.globalState });
      return {
        ...state,
        globalState: nextGlobal,
      };
    }
    const targetConvId = isStandaloneHost
      ? (conversationId || state.lastCodexScopeId || 'codex:default')
      : (conversationId
        || detectActiveConversationId({ appDataDir, workspaceDir: state.workspaceDir })
        || state.lastConversationId);
    if (!targetConvId) {
      const patch = updater({
        activePagePath: state.activePagePath,
        extraPages: state.pages,
        activeSpecId: state.activeSpecId,
        specPreviewRelPath: state.specPreviewRelPath,
        viewport: state.viewport,
      });
      return {
        ...state,
        activePagePath: patch.activePagePath ?? null,
        pages: patch.extraPages ?? state.pages,
        activeSpecId: patch.activeSpecId ?? state.activeSpecId,
        specPreviewRelPath: patch.specPreviewRelPath ?? null,
        viewport: patch.viewport ?? state.viewport,
      };
    }
    const existing = state.conversationStates[targetConvId] || {
      activePagePath: null,
      extraPages: [],
      activeSpecId: null,
      specPreviewRelPath: null,
      viewport: 'fit',
    };
    const nextConv = updater({ ...existing });
    return {
      ...state,
      ...(isStandaloneHost ? { lastCodexScopeId: targetConvId } : { lastConversationId: targetConvId }),
      conversationStates: {
        ...state.conversationStates,
        [targetConvId]: {
          ...nextConv,
          ...(isStandaloneHost ? { updatedAtMs: Date.now() } : {}),
        },
      },
    };
  }

  async function buildCanvasSnapshot({
    surfaceMode = 'conversation',
    conversationId,
    conversationSource = 'detected',
    draft = false,
    workspaceDir,
    specId,
  } = {}) {
    const state = store.load();
    const effectiveMode = surfaceMode === 'global' ? 'global' : 'conversation';
    const effectiveWorkspace = workspaceDir ?? state.workspaceDir;

    const { specs, suppressedLocalSpecs } = discoverSpecsForState(state, effectiveWorkspace);
    const uiRemoteSources = sanitizeRemoteSourcesForUi(state.remoteSpecSources || []);
    const hasRemoteSpecUpdates = uiRemoteSources.some((s) => s.hasUpdate);

    if (effectiveMode === 'conversation' && draft) {
      const fallbackSpec = resolveActiveSpec(specs, specId ?? draftState.activeSpecId ?? state.activeSpecId);
      const specPreviewRelPath = draftState.specPreviewRelPath || null;
      let previewUrl = null;
      let previewKind = 'empty';
      let currentTitle = '';
      if (specPreviewRelPath && fallbackSpec) {
        const specIdx = specs.findIndex((s) => s.id === fallbackSpec.id);
        if (specIdx >= 0) {
          previewUrl = preview.buildSpecUrl(specIdx, specPreviewRelPath);
          previewKind = 'spec';
          currentTitle = specPreviewRelPath;
        }
      }
      const viewports = fallbackSpec?.viewports || [
        { id: 'fit', label: '自适应', width: null, height: null },
        { id: 'pc-1440', label: '1440×900', width: 1440, height: 900 },
        { id: 'pc-1280', label: '1280×800', width: 1280, height: 800 },
      ];
      const validVpIds = new Set(viewports.map((v) => v.id));
      const viewport = validVpIds.has(draftState.viewport) ? draftState.viewport : 'fit';
      currentContextMode = 'conversation';
      currentContextConvId = null;
      currentActivePagePath = null;

      return {
        surfaceMode: 'conversation',
        hostMode,
        canvasUrl: preview.appUrl,
        previewOrigin: preview.origin,
        workspaceDir: effectiveWorkspace || null,
        activeConversationId: null,
        activeConversationTitle: '新建对话',
        activeConversationMeta: null,
        conversationSource: 'exact',
        calibrationCandidates: [],
        conversationOptions: [],
        conversations: [],
        globalScopeFilter: 'project',
        globalIncludeArchived: false,
        globalSpecRoots: [],
        remoteSpecSources: uiRemoteSources,
        hasRemoteSpecUpdates,
        suppressDuplicateLocal: state.suppressDuplicateLocal !== false,
        suppressedLocalSpecs,
        specs: summarizeSpecs(specs),
        activeSpec: fallbackSpec ? summarizeSpecs([fallbackSpec])[0] : null,
        activeSpecSource: 'default',
        pages: [],
        hiddenPages: [],
        activePagePath: null,
        specPreviewRelPath,
        previewUrl,
        previewKind,
        currentTitle,
        viewport,
        viewports,
        pins: [],
        conversationPins: [],
        tokenCheck: {
          supported: Boolean(fallbackSpec?.hasCheckTokens),
          ok: true,
          issueCount: 0,
          issues: [],
          summary: '暂无待检查页面',
        },
        recentItems: [],
        workspaceHtmlFiles: [],
        pluginMeta: (() => {
          const m = loadPluginMeta(store.statePath, activePluginRoot);
          return {
            name: m.name,
            displayName: m.displayName,
            version: m.version,
            releaseDate: m.releaseDate,
            channel: m.channel,
            summary: m.summary,
          };
        })(),
        pluginUpdate: buildPluginUpdateInfo(state),
      };
    }

    const g = state.globalState || {};
    const globalScopeFilter = g.globalScopeFilter === 'all' ? 'all' : 'project';
    const globalIncludeArchived = Boolean(g.globalIncludeArchived);

    const convIndex = isStandaloneHost
      ? buildCodexVirtualConvIndex(state, effectiveWorkspace)
      : indexConversations({
          appDataDir,
          excludedRoots: getExcludedRoots(state),
          workspaceDir: effectiveWorkspace,
          scopeFilter: effectiveMode === 'global' ? globalScopeFilter : 'all',
          includeArchived: effectiveMode === 'global' ? globalIncludeArchived : true,
          maxConversations: 80,
        });

    let activeConversationId = null;
    let activeConversationTitle = '';
    let activeConvRecord = null;
    let resolvedSource = effectiveMode === 'global' ? 'global' : conversationSource;
    let allPages = [];
    let pages = [];
    let hiddenPageEntries = [];
    let activePagePath = null;
    let specPreviewRelPath = null;
    let requestedSpecId = specId ?? state.activeSpecId;
    let requestedViewport = state.viewport || 'fit';

    const getHiddenSetForConv = (cid) => {
      const list = cid
        ? (state.conversationStates?.[cid]?.hiddenPages || [])
        : (g.hiddenPages || []);
      return new Set(
        Array.isArray(list) ? list.filter((p) => typeof p === 'string' && p).map((p) => path.resolve(p)) : [],
      );
    };

    if (effectiveMode === 'global') {
      requestedSpecId = specId ?? g.activeSpecId ?? state.activeSpecId;
      requestedViewport = g.viewport || 'fit';
      specPreviewRelPath = g.specPreviewRelPath || null;

      let selectedConv = convIndex.filteredConversations.find((c) => c.conversationId === g.selectedConversationId)
        || convIndex.filteredConversations[0]
        || null;

      let rawActive = g.activePagePath && fs.existsSync(g.activePagePath) ? path.resolve(g.activePagePath) : null;
      if (rawActive) {
        const ownerConv = (selectedConv && selectedConv.artifacts.some((a) => a.path === rawActive))
          ? selectedConv
          : (convIndex.filteredConversations.find((c) => c.artifacts.some((a) => a.path === rawActive))
            || convIndex.allTopLevel.find((c) => c.artifacts.some((a) => a.path === rawActive)));
        if (ownerConv) {
          selectedConv = ownerConv;
          const convExtra = state.conversationStates?.[ownerConv.conversationId]?.extraPages || [];
          allPages = mergePageLists(ownerConv.artifacts, convExtra);
        } else if (g.extraPages && g.extraPages.some((p) => path.resolve(p.path) === rawActive)) {
          selectedConv = null;
          allPages = mergePageLists(g.extraPages, [{ path: rawActive }]);
        } else if (selectedConv) {
          const convExtra = state.conversationStates?.[selectedConv.conversationId]?.extraPages || [];
          allPages = mergePageLists(selectedConv.artifacts, convExtra);
          rawActive = null;
        } else {
          selectedConv = null;
          allPages = mergePageLists(g.extraPages, [{ path: rawActive }]);
        }
      } else if (selectedConv) {
        const convExtra = state.conversationStates?.[selectedConv.conversationId]?.extraPages || [];
        allPages = mergePageLists(selectedConv.artifacts, convExtra);
      } else {
        allPages = mergePageLists(g.extraPages, []);
      }

      const hiddenSet = getHiddenSetForConv(selectedConv?.conversationId || null);
      pages = allPages.filter((p) => !hiddenSet.has(p.path));
      hiddenPageEntries = allPages.filter((p) => hiddenSet.has(p.path));

      if (rawActive && pages.some((p) => p.path === rawActive)) {
        activePagePath = rawActive;
      } else {
        activePagePath = pages[0]?.path || null;
      }

      activeConvRecord = selectedConv;
      activeConversationId = selectedConv?.conversationId || null;
      activeConversationTitle = selectedConv?.title || (allPages.length ? '本地 HTML 预览' : '全部原型');
      currentContextMode = 'global';
      currentContextConvId = activeConversationId;
    } else {
      const hasExplicitId = Boolean(conversationId);
      const rawConvId = isStandaloneHost
        ? (conversationId || state.lastCodexScopeId || convIndex.latestConversationId || 'codex:default')
        : (conversationId
          || detectActiveConversationId({ appDataDir, workspaceDir: effectiveWorkspace })
          || state.lastConversationId
          || convIndex.latestConversationId);
      if (!hasExplicitId) {
        resolvedSource = isStandaloneHost ? 'exact' : 'detected';
      }
      const targetConvId = rawConvId ? convIndex.resolveRootId(rawConvId) : null;
      const convRecord = convIndex.allTopLevel.find((c) => c.conversationId === targetConvId) || null;
      const convState = targetConvId ? (state.conversationStates[targetConvId] || {}) : {};

      activeConvRecord = convRecord;
      activeConversationId = targetConvId || null;
      activeConversationTitle = convRecord?.title
        || convState.projectTitle
        || (isStandaloneHost ? 'Codex 原型画布' : (targetConvId ? targetConvId.slice(0, 8) : '当前对话'));
      requestedSpecId = specId ?? convState.activeSpecId ?? state.activeSpecId;
      requestedViewport = convState.viewport || 'fit';
      specPreviewRelPath = convState.specPreviewRelPath || null;

      const convArtifacts = convRecord ? convRecord.artifacts : [];
      allPages = mergePageLists(convArtifacts, convState.extraPages || []);
      const hiddenSet = getHiddenSetForConv(targetConvId);
      pages = allPages.filter((p) => !hiddenSet.has(p.path));
      hiddenPageEntries = allPages.filter((p) => hiddenSet.has(p.path));

      const candidatePage = convState.activePagePath ? path.resolve(convState.activePagePath) : null;
      if (candidatePage && fs.existsSync(candidatePage) && pages.some((p) => p.path === candidatePage)) {
        activePagePath = candidatePage;
      } else {
        activePagePath = pages[0]?.path || null;
      }

      currentContextMode = 'conversation';
      currentContextConvId = activeConversationId;
    }

    const fallbackSpec = resolveActiveSpec(specs, requestedSpecId);
    const defaultGlobalSpec = resolveActiveSpec(specs, state.activeSpecId);

    let activeSpec = fallbackSpec;
    let activeSpecSource = 'default';
    let previewUrl = null;
    let previewKind = 'empty';
    let currentTitle = '';

    if (specPreviewRelPath && fallbackSpec) {
      const specIdx = specs.findIndex((s) => s.id === fallbackSpec.id);
      if (specIdx >= 0) {
        activeSpec = fallbackSpec;
        activeSpecSource = 'default';
        previewUrl = preview.buildSpecUrl(specIdx, specPreviewRelPath);
        previewKind = 'spec';
        currentTitle = specPreviewRelPath;
        currentActivePagePath = null;
      }
    } else if (activePagePath && fs.existsSync(activePagePath)) {
      const resolvedPageSpec = resolvePageSpec(activePagePath, {
        specs,
        specIdByPage: state.specIdByPage,
        fallbackSpec: defaultGlobalSpec || fallbackSpec,
      });
      activeSpec = resolvedPageSpec.spec;
      activeSpecSource = resolvedPageSpec.source;
      previewUrl = preview.buildPageUrl(activePagePath);
      previewKind = 'page';
      const found = pages.find((p) => p.path === activePagePath);
      currentTitle = found?.title || path.basename(activePagePath);
      currentActivePagePath = activePagePath;
    } else {
      currentActivePagePath = null;
    }

    const enrichPageEntry = (p) => {
      const rps = resolvePageSpec(p.path, {
        specs,
        specIdByPage: state.specIdByPage,
        fallbackSpec: defaultGlobalSpec || fallbackSpec,
      });
      const pagePins = Array.isArray(state.pinsByPage[p.path]) ? state.pinsByPage[p.path] : [];
      const openCount = pagePins.filter((pin) => pin.status !== 'sent').length;
      const sentCount = pagePins.filter((pin) => pin.status === 'sent').length;
      return {
        path: p.path,
        title: p.title || extractHtmlTitle(p.path) || path.basename(p.path),
        url: preview.buildPageUrl(p.path),
        pinCount: openCount,
        sentPinCount: sentCount,
        specId: rps.spec?.id || null,
        specName: rps.spec?.name || '',
        specSource: rps.source,
        platformKind: rps.spec?.platformKind || 'pc',
      };
    };

    const enrichedPages = pages.map(enrichPageEntry);
    const enrichedHiddenPages = hiddenPageEntries.map(enrichPageEntry);

    const conversationPins = [];
    if (effectiveMode === 'conversation') {
      for (const p of enrichedPages) {
        const pagePins = Array.isArray(state.pinsByPage[p.path]) ? state.pinsByPage[p.path] : [];
        const matchedSpec = specs.find((s) => s.id === p.specId) || null;
        const specEntryPath = matchedSpec?.entryFile
          ? path.join(matchedSpec.dir, matchedSpec.entryFile)
          : (matchedSpec?.dir || '');
        for (const pin of pagePins) {
          conversationPins.push({
            ...pin,
            status: pin.status === 'sent' ? 'sent' : 'open',
            pagePath: p.path,
            pageTitle: p.title,
            specId: p.specId,
            specName: p.specName,
            specEntryPath,
            platformKind: p.platformKind,
          });
        }
      }
    }

    const platOrder = ['mobile', 'pos', 'pc'];
    const enrichedConversations = effectiveMode === 'global'
      ? convIndex.filteredConversations.map((c) => {
          const convHiddenSet = getHiddenSetForConv(c.conversationId);
          const visibleSource = c.artifacts.filter((a) => !convHiddenSet.has(a.path));
          const displayArts = visibleSource.length > 0 ? visibleSource : c.artifacts;
          const platSet = new Set();
          const enrichedArts = displayArts.map((a) => {
            const rps = resolvePageSpec(a.path, {
              specs,
              specIdByPage: state.specIdByPage,
              fallbackSpec: defaultGlobalSpec || fallbackSpec,
            });
            const pk = rps.spec?.platformKind || 'pc';
            platSet.add(pk);
            return {
              ...a,
              url: preview.buildPageUrl(a.path),
              platformKind: pk,
            };
          });
          const platforms = platOrder.filter((k) => platSet.has(k));
          return {
            conversationId: c.conversationId,
            title: c.title,
            archived: c.archived,
            inCurrentProject: c.inCurrentProject,
            updatedAtMs: Math.max(c.lastUserViewMs, c.updatedAtMs),
            artifactCount: visibleSource.length,
            hiddenCount: c.artifacts.length - visibleSource.length,
            platforms,
            artifacts: enrichedArts,
          };
        })
      : [];

    const conversationOptions = [];

    let tokenCheck = {
      supported: Boolean(activeSpec?.hasCheckTokens),
      ok: true,
      issueCount: 0,
      issues: [],
      summary: activeSpec?.hasCheckTokens ? '暂无待检查页面' : '当前规范暂未附带自动体检脚本',
    };
    if (previewKind === 'page' && activePagePath && fs.existsSync(activePagePath)) {
      tokenCheck = await runTokenCheck(activeSpec, activePagePath);
    }

    const viewports = activeSpec?.viewports || [
      { id: 'fit', label: '自适应', width: null, height: null },
      { id: 'pc-1440', label: '1440×900', width: 1440, height: 900 },
      { id: 'pc-1280', label: '1280×800', width: 1280, height: 800 },
    ];
    const validVpIds = new Set(viewports.map((v) => v.id));
    let viewport = 'fit';
    if (previewKind === 'page' && activePagePath) {
      const pageVp = state.viewportByPage?.[activePagePath];
      if (pageVp && validVpIds.has(pageVp)) {
        viewport = pageVp;
      } else {
        const autoVp = defaultViewportForSpec(activeSpec);
        viewport = validVpIds.has(autoVp) ? autoVp : 'fit';
      }
    } else {
      viewport = validVpIds.has(requestedViewport) ? requestedViewport : 'fit';
    }

    const pins = activePagePath
      ? (state.pinsByPage[activePagePath] || []).map((pin) => ({
          ...pin,
          status: pin.status === 'sent' ? 'sent' : 'open',
        }))
      : [];
    const recentItems = (state.recentItems || []).filter((item) => item && item.path && fs.existsSync(item.path));
    const workspaceHtmlFiles = scanWorkspaceHtmlFiles(effectiveWorkspace);
    const globalSpecRoots = (state.globalSpecRoots || []).map((rootPath) => {
      const resolvedRoot = path.resolve(rootPath);
      const exists = fs.existsSync(resolvedRoot) && fs.statSync(resolvedRoot).isDirectory();
      const specCount = exists
        ? specs.filter((s) => s.scope === 'global' && (s.dir === resolvedRoot || s.dir.startsWith(resolvedRoot + path.sep))).length
        : 0;
      return { path: resolvedRoot, exists, specCount };
    });

    const activeConversationMeta = activeConvRecord
      ? {
          conversationId: activeConvRecord.conversationId,
          title: activeConvRecord.title,
          archived: Boolean(activeConvRecord.archived),
          projectName: activeConvRecord.workspacePaths?.[0]
            ? path.basename(activeConvRecord.workspacePaths[0])
            : (effectiveWorkspace ? path.basename(effectiveWorkspace) : ''),
          workspacePath: activeConvRecord.workspacePaths?.[0] || effectiveWorkspace || '',
          updatedAtMs: Math.max(activeConvRecord.lastUserViewMs || 0, activeConvRecord.updatedAtMs || 0),
          artifactCount: activeConvRecord.artifactCount || 0,
        }
      : null;

    const calibrationCandidates = (effectiveMode === 'conversation' && resolvedSource !== 'exact')
      ? convIndex.allTopLevel
          .filter((c) => !c.archived && c.inCurrentProject && c.artifactCount > 0)
          .slice(0, 12)
          .map((c) => ({
            conversationId: c.conversationId,
            title: c.title,
            artifactCount: c.artifactCount,
            updatedAtMs: Math.max(c.lastUserViewMs || 0, c.updatedAtMs || 0),
          }))
      : [];

    const fullMeta = loadPluginMeta(store.statePath, activePluginRoot);
    const pluginMeta = (effectiveMode === 'global' || isStandaloneHost)
      ? fullMeta
      : {
          name: fullMeta.name,
          displayName: fullMeta.displayName,
          version: fullMeta.version,
          releaseDate: fullMeta.releaseDate,
          channel: fullMeta.channel,
          summary: fullMeta.summary,
        };
    const pluginUpdate = buildPluginUpdateInfo(state);

    return {
      surfaceMode: effectiveMode,
      hostMode,
      canvasUrl: preview.appUrl,
      previewOrigin: preview.origin,
      workspaceDir: effectiveWorkspace || null,
      activeConversationId,
      activeConversationTitle,
      activeConversationMeta,
      conversationSource: resolvedSource,
      calibrationCandidates,
      conversationOptions,
      conversations: enrichedConversations,
      globalScopeFilter,
      globalIncludeArchived,
      globalSpecRoots,
      remoteSpecSources: uiRemoteSources,
      hasRemoteSpecUpdates,
      suppressDuplicateLocal: state.suppressDuplicateLocal !== false,
      suppressedLocalSpecs,
      specs: summarizeSpecs(specs),
      activeSpec: activeSpec ? summarizeSpecs([activeSpec])[0] : null,
      activeSpecSource,
      pages: enrichedPages,
      hiddenPages: enrichedHiddenPages,
      activePagePath,
      specPreviewRelPath,
      previewUrl,
      previewKind,
      currentTitle,
      viewport,
      viewports,
      pins,
      conversationPins,
      tokenCheck,
      recentItems,
      workspaceHtmlFiles,
      pluginMeta,
      pluginUpdate,
    };
  }

  const server = new McpServer(
    { name: 'design-studio', version: bootMeta.version },
    { capabilities: { tools: {}, resources: {} } },
  );

  // Capture all registered tool handlers so standalone browser HTTP bridge can invoke app_* tools directly
  const origRegisterTool = server.registerTool.bind(server);
  server.registerTool = (name, config, handler) => {
    if (typeof handler === 'function') {
      localToolHandlers.set(name, handler);
    }
    return origRegisterTool(name, config, handler);
  };

  registerAppResource(
    server,
    'Design Studio Canvas',
    APP_URI,
    {
      description: 'Design Studio 对话侧边栏交互画布视图',
      mimeType: RESOURCE_MIME_TYPE,
      _meta: {
        ui: {
          prefersBorder: false,
          csp: {
            frameDomains: [preview.origin],
            connectDomains: [preview.origin],
          },
        },
      },
    },
    async () => ({
      contents: [
        {
          uri: APP_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: readUiHtml('conversation'),
          _meta: {
            ui: {
              prefersBorder: false,
              csp: {
                frameDomains: [preview.origin],
                connectDomains: [preview.origin],
              },
            },
          },
        },
      ],
    }),
  );

  registerAppResource(
    server,
    'Design Studio Home',
    HOME_APP_URI,
    {
      description: 'Design Studio 全局首页与原型管理视图',
      mimeType: RESOURCE_MIME_TYPE,
      _meta: {
        ui: {
          prefersBorder: false,
          csp: {
            frameDomains: [preview.origin],
            connectDomains: [preview.origin],
          },
        },
      },
    },
    async () => ({
      contents: [
        {
          uri: HOME_APP_URI,
          mimeType: RESOURCE_MIME_TYPE,
          text: readUiHtml('global'),
          _meta: {
            ui: {
              prefersBorder: false,
              csp: {
                frameDomains: [preview.origin],
                connectDomains: [preview.origin],
              },
            },
          },
        },
      ],
    }),
  );

  // 1A. Primary Canvas Entrypoint Tool (model + aux_pane)
  registerAppTool(
    server,
    'open_design_canvas',
    {
      title: 'Design Studio',
      description: '在右侧 Design Studio 画布打开或刷新 HTML 原型页面预览、多页切换和规范检查。生成或修改 HTML 原型后应始终调用此工具，不要在终端启动本地服务。',
      inputSchema: {
        workspaceDir: z.string().optional().describe('当前工作区绝对路径'),
        pagePath: z.string().optional().describe('要展示的 HTML 文件绝对路径'),
        pages: z.array(z.object({
          path: z.string(),
          title: z.string().optional(),
          specId: z.string().optional().describe('该页面对应的设计规范 ID 或名称（多端协同设计时为每页分别指定）'),
        })).optional().describe('同组可切换的页面列表'),
        specId: z.string().optional().describe('pagePath 遵循的设计规范 ID 或名称'),
        viewport: z.string().optional().describe('视口预设 ID，如 fit / pc-1440 / pc-1280 / mobile-390'),
        conversationId: z.string().optional().describe('关联的对话 ID（省略时自动关联最近活跃对话）'),
        replacePages: z.boolean().optional().describe('为 true 时仅保留本次 pagePath / pages 传入的页面，自动收起本对话其余所有历史标签（不删除原文件）'),
        openBrowser: z.boolean().optional().describe('仅在 Codex / 独立画布模式生效：未打开画布窗口时是否自动唤起本地浏览器（默认 true；传 true 可强制重新打开画布窗口）'),
      },
      _meta: {
        ui: {
          resourceUri: APP_URI,
          visibility: ['model', 'app'],
        },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: 'Design Studio' },
          ],
        },
      },
    },
    async (args = {}, extra) => {
      const current = store.load();
      const nextWorkspace = args.workspaceDir ? path.resolve(args.workspaceDir) : current.workspaceDir;
      const { specs } = discoverSpecsForState(current, nextWorkspace);
      const resolvedSpec = args.specId
        ? resolveActiveSpec(specs, args.specId)
        : resolveActiveSpec(specs, current.activeSpecId);

      const metaConvId = extractConversationIdFromExtra(extra);
      const resolvedPagePath = args.pagePath ? path.resolve(args.pagePath) : null;
      const incomingPagePaths = [
        ...(resolvedPagePath ? [resolvedPagePath] : []),
        ...(Array.isArray(args.pages) ? args.pages.filter((p) => p?.path).map((p) => path.resolve(p.path)) : []),
      ];

      let explicitConvId = null;
      let conversationSource = 'detected';
      let targetConvId = null;
      let codexScopeMeta = null;

      if (isStandaloneHost) {
        codexScopeMeta = resolveCodexScope({
          explicitId: args.conversationId || metaConvId || null,
          workspaceDir: nextWorkspace,
          pagePaths: incomingPagePaths,
          state: current,
        });
        explicitConvId = codexScopeMeta.scopeId;
        targetConvId = codexScopeMeta.scopeId;
        conversationSource = 'exact';
      } else {
        let fileOwnerConvId = null;
        if (!args.conversationId && !metaConvId && resolvedPagePath) {
          const idx = indexConversations({
            appDataDir,
            excludedRoots: getExcludedRoots(current),
            workspaceDir: nextWorkspace,
            scopeFilter: 'all',
            includeArchived: true,
            maxConversations: 80,
          });
          const owner = idx.allTopLevel.find((c) => c.producedCount > 0 && c.artifacts.some((a) => a.path === resolvedPagePath))
            || idx.allTopLevel.find((c) => c.artifacts.some((a) => a.path === resolvedPagePath));
          if (owner) fileOwnerConvId = owner.conversationId;
        }

        explicitConvId = args.conversationId || metaConvId || fileOwnerConvId || null;
        conversationSource = (args.conversationId || metaConvId || fileOwnerConvId) ? 'exact' : 'detected';
        targetConvId = explicitConvId
          || detectActiveConversationId({ appDataDir, workspaceDir: nextWorkspace })
          || current.lastConversationId;
      }

      let extraPages = [];
      const shouldReplacePages = Boolean(args.replacePages);
      if (Array.isArray(args.pages) && args.pages.length > 0) {
        extraPages = args.pages
          .filter((p) => p && p.path)
          .map((p) => {
            const abs = path.resolve(p.path);
            return {
              path: abs,
              title: p.title || extractHtmlTitle(abs) || path.basename(abs, path.extname(abs)),
            };
          });
        if (resolvedPagePath && !extraPages.some((p) => p.path === resolvedPagePath)) {
          extraPages.unshift({
            path: resolvedPagePath,
            title: extractHtmlTitle(resolvedPagePath) || path.basename(resolvedPagePath, path.extname(resolvedPagePath)),
          });
        }
      } else if (resolvedPagePath && fs.existsSync(resolvedPagePath)) {
        const prevConvSnapshot = targetConvId ? current.conversationStates?.[targetConvId] : null;
        const hasManagedTabSet = Boolean(
          shouldReplacePages
          || (Array.isArray(prevConvSnapshot?.hiddenPages) && prevConvSnapshot.hiddenPages.length > 0)
          || (Array.isArray(prevConvSnapshot?.extraPages) && prevConvSnapshot.extraPages.length > 0),
        );
        extraPages = hasManagedTabSet
          ? [{
              path: resolvedPagePath,
              title: extractHtmlTitle(resolvedPagePath) || path.basename(resolvedPagePath, path.extname(resolvedPagePath)),
            }]
          : discoverPagesInDir(resolvedPagePath, nextWorkspace);
      }

      const explicitlyShown = new Set();
      if (resolvedPagePath) explicitlyShown.add(resolvedPagePath);
      if (Array.isArray(args.pages)) {
        for (const p of args.pages) {
          if (p?.path) explicitlyShown.add(path.resolve(p.path));
        }
      }

      let replacePriorPaths = [];
      if (shouldReplacePages && explicitlyShown.size > 0 && targetConvId) {
        const beforeSnap = await buildCanvasSnapshot({
          surfaceMode: 'conversation',
          conversationId: targetConvId,
          conversationSource,
          workspaceDir: nextWorkspace,
        });
        replacePriorPaths = [
          ...(beforeSnap.pages || []),
          ...(beforeSnap.hiddenPages || []),
        ].map((p) => path.resolve(p.path));
      }

      const hasExplicitArgs = Boolean(
        args.pagePath
        || (Array.isArray(args.pages) && args.pages.length > 0)
        || args.specId
        || args.viewport
        || args.workspaceDir
        || shouldReplacePages
      );

      if (hasExplicitArgs || !targetConvId) {
        store.update((s) => {
          const nextSpecByPage = { ...(s.specIdByPage || {}) };
          const nextVpByPage = { ...(s.viewportByPage || {}) };
          if (resolvedPagePath && args.specId && resolvedSpec) {
            nextSpecByPage[resolvedPagePath] = resolvedSpec.id;
          }
          if (resolvedPagePath && args.viewport) {
            nextVpByPage[resolvedPagePath] = args.viewport;
          }
          if (Array.isArray(args.pages)) {
            for (const p of args.pages) {
              if (p?.path && p?.specId) {
                const itemSpec = resolveActiveSpec(specs, p.specId);
                if (itemSpec) {
                  nextSpecByPage[path.resolve(p.path)] = itemSpec.id;
                }
              }
            }
          }

          const nextBase = {
            ...s,
            workspaceDir: nextWorkspace,
            activeSpecId: resolvedSpec ? resolvedSpec.id : s.activeSpecId,
            specIdByPage: nextSpecByPage,
            viewportByPage: nextVpByPage,
            ...(explicitConvId
              ? (isStandaloneHost ? { lastCodexScopeId: explicitConvId } : { lastConversationId: explicitConvId })
              : {}),
            recentItems: resolvedPagePath ? recordRecentPage(s.recentItems, resolvedPagePath) : s.recentItems,
          };
          if (!targetConvId) return nextBase;

          const prevConv = s.conversationStates[targetConvId] || {};
          const prevHidden = Array.isArray(prevConv.hiddenPages)
            ? prevConv.hiddenPages.map((p) => path.resolve(p))
            : [];

          let mergedExtra;
          let nextHidden;
          let nextActive;

          if (shouldReplacePages && explicitlyShown.size > 0) {
            const replacementList = extraPages.length
              ? extraPages
              : (resolvedPagePath ? [{ path: resolvedPagePath }] : []);
            mergedExtra = mergePageLists([], replacementList);
            const toHide = replacePriorPaths.filter((p) => !explicitlyShown.has(p));
            nextHidden = Array.from(new Set([...prevHidden, ...toHide])).filter((p) => !explicitlyShown.has(p));
            nextActive = resolvedPagePath || mergedExtra[0]?.path || null;
          } else {
            mergedExtra = extraPages.length
              ? mergePageLists(prevConv.extraPages, extraPages)
              : mergePageLists(prevConv.extraPages, resolvedPagePath ? [{ path: resolvedPagePath }] : []);
            nextHidden = explicitlyShown.size > 0
              ? prevHidden.filter((p) => !explicitlyShown.has(p))
              : prevHidden;
            nextActive = resolvedPagePath || prevConv.activePagePath || null;
          }

          return {
            ...nextBase,
            conversationStates: {
              ...s.conversationStates,
              [targetConvId]: {
                ...prevConv,
                ...(codexScopeMeta
                  ? {
                      projectTitle: codexScopeMeta.projectTitle || prevConv.projectTitle,
                      workspaceDir: codexScopeMeta.scopeDir || prevConv.workspaceDir || nextWorkspace,
                      updatedAtMs: Date.now(),
                    }
                  : {}),
                activePagePath: nextActive,
                extraPages: mergedExtra,
                hiddenPages: nextHidden,
                activeSpecId: resolvedSpec ? resolvedSpec.id : (prevConv.activeSpecId || null),
                specPreviewRelPath: (args.pagePath || (shouldReplacePages && explicitlyShown.size > 0))
                  ? null
                  : (prevConv.specPreviewRelPath || null),
                viewport: args.viewport || prevConv.viewport || 'fit',
              },
            },
          };
        });
      } else if (explicitConvId) {
        // Empty `{}` entrypoint launch with exact conv ID: preserve artifacts, clear stale specPreviewRelPath if unset.
        store.update((s) => {
          const prevConv = s.conversationStates[explicitConvId];
          if (!prevConv) {
            return { ...s, lastConversationId: explicitConvId };
          }
          if (!prevConv.activePagePath && prevConv.specPreviewRelPath) {
            return {
              ...s,
              lastConversationId: explicitConvId,
              conversationStates: {
                ...s.conversationStates,
                [explicitConvId]: { ...prevConv, specPreviewRelPath: null },
              },
            };
          }
          return { ...s, lastConversationId: explicitConvId };
        });
      }

      preview.emitReload('tool-open');
      let openedBrowser = false;
      if (isStandaloneHost && !noOpenBrowser && args.openBrowser !== false) {
        openedBrowser = preview.openInBrowser(args.openBrowser === true);
      }
      const snapshot = await buildCanvasSnapshot({
        surfaceMode: 'conversation',
        conversationId: targetConvId,
        conversationSource,
        workspaceDir: nextWorkspace,
      });

      const summaryLines = [
        `Design Studio 画布已更新（${isStandaloneHost ? '当前项目' : '关联对话'}：${snapshot.activeConversationTitle}）。`,
        ...(isStandaloneHost
          ? [`独立浏览器画布地址：${preview.appUrl}${openedBrowser ? '（已自动为你打开浏览器窗口）' : (preview.hasStandaloneClient() ? '（已实时刷新当前画布窗口）' : '')}`]
          : []),
        `当前规范：${snapshot.activeSpec ? `${snapshot.activeSpec.name} (${snapshot.activeSpec.id})` : '未选定'}`,
        `当前页面：${snapshot.activePagePath || '未指定（欢迎页）'}`,
        `多页面数量：${snapshot.pages.length}`,
        `规范体检：${snapshot.tokenCheck.summary}`,
      ];

      return {
        content: [{ type: 'text', text: summaryLines.join('\n') }],
        structuredContent: snapshot,
      };
    },
  );

  // 1B. Global Sidebar Entrypoint Tool (app-only global home lobby)
  registerAppTool(
    server,
    'open_design_studio_home',
    {
      title: 'Design Studio',
      description: '打开 Design Studio 全局首页，浏览全部原型作品、管理设计规范库。',
      inputSchema: {
        workspaceDir: z.string().optional().describe('当前工作区绝对路径'),
      },
      _meta: {
        ui: {
          resourceUri: HOME_APP_URI,
          visibility: ['app'],
        },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'global', title: 'Design Studio' },
          ],
        },
      },
    },
    async (args = {}) => {
      const snapshot = await buildCanvasSnapshot({
        surfaceMode: 'global',
        workspaceDir: args.workspaceDir ? path.resolve(args.workspaceDir) : undefined,
      });
      return {
        content: [{ type: 'text', text: `Design Studio 全局首页已加载（共 ${snapshot.conversations.length} 个原型项目，${snapshot.specs.length} 套设计规范）。` }],
        structuredContent: snapshot,
      };
    },
  );

  // 2. list_design_specs (model)
  server.registerTool(
    'list_design_specs',
    {
      title: '列出可用设计规范',
      description: '列出全局规范库和当前工作区内的所有 Claude Design 设计规范包。',
      inputSchema: {
        workspaceDir: z.string().optional().describe('当前工作区绝对路径'),
      },
      _meta: { ui: { visibility: ['model', 'app'] } },
    },
    async (args = {}, extra) => {
      const state = store.load();
      const workspaceDir = args.workspaceDir ? path.resolve(args.workspaceDir) : state.workspaceDir;
      const { specs } = discoverSpecsForState(state, workspaceDir);
      return {
        content: [{ type: 'text', text: JSON.stringify(summarizeSpecs(specs), null, 2) }],
        structuredContent: {
          specs: summarizeSpecs(specs),
          activeSpecId: state.activeSpecId,
          callerConversationId: extractConversationIdFromExtra(extra),
        },
      };
    },
  );

  // 3. get_active_spec (model)
  server.registerTool(
    'get_active_spec',
    {
      title: '获取当前生效规范',
      description: '获取当前激活的设计规范详情及入口规范文档内容（01-AI入口.md / 00-先看这里.md）。',
      inputSchema: {
        specId: z.string().optional().describe('指定要切换并读取的规范 ID 或名称'),
        workspaceDir: z.string().optional().describe('当前工作区绝对路径'),
      },
      _meta: { ui: { visibility: ['model', 'app'] } },
    },
    async (args = {}) => {
      const state = store.load();
      const workspaceDir = args.workspaceDir ? path.resolve(args.workspaceDir) : state.workspaceDir;
      const { specs } = discoverSpecsForState(state, workspaceDir);
      const active = resolveActiveSpec(specs, args.specId ?? state.activeSpecId);
      if (!active) {
        return {
          content: [{ type: 'text', text: '未发现任何设计规范。请在 Design Studio 首页「设计规范」中添加规范目录，或把规范包放到当前项目目录。' }],
        };
      }

      if (args.specId || args.workspaceDir) {
        store.update((s) => ({
          ...s,
          workspaceDir: workspaceDir || s.workspaceDir,
          activeSpecId: active.id,
        }));
      }

      let entryContent = '';
      if (active.entryFile) {
        const entryPath = path.join(active.dir, active.entryFile);
        if (fs.existsSync(entryPath)) {
          entryContent = fs.readFileSync(entryPath, 'utf8');
        }
      }

      const payload = {
        spec: summarizeSpecs([active])[0],
        entryFilePath: active.entryFile ? path.join(active.dir, active.entryFile) : null,
        readmePath: active.readmeFile ? path.join(active.dir, active.readmeFile) : null,
        entryContent,
      };

      return {
        content: [{
          type: 'text',
          text: [
            `当前规范：${active.name} (${active.id})`,
            `目录：${active.dir}`,
            `入口文档：${payload.entryFilePath || '无'}`,
            `总览文档：${payload.readmePath || '无'}`,
            '',
            '--- 入口规范内容 ---',
            entryContent,
          ].join('\n'),
        }],
        structuredContent: payload,
      };
    },
  );

  // 4. check_design_tokens (model)
  server.registerTool(
    'check_design_tokens',
    {
      title: '规范 Token 体检',
      description: '运行当前设计规范的 check-tokens.js，检查 HTML/CSS 文件是否存在规范外的颜色、字号或 CSS 变量。',
      inputSchema: {
        targetPath: z.string().describe('要检查的文件或目录绝对路径'),
        specId: z.string().optional().describe('指定规范 ID 或名称（默认使用当前激活规范）'),
      },
      _meta: { ui: { visibility: ['model', 'app'] } },
    },
    async (args) => {
      const state = store.load();
      const { specs } = discoverSpecsForState(state, state.workspaceDir);
      const active = resolveActiveSpec(specs, args.specId ?? state.activeSpecId);
      const result = await runTokenCheck(active, path.resolve(args.targetPath));
      return {
        content: [{
          type: 'text',
          text: `${result.summary}\n${result.rawOutput}`.trim(),
        }],
        structuredContent: result,
      };
    },
  );

  // 5. get_design_pins (model + app) — lets AI read full selectors/paths without cluttering user chat bubbles
  server.registerTool(
    'get_design_pins',
    {
      title: '读取画布批注定位详情',
      description: '读取当前对话（或指定页面）在 Design Studio 画布上标注的批注钉子详情，包括页面绝对路径、所属设计规范入口、CSS 选择器、元素文案与 HTML 片段。当用户发来画布批注修改请求时应优先调用此工具精准定位元素。',
      inputSchema: {
        conversationId: z.string().optional().describe('对话 ID（省略时自动读取当前对话）'),
        pagePath: z.string().optional().describe('仅读取指定 HTML 页面的批注（省略时返回当前对话全部页面批注）'),
        status: z.enum(['all', 'open', 'sent']).optional().describe('筛选状态：all（默认，包含待修改与已发送待验收）/ open / sent'),
      },
      _meta: { ui: { visibility: ['model', 'app'] } },
    },
    async (args = {}, extra) => {
      const metaConvId = extractConversationIdFromExtra(extra);
      const snap = await buildCanvasSnapshot({
        surfaceMode: 'conversation',
        conversationId: metaConvId || args.conversationId || undefined,
        conversationSource: (metaConvId || args.conversationId) ? 'exact' : 'detected',
      });
      const filterStatus = args.status || 'all';
      const filterPage = args.pagePath ? path.resolve(args.pagePath) : null;
      const items = (snap.conversationPins || []).filter((p) => {
        if (filterPage && path.resolve(p.pagePath) !== filterPage) return false;
        if (filterStatus !== 'all' && p.status !== filterStatus) return false;
        return true;
      });

      if (!items.length) {
        return {
          content: [{ type: 'text', text: '当前对话画布上暂无待处理的批注钉子。' }],
          structuredContent: { conversationId: snap.activeConversationId, pins: [] },
        };
      }

      const byPage = new Map();
      for (const p of items) {
        if (!byPage.has(p.pagePath)) {
          byPage.set(p.pagePath, {
            pagePath: p.pagePath,
            pageTitle: p.pageTitle,
            specId: p.specId,
            specName: p.specName,
            specEntryPath: p.specEntryPath,
            pins: [],
          });
        }
        byPage.get(p.pagePath).pins.push(p);
      }

      const lines = [`当前对话「${snap.activeConversationTitle}」共有 ${items.length} 条画布批注：`];
      for (const group of byPage.values()) {
        lines.push('');
        lines.push(`## 页面：${group.pageTitle}`);
        lines.push(`- 页面路径：${group.pagePath}`);
        if (group.specName) lines.push(`- 对应规范：${group.specName} (${group.specId || ''})`);
        if (group.specEntryPath) lines.push(`- 规范入口：${group.specEntryPath}`);
        for (const p of group.pins) {
          lines.push(`${p.number}. [${p.status === 'sent' ? '已发待改' : '待修改'}] ${p.text}`);
          if (p.targetLabel) lines.push(`   - 目标元素：${p.targetLabel}`);
          if (p.selector) lines.push(`   - CSS 选择器：\`${p.selector}\``);
          if (p.elementText) lines.push(`   - 当前文案：${p.elementText}`);
          if (p.outerHtmlSnippet) lines.push(`   - HTML 片段：\`${p.outerHtmlSnippet}\``);
        }
      }

      return {
        content: [{ type: 'text', text: lines.join('\n') }],
        structuredContent: {
          conversationId: snap.activeConversationId,
          pages: Array.from(byPage.values()),
          pins: items,
        },
      };
    },
  );

  // 6. manage_design_tabs (model + app) — lets AI list, hide, keep_only, or restore canvas tabs cleanly
  server.registerTool(
    'manage_design_tabs',
    {
      title: '管理画布标签页',
      description: '查看、收起或恢复当前对话在 Design Studio 右侧画布上的页面标签（仅收起隐藏，绝不删除本地 HTML 文件）。当用户要求清理多余旧版/废稿标签、只保留正式页面，或恢复已收起页面时调用。',
      inputSchema: {
        conversationId: z.string().optional().describe('关联的对话 ID（省略时自动关联当前对话）'),
        action: z.enum(['list', 'hide', 'keep_only', 'restore_all']).describe('list=查看当前可见与已收起标签；hide=收起 pagePaths 指定的标签；keep_only=只保留 pagePaths 指定的标签、其余全部收起；restore_all=恢复全部已收起标签'),
        pagePaths: z.array(z.string()).optional().describe('目标 HTML 文件绝对路径列表（action 为 hide 或 keep_only 时必填）'),
      },
      _meta: { ui: { visibility: ['model', 'app'] } },
    },
    async (args, extra) => {
      const metaConvId = extractConversationIdFromExtra(extra);
      const explicitConvId = args.conversationId || metaConvId || null;
      const conversationSource = explicitConvId ? 'exact' : 'detected';

      const before = await buildCanvasSnapshot({
        surfaceMode: 'conversation',
        conversationId: explicitConvId || undefined,
        conversationSource,
      });
      const targetConvId = before.activeConversationId;

      const formatTabResult = (snap, heading) => {
        const vis = (snap.pages || []).map((p) => ({
          path: p.path,
          title: p.title,
          specName: p.specName || '',
          platformKind: p.platformKind || 'pc',
        }));
        const hid = (snap.hiddenPages || []).map((p) => ({
          path: p.path,
          title: p.title,
          specName: p.specName || '',
          platformKind: p.platformKind || 'pc',
        }));
        const lines = [
          `${heading}（关联对话：${snap.activeConversationTitle || targetConvId || '当前对话'}）`,
          `当前可见标签（${vis.length}）：`,
          ...(vis.length
            ? vis.map((p, i) => `${i + 1}. ${p.title} — ${p.path}${p.path === snap.activePagePath ? ' [当前显示]' : ''}`)
            : ['（无）']),
          `已收起标签（${hid.length}）：`,
          ...(hid.length
            ? hid.map((p, i) => `${i + 1}. ${p.title} — ${p.path}`)
            : ['（无）']),
        ];
        return {
          content: [{ type: 'text', text: lines.join('\n') }],
          structuredContent: {
            conversationId: snap.activeConversationId,
            conversationTitle: snap.activeConversationTitle,
            activePagePath: snap.activePagePath,
            visibleCount: vis.length,
            hiddenCount: hid.length,
            visiblePages: vis,
            hiddenPages: hid,
          },
        };
      };

      if (args.action === 'list') {
        return formatTabResult(before, 'Design Studio 画布标签列表');
      }

      if (!targetConvId) {
        return {
          isError: true,
          content: [{ type: 'text', text: '未能定位当前对话，请传入 conversationId 后重试。' }],
        };
      }

      const visiblePaths = (before.pages || []).map((p) => path.resolve(p.path));
      const prevHidden = (before.hiddenPages || []).map((p) => path.resolve(p.path));
      const allKnown = Array.from(new Set([...visiblePaths, ...prevHidden]));
      const curActive = before.activePagePath ? path.resolve(before.activePagePath) : null;

      let nextHidden = [...prevHidden];
      let nextActive = curActive;
      let replaceExtraList = null;

      if (args.action === 'hide') {
        const rawList = Array.isArray(args.pagePaths) ? args.pagePaths.filter(Boolean) : [];
        if (!rawList.length) {
          return { isError: true, content: [{ type: 'text', text: 'action="hide" 时请传入要收起的 pagePaths 列表。' }] };
        }
        const hideSet = new Set(rawList.map((p) => path.resolve(p)));
        nextHidden = Array.from(new Set([...prevHidden, ...hideSet]));
        const remaining = visiblePaths.filter((p) => !hideSet.has(p));
        if (curActive && hideSet.has(curActive)) {
          nextActive = remaining[0] || null;
        }
      } else if (args.action === 'keep_only') {
        const rawList = Array.isArray(args.pagePaths) ? args.pagePaths.filter(Boolean) : [];
        if (!rawList.length) {
          return { isError: true, content: [{ type: 'text', text: 'action="keep_only" 时请传入要保留的 pagePaths 列表。' }] };
        }
        const keepList = Array.from(new Set(rawList.map((p) => path.resolve(p))));
        const keepSet = new Set(keepList);
        nextHidden = allKnown.filter((p) => !keepSet.has(p));
        replaceExtraList = keepList
          .filter((p) => fs.existsSync(p))
          .map((p) => ({
            path: p,
            title: extractHtmlTitle(p) || path.basename(p, path.extname(p)),
          }));
        nextActive = (curActive && keepSet.has(curActive))
          ? curActive
          : (replaceExtraList[0]?.path || keepList[0] || null);
      } else if (args.action === 'restore_all') {
        nextHidden = [];
        nextActive = curActive || prevHidden[0] || visiblePaths[0] || null;
      }

      store.update((s) => {
        const prevConv = s.conversationStates?.[targetConvId] || {};
        const nextConv = {
          ...prevConv,
          hiddenPages: nextHidden,
          activePagePath: nextActive,
          specPreviewRelPath: null,
          ...(replaceExtraList !== null ? { extraPages: mergePageLists([], replaceExtraList) } : {}),
        };
        const syncGlobal = s.globalState?.selectedConversationId === targetConvId;
        return {
          ...s,
          conversationStates: {
            ...(s.conversationStates || {}),
            [targetConvId]: nextConv,
          },
          ...(syncGlobal
            ? {
                globalState: {
                  ...(s.globalState || {}),
                  activePagePath: nextActive,
                  specPreviewRelPath: null,
                },
              }
            : {}),
        };
      });

      preview.emitReload('tool-tabs');
      const after = await buildCanvasSnapshot({
        surfaceMode: 'conversation',
        conversationId: targetConvId,
        conversationSource,
      });

      const actionLabel = {
        hide: '已收起指定画布标签',
        keep_only: '已清理画布，仅保留指定正式标签',
        restore_all: '已恢复全部收起的画布标签',
      }[args.action] || '画布标签已更新';

      return formatTabResult(after, actionLabel);
    },
  );

  // --- App-only tools (hidden from model) ---

  const scopeArgsSchema = {
    surfaceMode: z.enum(['global', 'conversation']).optional(),
    conversationId: z.string().optional(),
    pinnedSource: z.enum(['exact', 'manual', 'detected']).optional(),
    draft: z.boolean().optional(),
  };

  function resolveAppConvContext(args, extra) {
    const metaConvId = extractConversationIdFromExtra(extra);
    if (metaConvId) {
      return { conversationId: metaConvId, conversationSource: 'exact' };
    }
    if (args?.calibration && args?.conversationId) {
      return { conversationId: args.conversationId, conversationSource: 'manual' };
    }
    if (args?.conversationId) {
      const source = args.pinnedSource === 'exact'
        ? 'exact'
        : (args.pinnedSource === 'manual' ? 'manual' : 'detected');
      return { conversationId: args.conversationId, conversationSource: source };
    }
    return { conversationId: undefined, conversationSource: 'detected' };
  }

  server.registerTool(
    'app_get_state',
    {
      title: '获取画布状态',
      inputSchema: {
        ...scopeArgsSchema,
        workspaceDir: z.string().optional(),
        calibration: z.boolean().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args = {}, extra) => {
      if (args.workspaceDir) {
        store.update((s) => ({ ...s, workspaceDir: path.resolve(args.workspaceDir) }));
      }
      const ctx = resolveAppConvContext(args, extra);
      const snapshot = await buildCanvasSnapshot({
        surfaceMode: args.surfaceMode || 'conversation',
        conversationId: ctx.conversationId,
        conversationSource: ctx.conversationSource,
        draft: Boolean(args.draft && !ctx.conversationId),
      });
      return {
        content: [{ type: 'text', text: 'ok' }],
        structuredContent: snapshot,
      };
    },
  );

  server.registerTool(
    'app_select_conversation',
    {
      title: '切换关联对话（仅全局产物库）',
      inputSchema: {
        ...scopeArgsSchema,
        conversationId: z.string(),
        pagePath: z.string().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args, extra) => {
      const surfaceMode = args.surfaceMode || 'conversation';
      if (surfaceMode !== 'global') {
        const metaConvId = extractConversationIdFromExtra(extra);
        const snapshot = await buildCanvasSnapshot({
          surfaceMode: 'conversation',
          conversationId: metaConvId || undefined,
          conversationSource: metaConvId ? 'exact' : 'detected',
        });
        return {
          content: [{ type: 'text', text: '对话模式下已锁定当前对话' }],
          structuredContent: snapshot,
        };
      }
      const resolvedPage = args.pagePath ? path.resolve(args.pagePath) : null;
      store.update((s) => {
        const nextBase = {
          ...s,
          ...(isStandaloneHost && args.conversationId ? { lastCodexScopeId: args.conversationId } : {}),
          globalState: {
            ...s.globalState,
            selectedConversationId: args.conversationId,
            activePagePath: resolvedPage,
            specPreviewRelPath: null,
          },
          recentItems: resolvedPage ? recordRecentPage(s.recentItems, resolvedPage) : s.recentItems,
        };
        if (isStandaloneHost && args.conversationId && resolvedPage) {
          const prevConv = s.conversationStates?.[args.conversationId] || {};
          return {
            ...nextBase,
            conversationStates: {
              ...(s.conversationStates || {}),
              [args.conversationId]: {
                ...prevConv,
                activePagePath: resolvedPage,
                specPreviewRelPath: null,
                updatedAtMs: Date.now(),
              },
            },
          };
        }
        return nextBase;
      });
      preview.emitReload('conversation-changed');
      const snapshot = await buildCanvasSnapshot({
        surfaceMode: isStandaloneHost ? 'conversation' : 'global',
        conversationId: args.conversationId,
        conversationSource: 'exact',
      });
      return {
        content: [{ type: 'text', text: 'ok' }],
        structuredContent: snapshot,
      };
    },
  );

  server.registerTool(
    'app_set_global_filters',
    {
      title: '设置全局产物库筛选条件',
      inputSchema: {
        scopeFilter: z.enum(['project', 'all']).optional(),
        includeArchived: z.boolean().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args = {}) => {
      store.update((s) => ({
        ...s,
        globalState: {
          ...s.globalState,
          globalScopeFilter: args.scopeFilter ?? s.globalState.globalScopeFilter ?? 'project',
          globalIncludeArchived: args.includeArchived ?? s.globalState.globalIncludeArchived ?? false,
        },
      }));
      const snapshot = await buildCanvasSnapshot({ surfaceMode: 'global' });
      return {
        content: [{ type: 'text', text: 'ok' }],
        structuredContent: snapshot,
      };
    },
  );

  server.registerTool(
    'app_select_spec',
    {
      title: '切换规范',
      inputSchema: {
        ...scopeArgsSchema,
        specId: z.string(),
        pagePath: z.string().optional(),
        applyTo: z.enum(['page', 'global', 'spec-preview']).optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args, extra) => {
      const surfaceMode = args.surfaceMode || 'conversation';
      const ctx = resolveAppConvContext(args, extra);
      const applyTo = args.applyTo || (args.pagePath ? 'page' : 'global');

      store.update((s) => {
        if (applyTo === 'page' && args.pagePath) {
          const absPage = path.resolve(args.pagePath);
          const nextSpecByPage = { ...(s.specIdByPage || {}) };
          const nextVpByPage = { ...(s.viewportByPage || {}) };
          if (args.specId === '__auto__') {
            delete nextSpecByPage[absPage];
          } else {
            nextSpecByPage[absPage] = args.specId;
          }
          delete nextVpByPage[absPage];
          return {
            ...s,
            specIdByPage: nextSpecByPage,
            viewportByPage: nextVpByPage,
          };
        }
        if (applyTo === 'spec-preview') {
          return mutateScope(s, { surfaceMode, conversationId: ctx.conversationId }, (scope) => ({
            ...scope,
            activeSpecId: args.specId,
            viewport: 'fit',
          }));
        }
        const nextBase = {
          ...s,
          activeSpecId: args.specId,
        };
        return mutateScope(nextBase, { surfaceMode, conversationId: ctx.conversationId }, (scope) => ({
          ...scope,
          activeSpecId: args.specId,
          viewport: 'fit',
        }));
      });

      preview.emitReload('spec-changed');
      const snapshot = await buildCanvasSnapshot({
        surfaceMode,
        conversationId: ctx.conversationId,
        conversationSource: ctx.conversationSource,
      });
      return {
        content: [{ type: 'text', text: 'ok' }],
        structuredContent: snapshot,
      };
    },
  );

  server.registerTool(
    'app_select_page',
    {
      title: '切换页面或规范原稿',
      inputSchema: {
        ...scopeArgsSchema,
        pagePath: z.string().optional(),
        specPreviewRelPath: z.string().nullable().optional(),
        specId: z.string().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args = {}, extra) => {
      const surfaceMode = args.surfaceMode || 'conversation';
      const ctx = resolveAppConvContext(args, extra);
      if (args.draft && !ctx.conversationId) {
        draftState = {
          ...draftState,
          specPreviewRelPath: args.specPreviewRelPath === undefined ? null : args.specPreviewRelPath,
          ...(args.specPreviewRelPath && args.specId ? { activeSpecId: args.specId } : {}),
        };
        const snapshot = await buildCanvasSnapshot({
          surfaceMode: 'conversation',
          draft: true,
        });
        return {
          content: [{ type: 'text', text: 'ok' }],
          structuredContent: snapshot,
        };
      }
      const resolvedPage = args.pagePath ? path.resolve(args.pagePath) : undefined;
      store.update((s) => {
        const next = mutateScope(s, { surfaceMode, conversationId: ctx.conversationId }, (scope) => ({
          ...scope,
          activePagePath: resolvedPage ?? scope.activePagePath,
          specPreviewRelPath: args.specPreviewRelPath === undefined ? null : args.specPreviewRelPath,
          ...(args.specPreviewRelPath && args.specId ? { activeSpecId: args.specId } : {}),
        }));
        return {
          ...next,
          recentItems: resolvedPage ? recordRecentPage(next.recentItems, resolvedPage) : next.recentItems,
        };
      });
      const snapshot = await buildCanvasSnapshot({
        surfaceMode,
        conversationId: ctx.conversationId,
        conversationSource: ctx.conversationSource,
      });
      return {
        content: [{ type: 'text', text: 'ok' }],
        structuredContent: snapshot,
      };
    },
  );

  server.registerTool(
    'app_manage_tabs',
    {
      title: '收起或恢复画布标签页',
      inputSchema: {
        ...scopeArgsSchema,
        action: z.enum(['hide_one', 'hide_others', 'restore_one', 'restore_all']),
        pagePath: z.string().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args, extra) => {
      const surfaceMode = args.surfaceMode || 'conversation';
      const ctx = resolveAppConvContext(args, extra);
      const before = await buildCanvasSnapshot({
        surfaceMode,
        conversationId: ctx.conversationId,
        conversationSource: ctx.conversationSource,
      });

      const targetConvId = before.activeConversationId || null;
      const visiblePaths = (before.pages || []).map((p) => path.resolve(p.path));
      const prevHidden = (before.hiddenPages || []).map((p) => path.resolve(p.path));
      const target = args.pagePath ? path.resolve(args.pagePath) : null;
      const curActive = before.activePagePath ? path.resolve(before.activePagePath) : null;

      let nextHidden = [...prevHidden];
      let nextActive = curActive;
      let clearSpecPreview = false;

      if (args.action === 'hide_one' && target) {
        if (!nextHidden.includes(target)) {
          nextHidden.push(target);
        }
        if (curActive === target) {
          const idx = visiblePaths.indexOf(target);
          nextActive = visiblePaths[idx + 1] || visiblePaths[idx - 1] || null;
        }
      } else if (args.action === 'hide_others' && target) {
        const others = visiblePaths.filter((p) => p !== target);
        nextHidden = Array.from(new Set([...prevHidden.filter((p) => p !== target), ...others]));
        nextActive = target;
        clearSpecPreview = true;
      } else if (args.action === 'restore_one' && target) {
        nextHidden = prevHidden.filter((p) => p !== target);
        nextActive = target;
        clearSpecPreview = true;
      } else if (args.action === 'restore_all') {
        nextHidden = [];
        nextActive = curActive || prevHidden[0] || visiblePaths[0] || null;
        clearSpecPreview = true;
      }

      store.update((s) => {
        if (targetConvId) {
          const prevConv = s.conversationStates?.[targetConvId] || {};
          const nextConv = {
            ...prevConv,
            hiddenPages: nextHidden,
            activePagePath: nextActive,
            ...(clearSpecPreview ? { specPreviewRelPath: null } : {}),
          };
          return {
            ...s,
            conversationStates: {
              ...(s.conversationStates || {}),
              [targetConvId]: nextConv,
            },
            ...(surfaceMode === 'global'
              ? {
                  globalState: {
                    ...(s.globalState || {}),
                    selectedConversationId: targetConvId,
                    activePagePath: nextActive,
                    ...(clearSpecPreview ? { specPreviewRelPath: null } : {}),
                  },
                }
              : {}),
          };
        }
        return {
          ...s,
          globalState: {
            ...(s.globalState || {}),
            hiddenPages: nextHidden,
            activePagePath: nextActive,
            ...(clearSpecPreview ? { specPreviewRelPath: null } : {}),
          },
        };
      });

      const after = await buildCanvasSnapshot({
        surfaceMode,
        conversationId: targetConvId || ctx.conversationId,
        conversationSource: ctx.conversationSource,
      });
      return {
        content: [{ type: 'text', text: 'ok' }],
        structuredContent: after,
      };
    },
  );

  server.registerTool(
    'app_save_pins',
    {
      title: '保存批注钉子',
      inputSchema: {
        ...scopeArgsSchema,
        pagePath: z.string(),
        pins: z.array(z.object({
          id: z.string(),
          number: z.number(),
          text: z.string(),
          selector: z.string(),
          status: z.enum(['open', 'sent']).optional(),
          tag: z.string().optional(),
          targetLabel: z.string().optional(),
          elementText: z.string().optional(),
          outerHtmlSnippet: z.string().optional(),
          relX: z.number().optional(),
          relY: z.number().optional(),
          elRatioX: z.number().optional(),
          elRatioY: z.number().optional(),
          createdAt: z.number().optional(),
        })),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args, extra) => {
      const ctx = resolveAppConvContext(args, extra);
      const absPage = path.resolve(args.pagePath);
      const normalized = args.pins.map((p, idx) => ({
        ...p,
        number: idx + 1,
        status: p.status === 'sent' ? 'sent' : 'open',
      }));
      store.update((s) => ({
        ...s,
        pinsByPage: {
          ...s.pinsByPage,
          [absPage]: normalized,
        },
      }));
      const snapshot = await buildCanvasSnapshot({
        surfaceMode: args.surfaceMode || 'conversation',
        conversationId: ctx.conversationId,
        conversationSource: ctx.conversationSource,
      });
      return {
        content: [{ type: 'text', text: 'ok' }],
        structuredContent: snapshot,
      };
    },
  );

  server.registerTool(
    'app_update_conversation_pins',
    {
      title: '批量更新当前对话批注状态',
      inputSchema: {
        ...scopeArgsSchema,
        action: z.enum(['mark_all_open_sent', 'resolve_sent', 'clear_open', 'delete_one', 'reopen_one']),
        pagePaths: z.array(z.string()).optional(),
        pagePath: z.string().optional(),
        pinId: z.string().optional(),
        text: z.string().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args, extra) => {
      const ctx = resolveAppConvContext(args, extra);
      const targetPages = Array.isArray(args.pagePaths)
        ? args.pagePaths.map((p) => path.resolve(p))
        : (args.pagePath ? [path.resolve(args.pagePath)] : []);

      store.update((s) => {
        const nextByPage = { ...(s.pinsByPage || {}) };
        const renumber = (arr) => arr.map((p, i) => ({ ...p, number: i + 1 }));

        if (args.action === 'mark_all_open_sent') {
          for (const pp of targetPages) {
            const list = Array.isArray(nextByPage[pp]) ? nextByPage[pp] : [];
            if (list.length) {
              nextByPage[pp] = list.map((p) => ({ ...p, status: 'sent' }));
            }
          }
        } else if (args.action === 'resolve_sent') {
          for (const pp of targetPages) {
            const list = Array.isArray(nextByPage[pp]) ? nextByPage[pp] : [];
            nextByPage[pp] = renumber(list.filter((p) => p.status !== 'sent'));
          }
        } else if (args.action === 'clear_open') {
          for (const pp of targetPages) {
            const list = Array.isArray(nextByPage[pp]) ? nextByPage[pp] : [];
            nextByPage[pp] = renumber(list.filter((p) => p.status === 'sent'));
          }
        } else if (args.action === 'delete_one' && args.pagePath && args.pinId) {
          const pp = path.resolve(args.pagePath);
          const list = Array.isArray(nextByPage[pp]) ? nextByPage[pp] : [];
          nextByPage[pp] = renumber(list.filter((p) => p.id !== args.pinId));
        } else if (args.action === 'reopen_one' && args.pagePath && args.pinId) {
          const pp = path.resolve(args.pagePath);
          const list = Array.isArray(nextByPage[pp]) ? nextByPage[pp] : [];
          nextByPage[pp] = list.map((p) => (
            p.id === args.pinId
              ? { ...p, status: 'open', ...(typeof args.text === 'string' && args.text.trim() ? { text: args.text.trim() } : {}) }
              : p
          ));
        }

        return {
          ...s,
          pinsByPage: nextByPage,
        };
      });

      const snapshot = await buildCanvasSnapshot({
        surfaceMode: args.surfaceMode || 'conversation',
        conversationId: ctx.conversationId,
        conversationSource: ctx.conversationSource,
      });
      return {
        content: [{ type: 'text', text: 'ok' }],
        structuredContent: snapshot,
      };
    },
  );

  server.registerTool(
    'app_run_token_check',
    {
      title: '重新运行规范检查',
      inputSchema: {
        ...scopeArgsSchema,
        pagePath: z.string().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args = {}, extra) => {
      const surfaceMode = args.surfaceMode || 'conversation';
      const ctx = resolveAppConvContext(args, extra);
      if (args.pagePath) {
        store.update((s) => mutateScope(s, { surfaceMode, conversationId: ctx.conversationId }, (scope) => ({
          ...scope,
          activePagePath: path.resolve(args.pagePath),
        })));
      }
      const snapshot = await buildCanvasSnapshot({
        surfaceMode,
        conversationId: ctx.conversationId,
        conversationSource: ctx.conversationSource,
      });
      return {
        content: [{ type: 'text', text: snapshot.tokenCheck.summary }],
        structuredContent: snapshot,
      };
    },
  );

  server.registerTool(
    'app_set_viewport',
    {
      title: '设置视口尺寸',
      inputSchema: {
        ...scopeArgsSchema,
        viewport: z.string(),
        pagePath: z.string().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args, extra) => {
      const surfaceMode = args.surfaceMode || 'conversation';
      const ctx = resolveAppConvContext(args, extra);
      if (args.draft && !ctx.conversationId) {
        draftState = {
          ...draftState,
          viewport: args.viewport,
        };
        const snapshot = await buildCanvasSnapshot({
          surfaceMode: 'conversation',
          draft: true,
        });
        return {
          content: [{ type: 'text', text: 'ok' }],
          structuredContent: snapshot,
        };
      }
      store.update((s) => {
        const next = mutateScope(s, { surfaceMode, conversationId: ctx.conversationId }, (scope) => ({
          ...scope,
          viewport: args.viewport,
        }));
        const targetPage = args.pagePath
          ? path.resolve(args.pagePath)
          : (surfaceMode === 'global'
              ? (!next.globalState?.specPreviewRelPath && next.globalState?.activePagePath ? path.resolve(next.globalState.activePagePath) : null)
              : (ctx.conversationId && !next.conversationStates?.[ctx.conversationId]?.specPreviewRelPath && next.conversationStates?.[ctx.conversationId]?.activePagePath
                  ? path.resolve(next.conversationStates[ctx.conversationId].activePagePath)
                  : null));
        if (!targetPage) return next;
        return {
          ...next,
          viewportByPage: {
            ...(next.viewportByPage || {}),
            [targetPage]: args.viewport,
          },
        };
      });
      const snapshot = await buildCanvasSnapshot({
        surfaceMode,
        conversationId: ctx.conversationId,
        conversationSource: ctx.conversationSource,
      });
      return {
        content: [{ type: 'text', text: 'ok' }],
        structuredContent: snapshot,
      };
    },
  );

  server.registerTool(
    'app_browse_dir',
    {
      title: '浏览本地文件夹',
      inputSchema: {
        dirPath: z.string().optional(),
        query: z.string().optional(),
        dirsOnly: z.boolean().optional(),
        detectSpecs: z.boolean().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args = {}) => {
      const state = store.load();
      try {
        const result = browseDirectory(args.dirPath, args.query || '', state.workspaceDir, {
          dirsOnly: Boolean(args.dirsOnly),
          detectSpecs: Boolean(args.detectSpecs),
        });
        return {
          content: [{ type: 'text', text: result.currentDir }],
          structuredContent: result,
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: err.message }],
        };
      }
    },
  );

  server.registerTool(
    'app_pick_folder',
    {
      title: '通过系统文件选择器挑选规范目录',
      inputSchema: {
        prompt: z.string().optional(),
        defaultDir: z.string().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args = {}) => {
      const homeDir = path.resolve(os.homedir());
      const docsDir = path.join(homeDir, 'Documents');
      let startDir = fs.existsSync(docsDir) ? docsDir : homeDir;
      if (args.defaultDir) {
        const cand = path.resolve(String(args.defaultDir));
        if ((cand === homeDir || cand.startsWith(homeDir + path.sep)) && fs.existsSync(cand) && fs.statSync(cand).isDirectory()) {
          startDir = cand;
        }
      }
      const promptText = String(args.prompt || '请选择设计规范所在的文件夹（总目录或单套规范均可）');

      if (process.platform === 'darwin') {
        const appleScript = [
          'on run argv',
          '  set promptText to item 1 of argv',
          '  set defaultPath to item 2 of argv',
          '  activate',
          '  return POSIX path of (choose folder with prompt promptText default location (POSIX file defaultPath))',
          'end run',
        ].join('\n');
        return new Promise((resolve) => {
          execFile('osascript', ['-e', appleScript, promptText, startDir], { timeout: 120000 }, (err, stdout, stderr) => {
            if (err) {
              const msg = `${stderr || ''} ${err.message || ''}`;
              if (msg.includes('-128') || /cancel/i.test(msg)) {
                resolve({
                  content: [{ type: 'text', text: 'cancelled' }],
                  structuredContent: { supported: true, cancelled: true, path: null },
                });
              } else {
                resolve({
                  content: [{ type: 'text', text: 'unavailable' }],
                  structuredContent: { supported: false, cancelled: false, path: null, reason: err.message },
                });
              }
              return;
            }
            const picked = path.resolve(String(stdout || '').trim());
            const specInfo = inspectSpecRootDir(picked);
            resolve({
              content: [{ type: 'text', text: picked }],
              structuredContent: {
                supported: true,
                cancelled: false,
                path: picked,
                specCount: specInfo.specCount,
                isSelfSpec: specInfo.isSelfSpec,
                specNames: specInfo.specNames,
              },
            });
          });
        });
      }

      if (process.platform === 'win32') {
        const psScript = [
          'Add-Type -AssemblyName System.Windows.Forms',
          '$f = New-Object System.Windows.Forms.FolderBrowserDialog',
          `$f.Description = '${promptText.replace(/'/g, "''")}'`,
          `$f.SelectedPath = '${startDir.replace(/'/g, "''")}'`,
          'if ($f.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output $f.SelectedPath }',
        ].join('; ');
        return new Promise((resolve) => {
          execFile('powershell', ['-NoProfile', '-STA', '-Command', psScript], { timeout: 120000 }, (err, stdout) => {
            if (err) {
              resolve({
                content: [{ type: 'text', text: 'unavailable' }],
                structuredContent: { supported: false, cancelled: false, path: null, reason: err.message },
              });
              return;
            }
            const raw = String(stdout || '').trim();
            if (!raw) {
              resolve({
                content: [{ type: 'text', text: 'cancelled' }],
                structuredContent: { supported: true, cancelled: true, path: null },
              });
              return;
            }
            const picked = path.resolve(raw);
            const specInfo = inspectSpecRootDir(picked);
            resolve({
              content: [{ type: 'text', text: picked }],
              structuredContent: {
                supported: true,
                cancelled: false,
                path: picked,
                specCount: specInfo.specCount,
                isSelfSpec: specInfo.isSelfSpec,
                specNames: specInfo.specNames,
              },
            });
          });
        });
      }

      return {
        content: [{ type: 'text', text: 'unsupported' }],
        structuredContent: { supported: false, cancelled: false, path: null },
      };
    },
  );

  server.registerTool(
    'app_add_spec_root',
    {
      title: '添加规范目录',
      inputSchema: {
        ...scopeArgsSchema,
        dirPath: z.string(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args, extra) => {
      const ctx = resolveAppConvContext(args, extra);
      const homeDir = path.resolve(os.homedir());
      const cleaned = String(args.dirPath || '').trim().replace(/^['"]|['"]$/g, '');
      const expanded = cleaned.startsWith('~/') ? path.join(homeDir, cleaned.slice(2)) : cleaned;
      if (!expanded) {
        return { isError: true, content: [{ type: 'text', text: '请选择或输入规范文件夹路径' }] };
      }
      const resolved = path.resolve(expanded);
      if (resolved !== homeDir && !resolved.startsWith(homeDir + path.sep)) {
        return { isError: true, content: [{ type: 'text', text: '仅支持添加用户主目录内的规范文件夹' }] };
      }
      if (!fs.existsSync(resolved) || !fs.statSync(resolved).isDirectory()) {
        return { isError: true, content: [{ type: 'text', text: `找不到文件夹：${resolved}` }] };
      }

      const specInfo = inspectSpecRootDir(resolved);
      store.update((s) => {
        const existing = (s.globalSpecRoots || []).map((p) => path.resolve(p));
        if (!existing.includes(resolved)) {
          existing.push(resolved);
        }
        return { ...s, globalSpecRoots: existing };
      });
      const snapshot = await buildCanvasSnapshot({
        surfaceMode: args.surfaceMode || 'global',
        conversationId: ctx.conversationId,
        conversationSource: ctx.conversationSource,
      });
      return {
        content: [{ type: 'text', text: `已添加规范目录：${resolved}` }],
        structuredContent: {
          ...snapshot,
          lastAddedSpecRoot: {
            path: resolved,
            specCount: specInfo.specCount,
            specNames: specInfo.specNames,
          },
        },
      };
    },
  );

  server.registerTool(
    'app_remove_spec_root',
    {
      title: '移除规范目录',
      inputSchema: {
        ...scopeArgsSchema,
        dirPath: z.string(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args, extra) => {
      const ctx = resolveAppConvContext(args, extra);
      const target = path.resolve(String(args.dirPath || ''));
      store.update((s) => ({
        ...s,
        globalSpecRoots: (s.globalSpecRoots || []).filter((p) => path.resolve(p) !== target),
      }));
      const snapshot = await buildCanvasSnapshot({
        surfaceMode: args.surfaceMode || 'global',
        conversationId: ctx.conversationId,
        conversationSource: ctx.conversationSource,
      });
      return {
        content: [{ type: 'text', text: `已移除规范目录：${target}` }],
        structuredContent: snapshot,
      };
    },
  );

  server.registerTool(
    'app_add_remote_spec_source',
    {
      title: '订阅在线规范库',
      inputSchema: {
        ...scopeArgsSchema,
        repoUrl: z.string(),
        branch: z.string().optional(),
        subpath: z.string().optional(),
        token: z.string().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args, extra) => {
      const ctx = resolveAppConvContext(args, extra);
      try {
        const parsed = parseGithubRepoInput(args.repoUrl, {
          branch: args.branch || undefined,
          subpath: args.subpath || undefined,
        });
        const pat = args.token && args.token.trim() ? args.token.trim() : '';
        const detected = await detectGithubSubpathAndBranch(parsed, pat || null);
        const baseSource = {
          id: parsed.id,
          provider: parsed.provider,
          owner: parsed.owner,
          repo: parsed.repo,
          branch: detected.branch || parsed.branch || 'main',
          subpath: detected.subpath ?? parsed.subpath ?? '',
          url: parsed.url,
          cloneUrl: parsed.cloneUrl,
          label: parsed.label,
          authMode: pat ? 'pat' : 'auto',
          token: pat,
        };

        const syncMeta = await syncRemoteSpecSource(baseSource, remoteSpecCacheRoot);
        const fullSource = { ...baseSource, ...syncMeta };
        const syncedRoot = getSyncedSpecRootPath(fullSource);
        const specInfo = inspectSpecRootDir(syncedRoot);

        if (specInfo.specCount === 0) {
          removeRemoteSpecCache(fullSource);
          return {
            isError: true,
            content: [{
              type: 'text',
              text: `已连上仓库，但在「${fullSource.subpath || '根目录'}」里未识别到设计规范（需包含 01-AI入口.md、tokens.json 或 manifest.json）。可在高级选项里指定规范所在的子目录路径。`,
            }],
          };
        }

        store.update((s) => {
          const prev = Array.isArray(s.remoteSpecSources) ? s.remoteSpecSources : [];
          const others = prev.filter((item) => item.id !== fullSource.id);
          return {
            ...s,
            remoteSpecSources: [fullSource, ...others],
          };
        });

        preview.emitReload('remote-spec-synced');
        const snapshot = await buildCanvasSnapshot({
          surfaceMode: args.surfaceMode || 'global',
          conversationId: ctx.conversationId,
          conversationSource: ctx.conversationSource,
        });

        return {
          content: [{ type: 'text', text: `已订阅在线规范库：${fullSource.label}` }],
          structuredContent: {
            ...snapshot,
            lastAddedRemoteSpec: {
              id: fullSource.id,
              label: fullSource.label,
              subpath: fullSource.subpath,
              specCount: specInfo.specCount,
              specNames: specInfo.specNames,
              suppressedCount: (snapshot.suppressedLocalSpecs || []).length,
            },
          },
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: err.message || '连接在线规范库失败' }],
        };
      }
    },
  );

  server.registerTool(
    'app_check_remote_specs',
    {
      title: '检查在线规范库更新',
      inputSchema: {
        ...scopeArgsSchema,
        sourceId: z.string().optional(),
        silent: z.boolean().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args = {}, extra) => {
      const ctx = resolveAppConvContext(args, extra);
      const current = store.load();
      const sources = Array.isArray(current.remoteSpecSources) ? current.remoteSpecSources : [];
      const targets = args.sourceId ? sources.filter((s) => s.id === args.sourceId) : sources;

      const updatedById = new Map();
      for (const src of targets) {
        try {
          const check = await checkRemoteSpecSource(src);
          updatedById.set(src.id, {
            ...src,
            lastCheckedAt: check.checkedAt,
            ...(check.ok
              ? {
                  latestRemoteSha: check.latestRemoteSha,
                  latestRemoteDate: check.latestRemoteDate,
                  latestRemoteMessage: check.latestRemoteMessage,
                  pendingCommits: check.pendingCommits || [],
                  hasUpdate: check.hasUpdate,
                  lastError: null,
                }
              : {
                  lastError: check.lastError || '检查更新失败',
                }),
          });
        } catch (err) {
          updatedById.set(src.id, {
            ...src,
            lastCheckedAt: Date.now(),
            lastError: err.message || '检查更新失败',
          });
        }
      }

      if (updatedById.size > 0) {
        store.update((s) => ({
          ...s,
          remoteSpecSources: (s.remoteSpecSources || []).map((item) => updatedById.get(item.id) || item),
        }));
      }

      const snapshot = await buildCanvasSnapshot({
        surfaceMode: args.surfaceMode || 'global',
        conversationId: ctx.conversationId,
        conversationSource: ctx.conversationSource,
        draft: Boolean(args.draft && !ctx.conversationId),
      });
      return {
        content: [{ type: 'text', text: snapshot.hasRemoteSpecUpdates ? '发现设计规范更新' : '已是最新' }],
        structuredContent: snapshot,
      };
    },
  );

  server.registerTool(
    'app_sync_remote_spec',
    {
      title: '同步最新在线设计规范',
      inputSchema: {
        ...scopeArgsSchema,
        sourceId: z.string().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args = {}, extra) => {
      const ctx = resolveAppConvContext(args, extra);
      const current = store.load();
      const { specs: beforeSpecs } = discoverSpecsForState(current, current.workspaceDir);
      const beforeVersions = new Map(beforeSpecs.map((s) => [s.id, s.specVersion || '']));

      const sources = Array.isArray(current.remoteSpecSources) ? current.remoteSpecSources : [];
      const targets = args.sourceId ? sources.filter((s) => s.id === args.sourceId) : sources;
      if (!targets.length) {
        return { isError: true, content: [{ type: 'text', text: '暂未订阅任何在线规范库' }] };
      }

      const updatedById = new Map();
      const errors = [];
      for (const src of targets) {
        try {
          const syncMeta = await syncRemoteSpecSource(src, remoteSpecCacheRoot);
          updatedById.set(src.id, { ...src, ...syncMeta });
        } catch (err) {
          errors.push(`${src.label}: ${err.message}`);
          updatedById.set(src.id, {
            ...src,
            lastCheckedAt: Date.now(),
            lastError: err.message || '同步失败',
          });
        }
      }

      store.update((s) => ({
        ...s,
        remoteSpecSources: (s.remoteSpecSources || []).map((item) => updatedById.get(item.id) || item),
      }));

      if (errors.length === targets.length) {
        return { isError: true, content: [{ type: 'text', text: errors.join('\n') }] };
      }

      preview.emitReload('remote-spec-synced');
      const snapshot = await buildCanvasSnapshot({
        surfaceMode: args.surfaceMode || 'global',
        conversationId: ctx.conversationId,
        conversationSource: ctx.conversationSource,
        draft: Boolean(args.draft && !ctx.conversationId),
      });

      const upgraded = [];
      for (const s of snapshot.specs || []) {
        if (s.sourceType !== 'remote') continue;
        const oldVer = beforeVersions.get(s.id) || '';
        const newVer = s.specVersion || '';
        if (newVer && newVer !== oldVer) {
          upgraded.push({ name: s.name, from: oldVer, to: newVer });
        }
      }

      return {
        content: [{ type: 'text', text: '在线设计规范已同步到最新' }],
        structuredContent: {
          ...snapshot,
          syncSummary: {
            syncedCount: targets.length - errors.length,
            errors,
            upgraded,
          },
        },
      };
    },
  );

  server.registerTool(
    'app_remove_remote_spec_source',
    {
      title: '取消订阅在线规范库',
      inputSchema: {
        ...scopeArgsSchema,
        sourceId: z.string(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args, extra) => {
      const ctx = resolveAppConvContext(args, extra);
      const current = store.load();
      const target = (current.remoteSpecSources || []).find((s) => s.id === args.sourceId);
      if (target) {
        removeRemoteSpecCache(target);
      }
      store.update((s) => ({
        ...s,
        remoteSpecSources: (s.remoteSpecSources || []).filter((item) => item.id !== args.sourceId),
      }));
      preview.emitReload('remote-spec-removed');
      const snapshot = await buildCanvasSnapshot({
        surfaceMode: args.surfaceMode || 'global',
        conversationId: ctx.conversationId,
        conversationSource: ctx.conversationSource,
      });
      return {
        content: [{ type: 'text', text: '已移除在线规范库订阅' }],
        structuredContent: snapshot,
      };
    },
  );

  server.registerTool(
    'app_set_spec_preferences',
    {
      title: '更新规范偏好设置',
      inputSchema: {
        ...scopeArgsSchema,
        suppressDuplicateLocal: z.boolean(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args, extra) => {
      const ctx = resolveAppConvContext(args, extra);
      store.update((s) => ({
        ...s,
        suppressDuplicateLocal: Boolean(args.suppressDuplicateLocal),
      }));
      const snapshot = await buildCanvasSnapshot({
        surfaceMode: args.surfaceMode || 'global',
        conversationId: ctx.conversationId,
        conversationSource: ctx.conversationSource,
      });
      return {
        content: [{ type: 'text', text: 'ok' }],
        structuredContent: snapshot,
      };
    },
  );

  server.registerTool(
    'app_get_spec_changelog',
    {
      title: '读取设计规范更新记录',
      inputSchema: {
        specId: z.string(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args) => {
      const state = store.load();
      const { specs } = discoverSpecsForState(state, state.workspaceDir);
      const found = resolveActiveSpec(specs, args.specId);
      if (!found) {
        return { isError: true, content: [{ type: 'text', text: '找不到对应的设计规范' }] };
      }
      return {
        content: [{ type: 'text', text: `${found.name} ${found.specVersion || ''}`.trim() }],
        structuredContent: {
          specId: found.id,
          name: found.name,
          specVersion: found.specVersion || null,
          specUpdatedDate: found.specUpdatedDate || '',
          sourceType: found.sourceType || 'local',
          remoteLabel: found.remoteLabel || '',
          changelog: found.changelog || [],
        },
      };
    },
  );

  server.registerTool(
    'app_check_plugin_update',
    {
      title: '检查插件更新（支持默认静默自动更新）',
      inputSchema: {
        ...scopeArgsSchema,
        silent: z.boolean().optional(),
        autoInstall: z.boolean().optional(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args = {}, extra) => {
      const ctx = resolveAppConvContext(args, extra);
      const current = store.load();
      const diskMeta = loadPluginMeta(store.statePath, activePluginRoot);
      const effectiveCurVer = compareSemver(diskMeta.version, runningVersion) > 0
        ? diskMeta.version
        : runningVersion;

      const check = await checkPluginUpdate({
        pluginRoot: activePluginRoot,
        currentVersion: effectiveCurVer,
        releaseFeedUrl: customUpdateFeedUrl,
      });

      let autoInstalled = false;
      let installResult = null;

      if (check.ok && check.hasUpdate) {
        const shouldAuto = args.autoInstall !== false && current.autoUpdateEnabled !== false;
        if (shouldAuto) {
          installResult = await installPluginUpdate({
            pluginRoot: activePluginRoot,
            updatesWorkDir,
            checkResult: { ...check, currentVersion: runningVersion },
          });
          if (installResult.ok) {
            autoInstalled = true;
            store.update((s) => ({
              ...s,
              pluginUpdateState: {
                checkedAt: check.checkedAt,
                latestVersion: installResult.appliedVersion,
                appliedVersion: installResult.appliedVersion,
                previousVersion: runningVersion,
                appliedAt: installResult.appliedAt,
                releaseTitle: check.releaseTitle,
                releaseNotes: check.releaseNotes,
                releaseDate: check.releaseDate,
                releaseUrl: check.releaseUrl,
                downloadUrl: null,
                error: null,
              },
            }));
            if (!customUpdateFeedUrl) {
              scheduleSelfRefresh(hostMode);
            }
          } else {
            store.update((s) => ({
              ...s,
              pluginUpdateState: {
                ...(s.pluginUpdateState || {}),
                checkedAt: check.checkedAt,
                latestVersion: check.latestVersion,
                releaseTitle: check.releaseTitle,
                releaseNotes: check.releaseNotes,
                releaseDate: check.releaseDate,
                releaseUrl: check.releaseUrl,
                downloadUrl: check.downloadUrl,
                checksumUrl: check.checksumUrl,
                expectedSha256: check.expectedSha256,
                error: installResult.error,
              },
            }));
          }
        } else {
          store.update((s) => ({
            ...s,
            pluginUpdateState: {
              ...(s.pluginUpdateState || {}),
              checkedAt: check.checkedAt,
              latestVersion: check.latestVersion,
              releaseTitle: check.releaseTitle,
              releaseNotes: check.releaseNotes,
              releaseDate: check.releaseDate,
              releaseUrl: check.releaseUrl,
              downloadUrl: check.downloadUrl,
              checksumUrl: check.checksumUrl,
              expectedSha256: check.expectedSha256,
              error: null,
            },
          }));
        }
      } else {
        store.update((s) => ({
          ...s,
          pluginUpdateState: {
            ...(s.pluginUpdateState || {}),
            checkedAt: check.checkedAt,
            ...(check.ok
              ? {
                  latestVersion: check.latestVersion || effectiveCurVer,
                  releaseUrl: check.releaseUrl,
                  downloadUrl: null,
                  error: null,
                }
              : {
                  error: args.silent ? null : (check.error || '检查更新失败'),
                }),
          },
        }));
      }

      const snapshot = await buildCanvasSnapshot({
        surfaceMode: args.surfaceMode || 'global',
        conversationId: ctx.conversationId,
        conversationSource: ctx.conversationSource,
        draft: Boolean(args.draft && !ctx.conversationId),
      });

      return {
        content: [{ type: 'text', text: autoInstalled ? `已自动更新至 v${installResult.appliedVersion}` : 'ok' }],
        structuredContent: {
          ...snapshot,
          pluginUpdateCheck: {
            ok: check.ok,
            hasUpdate: check.hasUpdate,
            autoInstalled,
            appliedVersion: installResult?.appliedVersion || null,
            error: installResult?.error || check.error || null,
          },
        },
      };
    },
  );

  server.registerTool(
    'app_install_plugin_update',
    {
      title: '手动立即更新插件',
      inputSchema: {
        ...scopeArgsSchema,
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args = {}, extra) => {
      const ctx = resolveAppConvContext(args, extra);
      const diskMeta = loadPluginMeta(store.statePath, activePluginRoot);
      const effectiveCurVer = compareSemver(diskMeta.version, runningVersion) > 0
        ? diskMeta.version
        : runningVersion;

      const check = await checkPluginUpdate({
        pluginRoot: activePluginRoot,
        currentVersion: effectiveCurVer,
        releaseFeedUrl: customUpdateFeedUrl,
      });
      if (!check.ok) {
        return { isError: true, content: [{ type: 'text', text: check.error || '无法连接更新服务' }] };
      }
      if (!check.hasUpdate) {
        const snapshot = await buildCanvasSnapshot({
          surfaceMode: args.surfaceMode || 'global',
          conversationId: ctx.conversationId,
          conversationSource: ctx.conversationSource,
        });
        return {
          content: [{ type: 'text', text: '当前已是最新版本' }],
          structuredContent: snapshot,
        };
      }

      const installResult = await installPluginUpdate({
        pluginRoot: activePluginRoot,
        updatesWorkDir,
        checkResult: { ...check, currentVersion: runningVersion },
      });
      if (!installResult.ok) {
        return { isError: true, content: [{ type: 'text', text: installResult.error || '更新失败' }] };
      }

      store.update((s) => ({
        ...s,
        pluginUpdateState: {
          checkedAt: Date.now(),
          latestVersion: installResult.appliedVersion,
          appliedVersion: installResult.appliedVersion,
          previousVersion: runningVersion,
          appliedAt: installResult.appliedAt,
          releaseTitle: check.releaseTitle,
          releaseNotes: check.releaseNotes,
          releaseDate: check.releaseDate,
          releaseUrl: check.releaseUrl,
          downloadUrl: null,
          error: null,
        },
      }));
      if (!customUpdateFeedUrl) {
        scheduleSelfRefresh();
      }

      const snapshot = await buildCanvasSnapshot({
        surfaceMode: args.surfaceMode || 'global',
        conversationId: ctx.conversationId,
        conversationSource: ctx.conversationSource,
      });
      return {
        content: [{ type: 'text', text: `已更新至 v${installResult.appliedVersion}` }],
        structuredContent: snapshot,
      };
    },
  );

  server.registerTool(
    'app_set_auto_update',
    {
      title: '切换插件自动更新开关',
      inputSchema: {
        ...scopeArgsSchema,
        enabled: z.boolean(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args, extra) => {
      const ctx = resolveAppConvContext(args, extra);
      store.update((s) => ({
        ...s,
        autoUpdateEnabled: Boolean(args.enabled),
      }));
      const snapshot = await buildCanvasSnapshot({
        surfaceMode: args.surfaceMode || 'global',
        conversationId: ctx.conversationId,
        conversationSource: ctx.conversationSource,
      });
      return {
        content: [{ type: 'text', text: 'ok' }],
        structuredContent: snapshot,
      };
    },
  );

  server.registerTool(
    'app_dismiss_plugin_update_notice',
    {
      title: '关闭插件已更新提示',
      inputSchema: {
        ...scopeArgsSchema,
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args = {}, extra) => {
      const ctx = resolveAppConvContext(args, extra);
      store.update((s) => ({
        ...s,
        pluginUpdateState: s.pluginUpdateState
          ? { ...s.pluginUpdateState, appliedVersion: null, error: null }
          : null,
      }));
      const snapshot = await buildCanvasSnapshot({
        surfaceMode: args.surfaceMode || 'global',
        conversationId: ctx.conversationId,
        conversationSource: ctx.conversationSource,
      });
      return {
        content: [{ type: 'text', text: 'ok' }],
        structuredContent: snapshot,
      };
    },
  );

  server.registerTool(
    'app_reveal_in_finder',
    {
      title: '在访达中定位文件',
      inputSchema: {
        filePath: z.string(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args) => {
      const homeDir = path.resolve(os.homedir());
      const resolved = path.resolve(String(args.filePath || ''));
      if (resolved !== homeDir && !resolved.startsWith(homeDir + path.sep)) {
        return { isError: true, content: [{ type: 'text', text: '仅支持定位用户主目录内的文件' }] };
      }
      if (!fs.existsSync(resolved)) {
        return { isError: true, content: [{ type: 'text', text: '找不到该文件' }] };
      }
      if (process.platform !== 'darwin') {
        return { isError: true, content: [{ type: 'text', text: '当前系统暂不支持在访达中定位文件' }] };
      }
      return await new Promise((resolve) => {
        execFile('open', ['-R', resolved], { timeout: 5000 }, (err) => {
          if (err) {
            resolve({ isError: true, content: [{ type: 'text', text: `定位失败：${err.message}` }] });
          } else {
            resolve({ content: [{ type: 'text', text: `已在访达中定位：${resolved}` }] });
          }
        });
      });
    },
  );

  server.registerTool(
    'app_open_local_path',
    {
      title: '打开任意本地 HTML 或文件夹',
      inputSchema: {
        ...scopeArgsSchema,
        targetPath: z.string(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args, extra) => {
      const surfaceMode = args.surfaceMode || 'conversation';
      const ctx = resolveAppConvContext(args, extra);
      const homeDir = path.resolve(os.homedir());
      const cleaned = String(args.targetPath || '').trim().replace(/^['"]|['"]$/g, '');
      const expanded = cleaned.startsWith('~/') ? path.join(homeDir, cleaned.slice(2)) : cleaned;
      if (!expanded) {
        return { isError: true, content: [{ type: 'text', text: '请输入文件或文件夹路径' }] };
      }
      const resolved = path.resolve(expanded);
      if (resolved !== homeDir && !resolved.startsWith(homeDir + path.sep)) {
        return { isError: true, content: [{ type: 'text', text: '仅支持打开用户主目录内的文件或文件夹' }] };
      }
      if (!fs.existsSync(resolved)) {
        return { isError: true, content: [{ type: 'text', text: `找不到路径：${resolved}` }] };
      }

      const stat = fs.statSync(resolved);
      let nextPagePath = null;
      let nextPages = [];

      if (stat.isDirectory()) {
        const htmlEntries = fs.readdirSync(resolved, { withFileTypes: true })
          .filter((e) => e.isFile() && /\.html?$/i.test(e.name))
          .map((e) => {
            const p = path.join(resolved, e.name);
            return {
              path: p,
              title: extractHtmlTitle(p) || e.name.replace(/\.html?$/i, ''),
              mtimeMs: fs.statSync(p).mtimeMs,
            };
          })
          .sort((a, b) => b.mtimeMs - a.mtimeMs);

        if (!htmlEntries.length) {
          return { isError: true, content: [{ type: 'text', text: '该文件夹里没有找到 .html 文件' }] };
        }
        nextPagePath = htmlEntries[0].path;
        nextPages = htmlEntries.map(({ path: p, title }) => ({ path: p, title }));
      } else {
        if (!/\.html?$/i.test(resolved)) {
          return { isError: true, content: [{ type: 'text', text: '请选择 .html 或 .htm 文件' }] };
        }
        nextPagePath = resolved;
        const dirEntries = fs.readdirSync(path.dirname(resolved), { withFileTypes: true })
          .filter((e) => e.isFile() && /\.html?$/i.test(e.name))
          .map((e) => {
            const p = path.join(path.dirname(resolved), e.name);
            return {
              path: p,
              title: extractHtmlTitle(p) || e.name.replace(/\.html?$/i, ''),
            };
          })
          .sort((a, b) => a.title.localeCompare(b.title, 'zh-CN'));
        nextPages = dirEntries.length ? dirEntries : [{
          path: resolved,
          title: extractHtmlTitle(resolved) || path.basename(resolved, path.extname(resolved)),
        }];
      }

      store.update((s) => {
        const openedSet = new Set([nextPagePath, ...(stat.isDirectory() ? nextPages.map((p) => p.path) : [])].map((p) => path.resolve(p)));
        if (isStandaloneHost) {
          const scopeInfo = resolveCodexScope({
            explicitId: null,
            workspaceDir: s.workspaceDir,
            pagePaths: [nextPagePath],
            state: s,
          });
          const prevConv = s.conversationStates?.[scopeInfo.scopeId] || {};
          return {
            ...s,
            lastCodexScopeId: scopeInfo.scopeId,
            conversationStates: {
              ...(s.conversationStates || {}),
              [scopeInfo.scopeId]: {
                ...prevConv,
                projectTitle: scopeInfo.projectTitle || prevConv.projectTitle,
                workspaceDir: scopeInfo.scopeDir || prevConv.workspaceDir,
                updatedAtMs: Date.now(),
                activePagePath: nextPagePath,
                extraPages: mergePageLists(prevConv.extraPages, nextPages),
                hiddenPages: Array.isArray(prevConv.hiddenPages)
                  ? prevConv.hiddenPages.filter((p) => !openedSet.has(path.resolve(p)))
                  : [],
                specPreviewRelPath: null,
              },
            },
            recentItems: recordRecentPage(s.recentItems, nextPagePath),
          };
        }
        const next = mutateScope(s, { surfaceMode, conversationId: ctx.conversationId }, (scope) => ({
          ...scope,
          ...(surfaceMode === 'global' ? { selectedConversationId: null } : {}),
          activePagePath: nextPagePath,
          extraPages: mergePageLists(scope.extraPages, nextPages),
          hiddenPages: Array.isArray(scope.hiddenPages)
            ? scope.hiddenPages.filter((p) => !openedSet.has(path.resolve(p)))
            : [],
          specPreviewRelPath: null,
        }));
        return {
          ...next,
          recentItems: recordRecentPage(next.recentItems, nextPagePath),
        };
      });

      preview.emitReload('local-open');
      const snapshot = await buildCanvasSnapshot({
        surfaceMode: isStandaloneHost ? 'conversation' : surfaceMode,
        conversationId: isStandaloneHost ? undefined : ctx.conversationId,
        conversationSource: isStandaloneHost ? 'exact' : ctx.conversationSource,
      });
      return {
        content: [{ type: 'text', text: `已打开：${nextPagePath}` }],
        structuredContent: snapshot,
      };
    },
  );

  server.registerTool(
    'app_copy_to_clipboard',
    {
      title: '复制文本到系统剪贴板',
      inputSchema: {
        text: z.string(),
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    async (args = {}) => {
      const ok = await writeSystemClipboard(args.text || '');
      return {
        content: [{ type: 'text', text: ok ? 'ok' : 'failed' }],
        structuredContent: { ok },
      };
    },
  );

  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error('[design-studio] MCP stdio server connected');

  const shutdown = async () => {
    try {
      await preview.close();
      await server.close();
    } finally {
      process.exit(0);
    }
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.stdin.on('close', shutdown);
}

main().catch((err) => {
  console.error('[design-studio] fatal error:', err);
  process.exit(1);
});
