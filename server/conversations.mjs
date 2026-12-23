import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
let DatabaseSync = null;
try {
  ({ DatabaseSync } = await import('node:sqlite'));
} catch {
  // Gracefully degrade on Node.js < 22.5 (annotations/*.pbtxt & transcripts still work)
}
import { extractHtmlTitle } from './specs.mjs';

const VALID_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/;
const WRITE_OR_CANVAS_TOOLS = new Set([
  'write_file',
  'edit_file',
  'write_to_file',
  'replace_file_content',
  'multi_replace_file_content',
]);
const TOP_LEVEL_FILE_IO_TOOLS = new Set([
  ...WRITE_OR_CANVAS_TOOLS,
  'read_file',
  'view_file',
]);

const transcriptCache = new Map(); // convId -> { stamp, promptTitle, writePaths, allPaths }

export function getAppDataDir(customAppDataDir) {
  return customAppDataDir || process.env.ANTIGRAVITY_APP_DATA_DIR || path.join(os.homedir(), '.gemini', 'antigravity');
}

export function cleanUserPromptTitle(raw) {
  if (!raw) return '';
  let s = '';
  if (typeof raw === 'string') {
    s = raw;
  } else if (Array.isArray(raw)) {
    s = raw.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('\n');
  } else if (typeof raw === 'object' && typeof raw.text === 'string') {
    s = raw.text;
  }

  s = s
    .replace(/<ADDITIONAL_METADATA>[\s\S]*?<\/ADDITIONAL_METADATA>/gi, '\n')
    .replace(/<SYSTEM_MESSAGE>[\s\S]*?<\/SYSTEM_MESSAGE>/gi, '\n')
    .replace(/<\/?USER_REQUEST>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');

  const firstLine = s
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .find((line) => {
      if (!line) return false;
      const unquoted = line.replace(/^['"`]+|['"`]+$/g, '');
      const homePrefix = os.homedir() + '/';
      return !unquoted.startsWith(homePrefix) && !unquoted.startsWith('/Users/') && !unquoted.startsWith('/home/');
    });

  return (firstLine || '').slice(0, 42);
}

function unwrapArgValue(val) {
  if (typeof val !== 'string') return val;
  const trimmed = val.trim();
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return trimmed;
    }
  }
  return trimmed;
}

function normalizeFileCandidate(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let cleaned = raw.trim().replace(/^['"`]+|['"`]+$/g, '');
  if (cleaned.startsWith('file://')) {
    cleaned = cleaned.replace(/^file:\/\/\/?/, '/');
    try {
      cleaned = decodeURIComponent(cleaned);
    } catch {
      // Keep raw if percent encoding is malformed
    }
  }
  cleaned = cleaned.split(/[?#]/)[0].trim();
  if (!/\.html?$/i.test(cleaned)) return null;
  if (!path.isAbsolute(cleaned)) return null;
  return path.resolve(cleaned);
}

function collectHtmlPathsFromText(text, pathSet, includeBareUserPaths = false) {
  if (!text || typeof text !== 'string') return;
  if (!text.toLowerCase().includes('.htm')) return;

  const fileUriRe = /file:\/\/\/[^\s"'<>\\)\]]+\.html?(?:[?#][^\s"'<>\\)\]]*)?/gi;
  let match;
  while ((match = fileUriRe.exec(text)) !== null) {
    const norm = normalizeFileCandidate(match[0]);
    if (norm) pathSet.add(norm);
  }

  if (includeBareUserPaths) {
    const escapedHome = os.homedir().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const userPathRe = new RegExp(`(?:${escapedHome}|\\/Users|\\/home)\\/[^"'\\n\\r\\t<>]+\\.html?`, 'gi');
    while ((match = userPathRe.exec(text)) !== null) {
      const norm = normalizeFileCandidate(match[0]);
      if (norm) pathSet.add(norm);
    }
  }
}

function isExcludedPath(filePath, excludedRoots) {
  const resolved = path.resolve(filePath);
  for (const root of excludedRoots) {
    if (!root) continue;
    const resolvedRoot = path.resolve(root);
    if (resolved === resolvedRoot || resolved.startsWith(resolvedRoot + path.sep)) {
      return true;
    }
  }
  return false;
}

function readTaskTitle(convDir) {
  const taskPath = path.join(convDir, 'task.md');
  if (!fs.existsSync(taskPath)) return '';
  try {
    const content = fs.readFileSync(taskPath, 'utf8').slice(0, 2048);
    const match = content.match(/^#\s+(.+)$/m);
    return match ? match[1].trim().slice(0, 42) : '';
  } catch {
    return '';
  }
}

function extractPathsFromOpenCanvasArgs(rawArgs, pathSet) {
  let obj = unwrapArgValue(rawArgs);
  if (typeof obj === 'string') {
    try {
      obj = JSON.parse(obj);
    } catch {
      collectHtmlPathsFromText(obj, pathSet, true);
      return;
    }
  }
  if (!obj || typeof obj !== 'object') return;

  const pagePath = unwrapArgValue(obj.pagePath);
  if (typeof pagePath === 'string') {
    const norm = normalizeFileCandidate(pagePath);
    if (norm) pathSet.add(norm);
  }
  let pagesArg = unwrapArgValue(obj.pages);
  if (typeof pagesArg === 'string') {
    try {
      pagesArg = JSON.parse(pagesArg);
    } catch {}
  }
  if (Array.isArray(pagesArg)) {
    for (const item of pagesArg) {
      if (item && typeof item.path === 'string') {
        const norm = normalizeFileCandidate(item.path);
        if (norm) pathSet.add(norm);
      }
    }
  }
}

function parseWorkspaceUris(rawJson) {
  if (!rawJson) return [];
  try {
    const arr = JSON.parse(rawJson);
    if (!Array.isArray(arr)) return [];
    return arr
      .map((u) => {
        if (typeof u !== 'string') return '';
        let p = u.startsWith('file://') ? u.replace(/^file:\/\/\/?/, '/') : u;
        try { p = decodeURIComponent(p); } catch {}
        return p ? path.resolve(p) : '';
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

function parseAnnotationFile(pbtxtPath) {
  const info = { title: '', archived: false, lastUserViewMs: 0 };
  if (!fs.existsSync(pbtxtPath)) return info;
  try {
    const raw = fs.readFileSync(pbtxtPath, 'utf8');
    if (/\barchived:\s*true\b/.test(raw)) {
      info.archived = true;
    }
    const viewMatch = raw.match(/last_user_view_time:\s*\{\s*seconds:\s*(\d+)(?:\s+nanos:\s*(\d+))?/);
    if (viewMatch) {
      const sec = Number(viewMatch[1]);
      const nanos = Number(viewMatch[2] || 0);
      if (Number.isFinite(sec)) {
        info.lastUserViewMs = sec * 1000 + Math.floor(nanos / 1e6);
      }
    }
    const titleMatch = raw.match(/\btitle:\s*"((?:\\.|[^"\\])*)"/);
    if (titleMatch) {
      info.title = titleMatch[1].replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim();
    }
  } catch {
    // Ignore unreadable annotation files
  }
  return info;
}

/**
 * Load conversation summary rows from AGY's SQLite DB and annotations/*.pbtxt (read-only).
 */
export function loadConversationMetaMap(appDataDir) {
  const resolvedAppData = getAppDataDir(appDataDir);
  const metaMap = new Map();
  let hasMetadataDb = false;

  const dbPath = path.join(resolvedAppData, 'conversation_summaries.db');
  if (DatabaseSync && fs.existsSync(dbPath)) {
    let db = null;
    try {
      db = new DatabaseSync(dbPath, { readOnly: true });
      hasMetadataDb = true;
      const rows = db.prepare(`
        SELECT conversation_id, title, project_id, workspace_uris, parent_conversation_id, nesting_depth
        FROM conversation_summaries
      `).all();
      for (const r of rows) {
        metaMap.set(r.conversation_id, {
          conversationId: r.conversation_id,
          title: (r.title || '').trim(),
          projectId: r.project_id || '',
          workspacePaths: parseWorkspaceUris(r.workspace_uris),
          parentConversationId: r.parent_conversation_id || '',
          nestingDepth: Number(r.nesting_depth || 0),
          archived: false,
          lastUserViewMs: 0,
        });
      }
    } catch (err) {
      console.error('[design-studio] failed to read conversation_summaries.db:', err.message);
    } finally {
      try { db?.close(); } catch {}
    }
  }

  const annDir = path.join(resolvedAppData, 'annotations');
  if (fs.existsSync(annDir)) {
    try {
      for (const entry of fs.readdirSync(annDir, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith('.pbtxt')) continue;
        const cid = entry.name.slice(0, -'.pbtxt'.length);
        if (!VALID_ID_RE.test(cid)) continue;
        const ann = parseAnnotationFile(path.join(annDir, entry.name));
        const existing = metaMap.get(cid) || {
          conversationId: cid,
          title: '',
          projectId: '',
          workspacePaths: [],
          parentConversationId: '',
          nestingDepth: 0,
          archived: false,
          lastUserViewMs: 0,
        };
        existing.archived = ann.archived;
        existing.lastUserViewMs = ann.lastUserViewMs;
        if (!existing.title && ann.title) {
          existing.title = ann.title;
        }
        metaMap.set(cid, existing);
      }
    } catch {
      // Ignore unreadable annotations directory
    }
  }

  return { metaMap, hasMetadataDb };
}

function parseTranscriptMetadata(convId, convDir) {
  const transcriptPath = path.join(convDir, '.system_generated', 'logs', 'transcript.jsonl');
  if (!fs.existsSync(transcriptPath)) {
    return {
      promptTitle: readTaskTitle(convDir) || convId.slice(0, 8),
      writePaths: [],
      allPaths: [],
      updatedAtMs: 0,
    };
  }

  let st;
  try {
    st = fs.statSync(transcriptPath);
  } catch {
    return {
      promptTitle: readTaskTitle(convDir) || convId.slice(0, 8),
      writePaths: [],
      allPaths: [],
      updatedAtMs: 0,
    };
  }

  const stamp = `${st.mtimeMs}:${st.size}`;
  const cached = transcriptCache.get(convId);
  if (cached && cached.stamp === stamp) {
    return {
      promptTitle: cached.promptTitle,
      writePaths: cached.writePaths,
      allPaths: cached.allPaths,
      updatedAtMs: st.mtimeMs,
    };
  }

  let promptTitle = '';
  const writeSet = new Set();
  const allSet = new Set();

  try {
    const raw = fs.readFileSync(transcriptPath, 'utf8');
    const lines = raw.split('\n');
    for (const line of lines) {
      if (!line || !line.trim()) continue;
      let obj;
      try {
        obj = JSON.parse(line);
      } catch {
        continue;
      }

      if (obj.type === 'USER_INPUT') {
        const rawInput = obj.content ?? obj.text;
        if (!promptTitle) {
          const candidate = cleanUserPromptTitle(rawInput);
          if (candidate && candidate.length >= 4) promptTitle = candidate;
        }
        collectHtmlPathsFromText(typeof rawInput === 'string' ? rawInput : JSON.stringify(rawInput), allSet, false);
      }

      if (obj.type === 'PLANNER_RESPONSE') {
        for (const textField of [obj.content, obj.text, obj.response]) {
          if (typeof textField === 'string') {
            collectHtmlPathsFromText(textField, allSet, false);
          }
        }

        if (Array.isArray(obj.tool_calls)) {
          for (const tc of obj.tool_calls) {
            const name = String(tc?.name || '');
            const args = tc?.args || tc?.arguments || {};
            if (!args || typeof args !== 'object') continue;

            if (WRITE_OR_CANVAS_TOOLS.has(name)) {
              for (const key of ['Path', 'TargetFile', 'AbsolutePath', 'path']) {
                const norm = normalizeFileCandidate(unwrapArgValue(args[key]));
                if (norm) {
                  writeSet.add(norm);
                  allSet.add(norm);
                }
              }
            } else if (TOP_LEVEL_FILE_IO_TOOLS.has(name)) {
              for (const key of ['Path', 'TargetFile', 'AbsolutePath', 'path']) {
                const norm = normalizeFileCandidate(unwrapArgValue(args[key]));
                if (norm) allSet.add(norm);
              }
            } else if (name === 'open_design_canvas' || name.endsWith('open_design_canvas')) {
              extractPathsFromOpenCanvasArgs(args, writeSet);
              extractPathsFromOpenCanvasArgs(args, allSet);
            } else if (name === 'call_mcp_tool') {
              const toolName = String(unwrapArgValue(args.ToolName) || '');
              if (toolName === 'open_design_canvas' || toolName.endsWith('open_design_canvas')) {
                extractPathsFromOpenCanvasArgs(args.Arguments, writeSet);
                extractPathsFromOpenCanvasArgs(args.Arguments, allSet);
              }
            }

            for (const val of Object.values(args)) {
              const unwrapped = unwrapArgValue(val);
              if (typeof unwrapped === 'string') {
                collectHtmlPathsFromText(unwrapped, allSet, true);
              } else if (unwrapped && typeof unwrapped === 'object') {
                collectHtmlPathsFromText(JSON.stringify(unwrapped), allSet, true);
              }
            }
          }
        }
      }
    }
  } catch {
    // Ignore partial read during concurrent writes
  }

  if (!promptTitle) {
    promptTitle = readTaskTitle(convDir) || convId.slice(0, 8);
  }

  const writePaths = Array.from(writeSet);
  const allPaths = Array.from(allSet);
  transcriptCache.set(convId, { stamp, promptTitle, writePaths, allPaths });
  if (transcriptCache.size > 160) {
    transcriptCache.delete(transcriptCache.keys().next().value);
  }

  return { promptTitle, writePaths, allPaths, updatedAtMs: st.mtimeMs };
}

function resolveRootConversationId(convId, metaMap) {
  let cur = convId;
  const visited = new Set();
  while (cur && !visited.has(cur)) {
    visited.add(cur);
    const meta = metaMap.get(cur);
    if (!meta || !meta.parentConversationId) return cur;
    cur = meta.parentConversationId;
  }
  return convId;
}

function buildArtifactObjects(candidatePaths, convDir, excludedRoots) {
  const resolvedMap = new Map();
  const tryAddHtml = (filePath) => {
    if (!filePath || !/\.html?$/i.test(filePath)) return;
    const resolved = path.resolve(filePath);
    if (resolvedMap.has(resolved)) return;
    if (isExcludedPath(resolved, excludedRoots)) return;
    try {
      if (!fs.existsSync(resolved)) return;
      const st = fs.statSync(resolved);
      if (!st.isFile()) return;
      const fileName = path.basename(resolved);
      resolvedMap.set(resolved, {
        path: resolved,
        fileName,
        dirName: path.basename(path.dirname(resolved)),
        title: extractHtmlTitle(resolved) || fileName.replace(/\.html?$/i, ''),
        mtimeMs: st.mtimeMs,
      });
    } catch {
      // Ignore unreadable files
    }
  };

  for (const p of candidatePaths) tryAddHtml(p);

  if (convDir && fs.existsSync(convDir)) {
    try {
      for (const entry of fs.readdirSync(convDir, { withFileTypes: true })) {
        if (entry.isFile() && /\.html?$/i.test(entry.name)) {
          tryAddHtml(path.join(convDir, entry.name));
        }
      }
    } catch {}
  }

  return Array.from(resolvedMap.values()).sort((a, b) => {
    const dirCmp = a.dirName.localeCompare(b.dirName, 'zh-CN');
    return dirCmp !== 0 ? dirCmp : a.fileName.localeCompare(b.fileName, 'zh-CN');
  });
}

function resolveCurrentProjectId(metaMap, workspaceDir) {
  if (!workspaceDir) return null;
  const resolvedWs = path.resolve(workspaceDir);
  for (const meta of metaMap.values()) {
    if (meta.projectId && meta.workspacePaths.includes(resolvedWs)) {
      return meta.projectId;
    }
  }
  return null;
}

/**
 * Index top-level conversations, rolling up child subagent HTML writes into their parent,
 * and applying project + archive filters.
 */
export function indexConversations({
  appDataDir,
  excludedRoots = [],
  workspaceDir = null,
  scopeFilter = 'project',
  includeArchived = false,
  maxConversations = 80,
} = {}) {
  const resolvedAppData = getAppDataDir(appDataDir);
  const brainDir = path.join(resolvedAppData, 'brain');
  if (!fs.existsSync(brainDir)) {
    return {
      allTopLevel: [],
      conversationsWithArtifacts: [],
      filteredConversations: [],
      latestConversationId: null,
      resolveRootId: (id) => id,
    };
  }

  const { metaMap, hasMetadataDb } = loadConversationMetaMap(resolvedAppData);
  const currentProjectId = resolveCurrentProjectId(metaMap, workspaceDir);
  const resolvedWs = workspaceDir ? path.resolve(workspaceDir) : null;

  const convEntries = [];
  for (const entry of fs.readdirSync(brainDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || !VALID_ID_RE.test(entry.name)) continue;
    const tPath = path.join(brainDir, entry.name, '.system_generated', 'logs', 'transcript.jsonl');
    try {
      if (!fs.existsSync(tPath) || !fs.statSync(tPath).isFile()) continue;
      convEntries.push({ id: entry.name, dir: path.join(brainDir, entry.name), sortMs: fs.statSync(tPath).mtimeMs });
    } catch {
      // Ignore non-conversation folders like tempmediaStorage
    }
  }

  convEntries.sort((a, b) => b.sortMs - a.sortMs);
  const limited = convEntries.slice(0, maxConversations);

  // First pass: collect top-level conversations vs child subagents
  const topLevelMap = new Map();
  const childRecords = [];

  for (const c of limited) {
    const meta = metaMap.get(c.id);
    const isChild = Boolean(meta && (meta.parentConversationId || meta.nestingDepth > 0));
    const parsed = parseTranscriptMetadata(c.id, c.dir);

    if (isChild) {
      const rootId = resolveRootConversationId(c.id, metaMap);
      childRecords.push({ rootId, convDir: c.dir, writePaths: parsed.writePaths, updatedAtMs: parsed.updatedAtMs });
      continue;
    }

    const officialTitle = (meta?.title || '').trim();
    const title = officialTitle || parsed.promptTitle || c.id.slice(0, 8);
    const workspacePaths = meta?.workspacePaths || [];
    const projectId = meta?.projectId || '';
    const inCurrentProject = !resolvedWs || !hasMetadataDb
      ? true
      : Boolean(
          workspacePaths.includes(resolvedWs)
          || (currentProjectId && projectId === currentProjectId),
        );

    topLevelMap.set(c.id, {
      conversationId: c.id,
      convDir: c.dir,
      title,
      archived: Boolean(meta?.archived),
      projectId,
      workspacePaths,
      inCurrentProject,
      lastUserViewMs: meta?.lastUserViewMs || 0,
      updatedAtMs: parsed.updatedAtMs,
      producedPaths: new Set(parsed.writePaths),
      fallbackPaths: new Set(parsed.allPaths),
    });
  }

  // Second pass: roll up child subagent write/canvas artifacts into root parent conversation
  for (const child of childRecords) {
    const parent = topLevelMap.get(child.rootId);
    if (!parent) continue;
    for (const wp of child.writePaths) {
      parent.producedPaths.add(wp);
      parent.fallbackPaths.add(wp);
    }
    if (child.updatedAtMs > parent.updatedAtMs) {
      parent.updatedAtMs = child.updatedAtMs;
    }
  }

  const allTopLevel = Array.from(topLevelMap.values())
    .map((rec) => {
      const produced = buildArtifactObjects(rec.producedPaths, rec.convDir, excludedRoots);
      const artifacts = produced.length > 0
        ? produced
        : buildArtifactObjects(rec.fallbackPaths, null, excludedRoots);
      return {
        conversationId: rec.conversationId,
        title: rec.title,
        archived: rec.archived,
        projectId: rec.projectId,
        workspacePaths: rec.workspacePaths,
        inCurrentProject: rec.inCurrentProject,
        lastUserViewMs: rec.lastUserViewMs,
        updatedAtMs: rec.updatedAtMs,
        producedCount: produced.length,
        artifactCount: artifacts.length,
        artifacts,
      };
    })
    .sort((a, b) => Math.max(b.lastUserViewMs, b.updatedAtMs) - Math.max(a.lastUserViewMs, a.updatedAtMs));

  const conversationsWithArtifacts = allTopLevel.filter((c) => c.artifactCount > 0);
  const filteredConversations = conversationsWithArtifacts.filter((c) => {
    if (!includeArchived && c.archived) return false;
    if (scopeFilter === 'project' && !c.inCurrentProject) return false;
    return true;
  });

  const latestConversationId = allTopLevel.find((c) => !c.archived)?.conversationId
    || allTopLevel[0]?.conversationId
    || null;

  return {
    allTopLevel,
    conversationsWithArtifacts,
    filteredConversations,
    latestConversationId,
    resolveRootId: (id) => resolveRootConversationId(id, metaMap),
  };
}

/**
 * Auto-detect the conversation the user is currently viewing/working in.
 */
export function detectActiveConversationId({ appDataDir, workspaceDir = null } = {}) {
  const idx = indexConversations({
    appDataDir,
    workspaceDir,
    scopeFilter: workspaceDir ? 'project' : 'all',
    includeArchived: false,
    maxConversations: 60,
  });

  const candidates = idx.allTopLevel.filter((c) => !c.archived && (!workspaceDir || c.inCurrentProject));
  if (!candidates.length) return idx.latestConversationId;

  const now = Date.now();
  const activelyWriting = candidates
    .filter((c) => now - c.updatedAtMs < 8000)
    .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  if (activelyWriting.length > 0) {
    return activelyWriting[0].conversationId;
  }

  candidates.sort((a, b) => {
    const viewDiff = b.lastUserViewMs - a.lastUserViewMs;
    if (Math.abs(viewDiff) > 2000) return viewDiff;
    const updDiff = b.updatedAtMs - a.updatedAtMs;
    if (updDiff !== 0) return updDiff;
    return viewDiff;
  });
  return candidates[0].conversationId;
}
