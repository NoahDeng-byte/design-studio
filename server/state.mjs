import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

/**
 * Atomic JSON state persistence for Design Studio.
 */
export function createStateStore(dataDir, { hostMode = 'antigravity' } = {}) {
  const agyLiveDir = path.join(os.homedir(), '.gemini', 'antigravity', 'plugin_data', 'design-studio');
  const agyLegacyDir = path.join(os.homedir(), '.gemini', 'config', 'plugin-data', 'design-studio');
  const standaloneDefaultDir = path.join(os.homedir(), '.design-studio');
  let resolvedDir = dataDir;
  if (!resolvedDir) {
    if (fs.existsSync(path.join(agyLiveDir, 'state.json'))) {
      resolvedDir = agyLiveDir;
    } else if (fs.existsSync(path.join(agyLegacyDir, 'state.json'))) {
      resolvedDir = agyLegacyDir;
    } else if (hostMode !== 'antigravity') {
      resolvedDir = standaloneDefaultDir;
    } else {
      resolvedDir = agyLiveDir;
    }
  }
  const statePath = path.join(resolvedDir, 'state.json');

  const defaultCandidates = [
    path.join(os.homedir(), 'Documents', '设计规范'),
    path.join(os.homedir(), 'Documents', 'Design Specs'),
    path.join(os.homedir(), '.gemini', 'config', 'design-specs'),
  ];
  const defaultGlobalRoots = defaultCandidates.filter((p) => fs.existsSync(p));

  const defaults = () => ({
    globalSpecRoots: defaultGlobalRoots,
    remoteSpecSources: [],
    suppressDuplicateLocal: true,
    autoUpdateEnabled: true,
    pluginUpdateState: null,
    activeSpecId: null,
    workspaceDir: null,
    pages: [],
    activePagePath: null,
    specPreviewRelPath: null,
    viewport: 'fit',
    pinsByPage: {},
    specIdByPage: {},
    viewportByPage: {},
    recentItems: [],
    lastConversationId: null,
    lastCodexScopeId: null,
    conversationStates: {},
    globalState: {
      selectedConversationId: null,
      activePagePath: null,
      extraPages: [],
      hiddenPages: [],
      activeSpecId: null,
      specPreviewRelPath: null,
      viewport: 'fit',
      globalScopeFilter: 'project',
      globalIncludeArchived: false,
    },
  });

  function load() {
    try {
      if (!fs.existsSync(statePath)) return defaults();
      const raw = fs.readFileSync(statePath, 'utf8');
      const parsed = JSON.parse(raw);
      return {
        ...defaults(),
        ...parsed,
        globalSpecRoots: Array.isArray(parsed.globalSpecRoots)
          ? parsed.globalSpecRoots
          : defaultGlobalRoots,
        remoteSpecSources: Array.isArray(parsed.remoteSpecSources)
          ? parsed.remoteSpecSources
          : [],
        suppressDuplicateLocal: parsed.suppressDuplicateLocal !== false,
        autoUpdateEnabled: parsed.autoUpdateEnabled !== false,
        pluginUpdateState: parsed.pluginUpdateState && typeof parsed.pluginUpdateState === 'object'
          ? parsed.pluginUpdateState
          : null,
        pages: Array.isArray(parsed.pages) ? parsed.pages : [],
        pinsByPage: parsed.pinsByPage && typeof parsed.pinsByPage === 'object' ? parsed.pinsByPage : {},
        specIdByPage: parsed.specIdByPage && typeof parsed.specIdByPage === 'object' ? parsed.specIdByPage : {},
        viewportByPage: parsed.viewportByPage && typeof parsed.viewportByPage === 'object' ? parsed.viewportByPage : {},
        recentItems: Array.isArray(parsed.recentItems) ? parsed.recentItems : [],
        lastConversationId: typeof parsed.lastConversationId === 'string' ? parsed.lastConversationId : null,
        lastCodexScopeId: typeof parsed.lastCodexScopeId === 'string' ? parsed.lastCodexScopeId : null,
        conversationStates: parsed.conversationStates && typeof parsed.conversationStates === 'object'
          ? parsed.conversationStates
          : {},
        globalState: {
          ...defaults().globalState,
          ...(parsed.globalState && typeof parsed.globalState === 'object' ? parsed.globalState : {}),
          extraPages: Array.isArray(parsed.globalState?.extraPages) ? parsed.globalState.extraPages : [],
          hiddenPages: Array.isArray(parsed.globalState?.hiddenPages) ? parsed.globalState.hiddenPages : [],
          globalScopeFilter: parsed.globalState?.globalScopeFilter === 'all' ? 'all' : 'project',
          globalIncludeArchived: Boolean(parsed.globalState?.globalIncludeArchived),
        },
      };
    } catch (err) {
      console.error('[design-studio] failed to read state.json:', err.message);
      return defaults();
    }
  }

  function save(nextState) {
    fs.mkdirSync(resolvedDir, { recursive: true });
    const tmpPath = path.join(resolvedDir, `.state.${process.pid}.${Date.now()}.tmp`);
    fs.writeFileSync(tmpPath, JSON.stringify(nextState, null, 2), 'utf8');
    fs.renameSync(tmpPath, statePath);
    return nextState;
  }

  function update(mutator) {
    const current = load();
    const updated = mutator(current) || current;
    return save(updated);
  }

  return { statePath, load, save, update };
}
