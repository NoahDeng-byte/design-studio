import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';
import { z } from 'zod';

interface ViewportPreset {
  id: string;
  label: string;
  width: number | null;
  height: number | null;
}

interface SpecSummary {
  id: string;
  name: string;
  scope: 'project' | 'global';
  sourceType?: 'project' | 'remote' | 'local';
  remoteSourceId?: string | null;
  remoteLabel?: string;
  dir: string;
  entryFile: string | null;
  readmeFile?: string | null;
  indexHtml: string | null;
  hasCheckTokens: boolean;
  platformKind: 'pc' | 'pos' | 'mobile';
  templateCount: number;
  templates: Array<{ relPath: string; name: string }>;
  viewports: ViewportPreset[];
  specVersion?: string | null;
  specUpdatedDate?: string;
  latestChangeTitle?: string;
  hasChangelog?: boolean;
}

interface RemoteSpecSourceInfo {
  id: string;
  provider: string;
  owner: string;
  repo: string;
  branch: string;
  subpath: string;
  url: string;
  label: string;
  authMode: 'auto' | 'pat';
  hasToken: boolean;
  cacheDir: string;
  lastSyncedSha: string | null;
  lastSyncedAt: number;
  lastSyncedMessage: string;
  lastCheckedAt: number;
  latestRemoteSha: string | null;
  latestRemoteDate: string;
  latestRemoteMessage: string;
  pendingCommits: Array<{ sha: string; date: string; message: string }>;
  hasUpdate: boolean;
  lastError: string | null;
}

interface SuppressedLocalSpec {
  name: string;
  dir: string;
  specVersion: string | null;
  replacedByName: string;
  replacedByVersion: string | null;
}

interface SpecChangelogEntry {
  version: string;
  date: string;
  title: string;
  summary?: string;
  items: string[];
}

interface SpecChangelogPayload {
  specId: string;
  name: string;
  specVersion: string | null;
  specUpdatedDate: string;
  sourceType: string;
  remoteLabel: string;
  changelog: SpecChangelogEntry[];
}

interface SpecRootInfo {
  path: string;
  exists: boolean;
  specCount: number;
}

interface PageItem {
  path: string;
  title: string;
  url: string;
  pinCount: number;
  sentPinCount?: number;
  specId?: string | null;
  specName?: string;
  specSource?: 'bound' | 'auto' | 'default';
  platformKind?: 'pc' | 'pos' | 'mobile';
}

interface ConversationArtifact {
  path: string;
  fileName: string;
  dirName: string;
  title: string;
  mtimeMs: number;
  url: string;
  platformKind?: 'pc' | 'pos' | 'mobile';
}

interface ConversationGroup {
  conversationId: string;
  title: string;
  archived?: boolean;
  inCurrentProject?: boolean;
  updatedAtMs: number;
  artifactCount: number;
  hiddenCount?: number;
  platforms?: Array<'pc' | 'pos' | 'mobile'>;
  artifacts: ConversationArtifact[];
}

interface PinItem {
  id: string;
  number: number;
  text: string;
  selector: string;
  status?: 'open' | 'sent';
  tag?: string;
  targetLabel?: string;
  elementText?: string;
  outerHtmlSnippet?: string;
  relX?: number;
  relY?: number;
  elRatioX?: number;
  elRatioY?: number;
  createdAt?: number;
}

interface ConversationPinItem extends PinItem {
  status: 'open' | 'sent';
  pagePath: string;
  pageTitle: string;
  specId?: string | null;
  specName?: string;
  specEntryPath?: string;
  platformKind?: 'pc' | 'pos' | 'mobile';
}

interface TokenIssue {
  file: string;
  line: number;
  message: string;
}

interface RecentItem {
  path: string;
  title: string;
  dirName: string;
  openedAt: number;
}

interface WorkspaceHtmlFile {
  path: string;
  relPath: string;
  title: string;
  dirName: string;
  mtimeMs: number;
}

interface BrowseSpecInfo {
  isSelfSpec: boolean;
  specCount: number;
  specNames: string[];
}

interface BrowseResult {
  currentDir: string;
  parentDir: string | null;
  quickRoots: Array<{ label: string; path: string }>;
  dirs: Array<{
    name: string;
    path: string;
    specCount?: number;
    isSelfSpec?: boolean;
    specNames?: string[];
  }>;
  htmlFiles: Array<{ name: string; path: string; title: string; mtimeMs: number }>;
  currentSpecInfo?: BrowseSpecInfo;
}

interface ConversationMeta {
  conversationId: string;
  title: string;
  archived: boolean;
  projectName: string;
  workspacePath: string;
  updatedAtMs: number;
  artifactCount: number;
}

interface CalibrationCandidate {
  conversationId: string;
  title: string;
  artifactCount: number;
  updatedAtMs: number;
}

interface ReleaseHighlight {
  category: string;
  text: string;
}

interface ReleaseEntry {
  version: string;
  date: string;
  title: string;
  badge?: string;
  highlights: ReleaseHighlight[];
}

interface PluginMeta {
  name: string;
  displayName: string;
  version: string;
  releaseDate: string;
  channel: string;
  summary: string;
  nodeVersion?: string;
  platform?: string;
  pluginDir?: string;
  dataDir?: string;
  releases?: ReleaseEntry[];
}

interface PluginUpdateInfo {
  autoUpdateEnabled: boolean;
  repo: string;
  currentVersion: string;
  status: 'idle' | 'available' | 'applied' | 'error';
  latestVersion: string;
  appliedVersion: string | null;
  previousVersion: string | null;
  releaseTitle: string;
  releaseNotes: string;
  releaseDate: string;
  releaseUrl: string;
  checkedAt: number;
  appliedAt: number;
  error: string | null;
}

interface CanvasSnapshot {
  surfaceMode: 'global' | 'conversation';
  hostMode?: 'antigravity' | 'codex' | 'standalone';
  canvasUrl?: string;
  previewOrigin: string;
  workspaceDir: string | null;
  activeConversationId: string | null;
  activeConversationTitle: string;
  activeConversationMeta: ConversationMeta | null;
  conversationSource?: 'exact' | 'manual' | 'detected' | 'global';
  calibrationCandidates?: CalibrationCandidate[];
  conversations: ConversationGroup[];
  globalScopeFilter: 'project' | 'all';
  globalIncludeArchived: boolean;
  globalSpecRoots: SpecRootInfo[];
  remoteSpecSources?: RemoteSpecSourceInfo[];
  hasRemoteSpecUpdates?: boolean;
  suppressDuplicateLocal?: boolean;
  suppressedLocalSpecs?: SuppressedLocalSpec[];
  specs: SpecSummary[];
  activeSpec: SpecSummary | null;
  activeSpecSource?: 'bound' | 'auto' | 'default';
  pages: PageItem[];
  hiddenPages?: PageItem[];
  activePagePath: string | null;
  specPreviewRelPath: string | null;
  previewUrl: string | null;
  previewKind: 'empty' | 'page' | 'spec';
  currentTitle: string;
  viewport: string;
  viewports: ViewportPreset[];
  pins: PinItem[];
  conversationPins?: ConversationPinItem[];
  tokenCheck: {
    supported: boolean;
    ok: boolean;
    issueCount: number;
    issues: TokenIssue[];
    summary: string;
  };
  recentItems: RecentItem[];
  workspaceHtmlFiles: WorkspaceHtmlFile[];
  pluginMeta?: PluginMeta;
  pluginUpdate?: PluginUpdateInfo;
}

interface PickedElement {
  selector: string;
  tag: string;
  targetLabel?: string;
  elementText: string;
  outerHtmlSnippet: string;
  relX: number;
  relY: number;
  elRatioX: number;
  elRatioY: number;
  clientX: number;
  clientY: number;
}

// Inline SVG icon helpers
const svg = (paths: string) => `<span class="ds-ico" aria-hidden="true"><svg viewBox="0 0 16 16">${paths}</svg></span>`;
const ICONS = {
  brand: svg('<rect x="2" y="2.5" width="12" height="11" rx="2.2"/><path d="M2 6h12M6 6v7.5"/>'),
  grid: svg('<rect x="2" y="2" width="5" height="5" rx="1.2"/><rect x="9" y="2" width="5" height="5" rx="1.2"/><rect x="2" y="9" width="5" height="5" rx="1.2"/><rect x="9" y="9" width="5" height="5" rx="1.2"/>'),
  book: svg('<path d="M2.5 3.2A1.7 1.7 0 0 1 4.2 2h7.6a1.7 1.7 0 0 1 1.7 1.7v9.6a.7.7 0 0 1-.7.7H4.2a1.7 1.7 0 0 0-1.7 1.7V3.2Z"/><path d="M2.5 12.2A1.7 1.7 0 0 1 4.2 10.5h9.3"/>'),
  history: svg('<circle cx="8" cy="8" r="5.5"/><path d="M8 4.8v3.4l2.2 1.4"/>'),
  settings: svg('<circle cx="8" cy="8" r="2.2"/><path d="M8 1.8v1.6M8 12.6v1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M1.8 8h1.6M12.6 8h1.6M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1"/>'),
  folder: svg('<path d="M2 4.2A1.5 1.5 0 0 1 3.5 2.7h2.7l1.3 1.5h5A1.5 1.5 0 0 1 14 5.7v6.1a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.8V4.2Z"/>'),
  file: svg('<path d="M4 2h5.2L12.5 5.3V13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Z"/><path d="M9 2v3.5h3.5"/>'),
  arrowLeft: svg('<path d="M10 3.5 5.5 8 10 12.5"/>'),
  search: svg('<circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3.3 3.3"/>'),
  plus: svg('<path d="M8 3v10M3 8h10"/>'),
  pin: svg('<path d="M9.8 2.2 13.8 6.2l-1.4 1.4-.9-.3-2.4 2.4.5 1.8-1.2 1.2-2.6-2.6L3 13l-.7-.7 2.9-2.8-2.6-2.6 1.2-1.2 1.8.5 2.4-2.4-.3-.9 1.4-1.4Z"/>'),
  code: svg('<path d="m5.5 4.5-3 3.5 3 3.5M10.5 4.5l3 3.5-3 3.5M8.8 3.2l-1.6 9.6"/>'),
  refresh: svg('<path d="M13.2 8a5.2 5.2 0 1 1-1.4-3.6"/><path d="M13.5 2.5v2.8h-2.8"/>'),
  copy: svg('<rect x="5.5" y="5.5" width="8" height="8" rx="1.4"/><path d="M10.5 5.5V3.8A1.3 1.3 0 0 0 9.2 2.5H3.8A1.3 1.3 0 0 0 2.5 3.8v5.4a1.3 1.3 0 0 0 1.3 1.3h1.7"/>'),
  external: svg('<path d="M9.5 2.5h4v4M13.5 2.5 7.5 8.5M12.5 9.5v3a1 1 0 0 1-1 1h-8a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1h3"/>'),
  lock: svg('<rect x="3.5" y="7" width="9" height="6.5" rx="1.5"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2"/>'),
  cloud: svg('<path d="M4.5 12.2h7.4a2.6 2.6 0 0 0 .5-5.15A4 4 0 0 0 4.8 6.2a2.9 2.9 0 0 0-.3 6Z"/>'),
  help: svg('<circle cx="8" cy="8" r="5.8"/><path d="M6.3 6.3a1.8 1.8 0 1 1 2.7 1.5c-.6.4-1 .8-1 1.5"/><path d="M8 11.4h.01"/>'),
  check: svg('<path d="m3.5 8.2 3 3 6-6.4"/>'),
  warn: svg('<path d="M8 2.4 14 13H2L8 2.4Z"/><path d="M8 6.5v3M8 11.2h.01"/>'),
  monitor: svg('<rect x="2" y="2.8" width="12" height="8.2" rx="1.3"/><path d="M5.5 13.5h5M8 11v2.5"/>'),
  tablet: svg('<rect x="2.2" y="3" width="11.6" height="10" rx="1.4"/><path d="M11.5 8h.01"/>'),
  phone: svg('<rect x="4.5" y="2" width="7" height="12" rx="1.4"/><path d="M7.3 11.8h1.4"/>'),
  chat: svg('<path d="M3 4.2A1.7 1.7 0 0 1 4.7 2.5h6.6A1.7 1.7 0 0 1 13 4.2v5.1A1.7 1.7 0 0 1 11.3 11H6.5L3.5 13.5V11H4.7A1.7 1.7 0 0 1 3 9.3V4.2Z"/>'),
  edit: svg('<path d="M11.4 2.6a1.5 1.5 0 0 1 2.1 2.1L6.2 12l-3 .8.8-3 7.4-7.2Z"/>'),
  trash: svg('<path d="M3 4.5h10M6 4.5V3.3a.8.8 0 0 1 .8-.8h2.4a.8.8 0 0 1 .8.8v1.2M4.5 4.5l.6 8.3a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.3"/>'),
  more: svg('<circle cx="3.5" cy="8" r="1.1" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r="1.1" fill="currentColor" stroke="none"/><circle cx="12.5" cy="8" r="1.1" fill="currentColor" stroke="none"/>'),
  close: svg('<path d="m4 4 8 8M12 4l-8 8"/>'),
};

interface StandaloneBoot {
  hostMode?: 'codex' | 'standalone';
  token?: string;
}

const standaloneBoot = (window as any).__DS_STANDALONE__ as StandaloneBoot | undefined;
const isStandaloneMode = Boolean(standaloneBoot?.token);
const standaloneHostMode = standaloneBoot?.hostMode || 'codex';
const hostAppLabel = standaloneHostMode === 'codex' ? 'Codex' : 'AI';
const pasteShortcutLabel = /mac/i.test(navigator.platform || navigator.userAgent) ? '⌘V' : 'Ctrl+V';

function createStandaloneClient(token: string) {
  let themeHandler: ((ctx: any) => void) | null = null;
  const mq = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: dark)')
    : null;
  const getTheme = () => (mq && mq.matches ? 'dark' : 'light');

  return {
    ontoolinput: () => {},
    ontoolresult: (_res: any) => {},
    set onhostcontextchanged(fn: (ctx: any) => void) {
      themeHandler = fn;
    },
    async connect() {
      if (mq && typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', () => {
          if (themeHandler) themeHandler({ theme: getTheme() });
        });
      }
    },
    getHostCapabilities() {
      return { message: false, updateModelContext: false };
    },
    getHostContext() {
      return { theme: getTheme() };
    },
    async callServerTool({ name, arguments: args }: { name: string; arguments?: Record<string, unknown> }) {
      const resp = await fetch('/__ds__/tool', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-DS-Token': token,
        },
        body: JSON.stringify({ name, arguments: args || {} }),
      });
      return resp.json();
    },
    async sendMessage(_msg: any) {
      return { isError: true };
    },
    async updateModelContext(_ctx: any) {
      return { isError: true };
    },
    async openLink(_opts: any) {
      return { isError: true };
    },
  };
}

const app: any = isStandaloneMode
  ? createStandaloneClient(standaloneBoot!.token!)
  : new App({ name: 'Design Studio', version: '1.5.0' }, {}, { autoResize: false });

const declaredSurface = (window as any).__DS_SURFACE__ as ('global' | 'conversation' | undefined);

let snapshot: CanvasSnapshot | null = null;
let surfaceMode: 'global' | 'conversation' = declaredSurface || 'conversation';
let isDraftConversation = false;
let globalView: 'home' | 'preview' = 'home';
let homeTab: 'prototypes' | 'specs' | 'changelog' | 'settings' = 'prototypes';
let homeQuery = '';
let pinnedConversationId: string | null = null;
let pinnedSource: 'none' | 'detected' | 'manual' | 'exact' = 'none';
let annotateMode = false;
let pinDrawerOpen = false;
let tokenPanelOpen = false;
let convPopoverOpen = false;
let moreMenuOpen = false;
let calibratePopoverOpen = false;
let hiddenTabsOpen = false;
let tabMenuPath: string | null = null;
let specOpenedFromLibrary = false;
let selectedBriefSpecIds = new Set<string>();
let briefSyncing = false;
let pendingPick: PickedElement | null = null;
let editingPinId: string | null = null;
let editingPinPagePath: string | null = null;
let editingPinStatus: 'open' | 'sent' = 'open';
let pendingFocusSelector: string | null = null;
let sse: EventSource | null = null;
let sseOrigin: string | null = null;
let reloadCounter = 0;
let openModalVisible = false;
let modalKind: 'file' | 'spec-root' = 'file';
let openModalTab: 'recent' | 'browse' = 'recent';
let specModalTab: 'remote' | 'local' = 'remote';
let remoteFormUrl = '';
let remoteFormBranch = '';
let remoteFormSubpath = '';
let remoteFormToken = '';
let remoteFormAdvOpen = false;
let remoteConnecting = false;
let remoteChecking = false;
let remoteSyncingId: string | null = null;
let autoCheckTriggered = false;
let pluginCheckingUpdate = false;
let pluginInstallingUpdate = false;
let pluginAutoCheckTriggered = false;
let specChangelogData: SpecChangelogPayload | null = null;
let browseData: BrowseResult | null = null;
let browseQuery = '';
let browseError = '';
let browseNotice = '';
let nativePicking = false;
let specGuideOpen = false;

const rootEl = document.getElementById('app')!;
rootEl.innerHTML = `
  <div class="ds-root">
    <!-- Global Home Lobby -->
    <div id="ds-home" class="ds-home ds-hidden">
      <aside class="ds-rail">
        <div class="ds-brand">
          <div class="ds-brand-mark">${ICONS.brand}</div>
          <div class="ds-brand-text">
            <div class="ds-brand-name-row">
              <span class="ds-brand-name">Design Studio</span>
              <button type="button" id="ds-brand-ver" class="ds-ver-pill ds-tnum" title="查看版本更新日志">v1.0.0</button>
            </div>
            <span class="ds-brand-sub">规范驱动原型工作台</span>
          </div>
        </div>
        <nav class="ds-rail-nav">
          <button type="button" class="ds-rail-btn is-active" data-home-tab="prototypes">
            ${ICONS.grid}<span>全部原型</span><span id="ds-count-protos" class="ds-rail-count ds-tnum">0</span>
          </button>
          <button type="button" class="ds-rail-btn" data-home-tab="specs">
            ${ICONS.book}<span>设计规范</span><span id="ds-specs-update-dot" class="ds-update-dot ds-hidden" title="设计规范有新版本可更新"></span><span id="ds-count-specs" class="ds-rail-count ds-tnum">0</span>
          </button>
          <button type="button" class="ds-rail-btn" data-home-tab="changelog">
            ${ICONS.history}<span>更新日志</span><span id="ds-plugin-update-dot" class="ds-update-dot ds-hidden" title="Design Studio 有新版本"></span><span id="ds-nav-ver" class="ds-rail-count ds-tnum">v1.0.0</span>
          </button>
          <button type="button" class="ds-rail-btn" data-home-tab="settings">
            ${ICONS.settings}<span>设置</span>
          </button>
        </nav>
        <div class="ds-rail-foot">
          <button id="ds-home-back-canvas" class="ds-btn ds-btn-primary ds-hidden" type="button" style="width:100%;margin-bottom:8px">${ICONS.monitor}<span>返回当前画布</span></button>
          <button id="ds-home-open-local" class="ds-btn" type="button" style="width:100%">${ICONS.folder}<span>打开本地 HTML</span></button>
        </div>
      </aside>

      <main class="ds-home-main">
        <div id="ds-home-inner" class="ds-home-inner"></div>
      </main>
    </div>

    <!-- Studio Preview (Global Layer 2 & Conversation Mode) -->
    <div id="ds-studio" class="ds-studio ds-hidden">
      <div id="ds-topbar" class="ds-topbar">
        <div class="ds-group ds-topbar-left">
          <button id="ds-btn-back" class="ds-btn ds-btn-ghost ds-hidden" type="button">${ICONS.arrowLeft}<span>返回</span></button>
          <span id="ds-back-div" class="ds-vdiv ds-hidden"></span>
          <span id="ds-studio-title" class="ds-studio-title ds-hidden"></span>
          <span id="ds-studio-archived" class="ds-archived-chip ds-hidden">已归档</span>
          <button id="ds-conv-lock" class="ds-conv-lock ds-hidden" type="button" title="已锁定当前对话"></button>
        </div>
        <div class="ds-group ds-topbar-center">
          <div id="ds-vp-seg" class="ds-seg"></div>
        </div>
        <div class="ds-group ds-topbar-right">
          <button id="ds-token-badge" class="ds-badge is-muted" type="button" title="查看当前页规范体检详情或打开规范手册">检查中</button>
          <button id="ds-btn-back-proto" class="ds-btn ds-btn-primary ds-hidden" type="button">${ICONS.arrowLeft}<span>返回原型</span></button>
          <button id="ds-btn-locate-conv" class="ds-btn ds-hidden" type="button" title="查看所属对话并继续聊">${ICONS.chat}<span>定位对话</span></button>
          <button id="ds-btn-annotate" class="ds-btn ds-btn-annotate" type="button" title="开启后可在页面上点击插钉子提修改意见">${ICONS.pin}<span>批注</span></button>
          <button id="ds-btn-reveal" class="ds-btn" type="button" title="在访达中定位当前 HTML 文件">${ICONS.external}<span>定位文件</span></button>
          <button id="ds-btn-source" class="ds-btn" type="button" title="在侧边栏打开源码">${ICONS.code}<span>源码</span></button>
          <button id="ds-btn-more" class="ds-btn ds-btn-ghost ds-btn-icon ds-hidden" type="button" title="更多操作">${ICONS.more}</button>
          <button id="ds-btn-refresh" class="ds-btn ds-btn-ghost ds-btn-icon" type="button" title="刷新预览">${ICONS.refresh}</button>
        </div>
      </div>

      <div id="ds-tabs" class="ds-tabs"></div>

      <div id="ds-annotate-banner" class="ds-annotate-banner ds-hidden">
        <span>批注模式已开启：鼠标悬停选中区域，点击插下钉子写修改意见</span>
        <button id="ds-banner-exit" type="button">切回正常点击</button>
      </div>

      <div id="ds-stage" class="ds-stage is-fit">
        <div id="ds-empty" class="ds-empty">
          <div id="ds-empty-hidden-banner" class="ds-empty-hidden-banner ds-hidden"></div>
          <h2 id="ds-empty-title">开始本轮原型设计</h2>
          <p id="ds-empty-desc"></p>
          <div id="ds-empty-specs" class="ds-brief-grid"></div>
          <div id="ds-brief-status" class="ds-brief-status ds-hidden"></div>
          <div id="ds-empty-actions" class="ds-empty-actions"></div>
        </div>
        <div id="ds-frame-shell" class="ds-frame-shell ds-hidden">
          <iframe id="ds-iframe" class="ds-iframe" sandbox="allow-scripts allow-same-origin allow-forms allow-modals"></iframe>
        </div>
        <span id="ds-zoom-pill" class="ds-zoom-pill ds-tnum ds-hidden"></span>
      </div>

      <div id="ds-pinbar" class="ds-pinbar ds-hidden">
        <div id="ds-pinlist" class="ds-pinlist ds-hidden"></div>
        <div class="ds-pinbar-main">
          <div class="ds-group">
            <button id="ds-pin-toggle-list" class="ds-btn" type="button">待发 0 条 ▾</button>
            <span id="ds-pin-mounted-pill" class="ds-mounted-pill ds-hidden" title="已自动挂载到左侧聊天输入框，你可以直接去左边补充说明后发送，或点右侧按钮直接发给 AI">
              <span class="ds-brief-dot"></span><span>已挂到左侧输入框</span>
            </span>
          </div>
          <div class="ds-group">
            <button id="ds-pin-clear" class="ds-btn ds-btn-ghost" type="button">清空待发</button>
            <button id="ds-pin-resolve-all" class="ds-btn ds-hidden" type="button">${ICONS.check}<span>全部验收通过</span></button>
            <button id="ds-pin-send" class="ds-btn ds-btn-primary" type="button">发给 AI 修改 →</button>
          </div>
        </div>
      </div>
    </div>

    <div id="ds-token-panel" class="ds-token-panel ds-hidden">
      <div class="ds-token-head">
        <div class="ds-group">
          <span id="ds-token-panel-title">规范体检</span>
          <span id="ds-token-spec-chip" class="ds-pill">当前规范</span>
        </div>
        <button id="ds-token-close" class="ds-btn ds-btn-ghost ds-btn-icon" type="button">${ICONS.close}</button>
      </div>
      <div id="ds-token-list" class="ds-token-list"></div>
      <div id="ds-token-foot" class="ds-token-foot">
        <button id="ds-token-open-spec" class="ds-btn" type="button">${ICONS.book}<span>查看规范手册</span></button>
        <button id="ds-token-fix" class="ds-btn ds-btn-primary" type="button">发给 AI 修复</button>
      </div>
    </div>

    <div id="ds-conv-popover" class="ds-conv-popover ds-hidden">
      <div class="ds-conv-pop-head">
        <div class="ds-group">
          <span>所属对话</span>
          <span id="ds-conv-pop-status" class="ds-pill">进行中</span>
        </div>
        <button id="ds-conv-pop-close" class="ds-btn ds-btn-ghost ds-btn-icon" type="button">${ICONS.close}</button>
      </div>
      <div id="ds-conv-pop-body"></div>
    </div>

    <div id="ds-more-menu" class="ds-more-menu ds-hidden">
      <button id="ds-more-copy-path" class="ds-menu-item" type="button">${ICONS.copy}<span>复制文件路径</span></button>
      <button id="ds-more-open-spec" class="ds-menu-item" type="button">${ICONS.book}<span>查看当前规范手册</span></button>
    </div>

    <div id="ds-tab-menu" class="ds-tab-menu ds-hidden">
      <button id="ds-tmenu-close" class="ds-menu-item" type="button">${ICONS.close}<span>收起此标签</span></button>
      <button id="ds-tmenu-close-others" class="ds-menu-item" type="button">${ICONS.grid}<span>关闭其他标签</span></button>
      <div class="ds-menu-sep"></div>
      <button id="ds-tmenu-reveal" class="ds-menu-item" type="button">${ICONS.external}<span>在访达中定位文件</span></button>
    </div>

    <div id="ds-hidden-tabs-popover" class="ds-hidden-tabs-popover ds-hidden">
      <div class="ds-conv-pop-head">
        <span id="ds-hidden-tabs-title">已收起的页面</span>
        <div class="ds-group">
          <button id="ds-btn-restore-all" class="ds-link-btn" type="button">全部恢复</button>
          <button id="ds-hidden-tabs-close" class="ds-btn ds-btn-ghost ds-btn-icon" type="button">${ICONS.close}</button>
        </div>
      </div>
      <div class="ds-cal-desc">以下页面仅从画布隐藏，本地文件仍完好保留，点击即可恢复显示：</div>
      <div id="ds-hidden-tabs-list" class="ds-hidden-tabs-list"></div>
    </div>

    <div id="ds-calibrate-popover" class="ds-calibrate-popover ds-hidden">
      <div class="ds-conv-pop-head">
        <span>校准当前对话</span>
        <button id="ds-cal-close" class="ds-btn ds-btn-ghost ds-btn-icon" type="button">${ICONS.close}</button>
      </div>
      <div class="ds-cal-desc">手动打开面板时若自动识别的不是左侧正在聊的对话，点选下方对应对话即可锁定：</div>
      <div id="ds-cal-list" class="ds-cal-list"></div>
    </div>

    <div id="ds-comment-popover" class="ds-popover ds-hidden">
      <div class="ds-popover-title">
        <span id="ds-popover-label">添加批注</span>
        <button id="ds-popover-close" class="ds-btn ds-btn-ghost ds-btn-icon" type="button">${ICONS.close}</button>
      </div>
      <div id="ds-target-preview" class="ds-target-preview"></div>
      <textarea id="ds-comment-input" class="ds-textarea" placeholder="写下你想怎么改这里（例如：把这个按钮改成次级线框样式）"></textarea>
      <div class="ds-popover-actions">
        <div class="ds-group">
          <button id="ds-comment-delete" class="ds-btn ds-btn-ghost ds-btn-danger ds-hidden" type="button">${ICONS.trash}<span>删除</span></button>
          <button id="ds-comment-resolve" class="ds-btn ds-btn-ghost ds-hidden" type="button">${ICONS.check}<span>验收通过</span></button>
        </div>
        <div class="ds-group">
          <button id="ds-comment-cancel" class="ds-btn" type="button">取消</button>
          <button id="ds-comment-save" class="ds-btn ds-btn-primary" type="button">保存钉子</button>
        </div>
      </div>
    </div>

    <div id="ds-toast" class="ds-toast ds-hidden"></div>

    <div id="ds-open-modal" class="ds-modal-backdrop ds-hidden">
      <div class="ds-modal" role="dialog" aria-label="打开本地路径">
        <div class="ds-modal-head">
          <span id="ds-modal-title">打开本地 HTML 原型</span>
          <button id="ds-open-close" class="ds-btn ds-btn-icon" type="button">${ICONS.close}</button>
        </div>
        <div id="ds-modal-pathbar" class="ds-modal-pathbar">
          <input id="ds-path-input" class="ds-input" type="text" placeholder="粘贴路径，回车确认" />
          <button id="ds-path-go" class="ds-btn ds-btn-primary" type="button">确定</button>
        </div>
        <div id="ds-modal-tabs" class="ds-modal-tabs">
          <button id="ds-mtab-recent" class="ds-modal-tab is-active" type="button">最近 &amp; 项目内</button>
          <button id="ds-mtab-browse" class="ds-modal-tab" type="button">浏览文件夹</button>
        </div>
        <div id="ds-open-body" class="ds-modal-body"></div>
      </div>
    </div>

    <div id="ds-spec-cl-modal" class="ds-modal-backdrop ds-hidden">
      <div class="ds-modal ds-modal-wide" role="dialog" aria-label="设计规范更新记录">
        <div class="ds-modal-head">
          <div class="ds-group">
            <span id="ds-spec-cl-title">规范更新记录</span>
            <span id="ds-spec-cl-ver" class="ds-pill is-accent ds-tnum ds-hidden"></span>
          </div>
          <button id="ds-spec-cl-close" class="ds-btn ds-btn-icon" type="button">${ICONS.close}</button>
        </div>
        <div id="ds-spec-cl-body" class="ds-modal-body"></div>
      </div>
    </div>
  </div>
`;

const homeEl = document.getElementById('ds-home')!;
const homeInnerEl = document.getElementById('ds-home-inner')!;
const brandVerEl = document.getElementById('ds-brand-ver') as HTMLButtonElement;
const navVerEl = document.getElementById('ds-nav-ver')!;
const countProtosEl = document.getElementById('ds-count-protos')!;
const countSpecsEl = document.getElementById('ds-count-specs')!;
const specsUpdateDotEl = document.getElementById('ds-specs-update-dot')!;
const pluginUpdateDotEl = document.getElementById('ds-plugin-update-dot')!;
const specClModalEl = document.getElementById('ds-spec-cl-modal')!;
const specClTitleEl = document.getElementById('ds-spec-cl-title')!;
const specClVerEl = document.getElementById('ds-spec-cl-ver')!;
const specClBodyEl = document.getElementById('ds-spec-cl-body')!;
const studioEl = document.getElementById('ds-studio')!;
const topbarEl = document.getElementById('ds-topbar')!;
const backBtnEl = document.getElementById('ds-btn-back') as HTMLButtonElement;
const backDivEl = document.getElementById('ds-back-div')!;
const studioTitleEl = document.getElementById('ds-studio-title')!;
const studioArchivedEl = document.getElementById('ds-studio-archived')!;
const convLockEl = document.getElementById('ds-conv-lock') as HTMLButtonElement;
const vpSegEl = document.getElementById('ds-vp-seg')!;
const tokenBadgeEl = document.getElementById('ds-token-badge') as HTMLButtonElement;
const backProtoBtnEl = document.getElementById('ds-btn-back-proto') as HTMLButtonElement;
const locateConvBtnEl = document.getElementById('ds-btn-locate-conv') as HTMLButtonElement;
const annotateBtnEl = document.getElementById('ds-btn-annotate') as HTMLButtonElement;
const revealBtnEl = document.getElementById('ds-btn-reveal') as HTMLButtonElement;
const sourceBtnEl = document.getElementById('ds-btn-source') as HTMLButtonElement;
const moreBtnEl = document.getElementById('ds-btn-more') as HTMLButtonElement;
const refreshBtnEl = document.getElementById('ds-btn-refresh') as HTMLButtonElement;
const tabsEl = document.getElementById('ds-tabs')!;
const annotateBannerEl = document.getElementById('ds-annotate-banner')!;
const stageEl = document.getElementById('ds-stage')!;
const emptyEl = document.getElementById('ds-empty')!;
const emptyHiddenBannerEl = document.getElementById('ds-empty-hidden-banner')!;
const emptyTitleEl = document.getElementById('ds-empty-title')!;
const emptyDescEl = document.getElementById('ds-empty-desc')!;
const emptySpecsEl = document.getElementById('ds-empty-specs')!;
const briefStatusEl = document.getElementById('ds-brief-status')!;
const emptyActionsEl = document.getElementById('ds-empty-actions')!;
const frameShellEl = document.getElementById('ds-frame-shell')!;
const iframeEl = document.getElementById('ds-iframe') as HTMLIFrameElement;
const zoomPillEl = document.getElementById('ds-zoom-pill')!;
const tokenPanelEl = document.getElementById('ds-token-panel')!;
const tokenSpecChipEl = document.getElementById('ds-token-spec-chip')!;
const tokenListEl = document.getElementById('ds-token-list')!;
const tokenFootEl = document.getElementById('ds-token-foot')!;
const tokenOpenSpecBtnEl = document.getElementById('ds-token-open-spec') as HTMLButtonElement;
const tokenFixBtnEl = document.getElementById('ds-token-fix') as HTMLButtonElement;
const convPopoverEl = document.getElementById('ds-conv-popover')!;
const convPopStatusEl = document.getElementById('ds-conv-pop-status')!;
const convPopBodyEl = document.getElementById('ds-conv-pop-body')!;
const moreMenuEl = document.getElementById('ds-more-menu')!;
const moreCopyPathBtnEl = document.getElementById('ds-more-copy-path') as HTMLButtonElement;
const moreOpenSpecBtnEl = document.getElementById('ds-more-open-spec') as HTMLButtonElement;
const tabMenuEl = document.getElementById('ds-tab-menu')!;
const tabMenuCloseBtnEl = document.getElementById('ds-tmenu-close') as HTMLButtonElement;
const tabMenuCloseOthersBtnEl = document.getElementById('ds-tmenu-close-others') as HTMLButtonElement;
const tabMenuRevealBtnEl = document.getElementById('ds-tmenu-reveal') as HTMLButtonElement;
const hiddenTabsPopoverEl = document.getElementById('ds-hidden-tabs-popover')!;
const hiddenTabsTitleEl = document.getElementById('ds-hidden-tabs-title')!;
const hiddenTabsListEl = document.getElementById('ds-hidden-tabs-list')!;
const calibratePopoverEl = document.getElementById('ds-calibrate-popover')!;
const calListEl = document.getElementById('ds-cal-list')!;
const commentPopoverEl = document.getElementById('ds-comment-popover')!;
const popoverLabelEl = document.getElementById('ds-popover-label')!;
const targetPreviewEl = document.getElementById('ds-target-preview')!;
const commentInputEl = document.getElementById('ds-comment-input') as HTMLTextAreaElement;
const commentDeleteBtnEl = document.getElementById('ds-comment-delete') as HTMLButtonElement;
const commentResolveBtnEl = document.getElementById('ds-comment-resolve') as HTMLButtonElement;
const commentSaveBtnEl = document.getElementById('ds-comment-save') as HTMLButtonElement;
const pinbarEl = document.getElementById('ds-pinbar')!;
const pinListEl = document.getElementById('ds-pinlist')!;
const pinToggleListBtnEl = document.getElementById('ds-pin-toggle-list') as HTMLButtonElement;
const pinMountedPillEl = document.getElementById('ds-pin-mounted-pill')!;
const pinClearBtnEl = document.getElementById('ds-pin-clear') as HTMLButtonElement;
const pinResolveAllBtnEl = document.getElementById('ds-pin-resolve-all') as HTMLButtonElement;
const pinSendBtnEl = document.getElementById('ds-pin-send') as HTMLButtonElement;
const toastEl = document.getElementById('ds-toast')!;
const openModalEl = document.getElementById('ds-open-modal')!;
const modalTitleEl = document.getElementById('ds-modal-title')!;
const modalPathbarEl = document.getElementById('ds-modal-pathbar')!;
const modalTabsEl = document.getElementById('ds-modal-tabs')!;
const pathInputEl = document.getElementById('ds-path-input') as HTMLInputElement;
const openBodyEl = document.getElementById('ds-open-body')!;
const mtabRecentEl = document.getElementById('ds-mtab-recent')!;
const mtabBrowseEl = document.getElementById('ds-mtab-browse')!;

const thumbObserver = new ResizeObserver((entries) => {
  for (const entry of entries) {
    const el = entry.target as HTMLElement;
    const w = entry.contentRect.width;
    if (w > 0) {
      el.style.setProperty('--thumb-scale', (w / 1280).toFixed(4));
    }
  }
});

let toastTimer: number | undefined;
function showToast(msg: string) {
  toastEl.textContent = msg;
  toastEl.classList.remove('ds-hidden');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toastEl.classList.add('ds-hidden'), 2600);
}

function escapeHtml(s: string) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatShortTime(ms: number) {
  if (!ms) return '';
  const d = new Date(ms);
  const now = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  if (d.toDateString() === now.toDateString()) {
    return `今天 ${hh}:${mm}`;
  }
  return `${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm}`;
}

function scopeParams() {
  return {
    surfaceMode,
    ...(surfaceMode === 'conversation' && isDraftConversation ? { draft: true } : {}),
    ...(surfaceMode === 'conversation' && !isDraftConversation && pinnedConversationId
      ? {
          conversationId: pinnedConversationId,
          ...(pinnedSource !== 'none' ? { pinnedSource } : {}),
        }
      : {}),
  };
}

function applyHostTheme(ctx: any) {
  if (!ctx) return;
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
}

function syncSse(origin: string | undefined) {
  if (!origin || sseOrigin === origin) return;
  sseOrigin = origin;
  if (sse) {
    sse.close();
    sse = null;
  }
  try {
    const query = isStandaloneMode ? '?client=standalone' : '';
    sse = new EventSource(`${origin}/__ds__/events${query}`);
    sse.addEventListener('reload', (ev) => {
      let reason = '';
      try {
        reason = JSON.parse((ev as MessageEvent).data || '{}')?.reason || '';
      } catch {}
      if (isStandaloneMode && (reason === 'tool-open' || reason === 'tool-tabs')) {
        surfaceMode = 'conversation';
        globalView = 'preview';
        specOpenedFromLibrary = false;
        pinnedConversationId = null;
        pinnedSource = 'none';
        void refreshSnapshotAndFrame().then(() => {
          showToast(reason === 'tool-open' ? `${hostAppLabel} 已更新画布` : `${hostAppLabel} 已更新画布标签`);
        });
        return;
      }
      refreshSnapshotAndFrame();
    });
  } catch (err) {
    console.warn('[design-studio] SSE unavailable:', err);
  }
}

function postToIframe(msg: unknown) {
  if (!iframeEl.contentWindow) return;
  iframeEl.contentWindow.postMessage(msg, '*');
}

function syncIframeState() {
  postToIframe({ type: 'design-studio:set-mode', mode: surfaceMode === 'conversation' && annotateMode ? 'annotate' : 'browse' });
  const pins = surfaceMode === 'conversation' && snapshot?.previewKind === 'page' ? (snapshot.pins || []) : [];
  postToIframe({
    type: 'design-studio:render-pins',
    pins: pins.map((p) => ({ ...p, active: p.id === editingPinId })),
  });
}

function updateFrameScaling() {
  if (!snapshot) return;
  const presets = snapshot.viewports || [];
  const vp = presets.find((v) => v.id === snapshot!.viewport) || presets[0];

  if (!vp || !vp.width || !vp.height) {
    stageEl.classList.add('is-fit');
    frameShellEl.style.width = '';
    frameShellEl.style.height = '';
    frameShellEl.style.transform = '';
    frameShellEl.style.marginBottom = '';
    zoomPillEl.classList.add('ds-hidden');
    return;
  }

  stageEl.classList.remove('is-fit');
  const availW = Math.max(240, stageEl.clientWidth - 32);
  const scale = Math.min(1, availW / vp.width);
  frameShellEl.style.width = `${vp.width}px`;
  frameShellEl.style.height = `${vp.height}px`;
  frameShellEl.style.transform = scale < 1 ? `scale(${scale.toFixed(4)})` : '';
  frameShellEl.style.marginBottom = scale < 1 ? `${-Math.round(vp.height * (1 - scale))}px` : '';

  zoomPillEl.textContent = scale < 1 ? `${vp.label} · ${Math.round(scale * 100)}%` : vp.label;
  zoomPillEl.classList.remove('ds-hidden');
}

function renderOnboardingCard() {
  return `
    <div class="ds-panel-card">
      <div class="ds-panel-head">
        <div>
          <h2>3 步开始用 Design Studio</h2>
          <p class="ds-panel-sub">第一次打开，或者分享给团队同事时，按这三步就能跑通完整流程</p>
        </div>
      </div>
      <div class="ds-guide-steps">
        <div class="ds-guide-step">
          <span class="ds-guide-num ds-tnum">1</span>
          <strong>导入设计规范</strong>
          <span>在左侧「设计规范」里添加你导出的规范文件夹，全项目通用。</span>
        </div>
        <div class="ds-guide-step">
          <span class="ds-guide-num ds-tnum">2</span>
          <strong>开聊前勾选本次规范</strong>
          <span>新建对话并打开右侧 Design Studio，按需勾选 1 套或多套规范（如 H5 + POS + 后台），直接聊需求出稿。</span>
        </div>
        <div class="ds-guide-step">
          <span class="ds-guide-num ds-tnum">3</span>
          <strong>看设计、打钉子改稿</strong>
          <span>生成后每页自动匹配对应规范与画幅，直接在画面上插钉子写意见，发给 AI 定点修改。</span>
        </div>
      </div>
    </div>
  `;
}

function renderSpecSourceGuide() {
  return `
    <div class="ds-panel-card ds-spec-guide">
      <div class="ds-panel-head">
        <div>
          <h2>设计规范从哪里来？怎么保持最新？</h2>
          <p class="ds-panel-sub">支持团队在线订阅与本地规范目录双轨使用；全流程只读引用，绝不改动原始规范文件</p>
        </div>
        ${snapshot && snapshot.specs.length > 0 ? '<button type="button" class="ds-btn ds-btn-sm ds-btn-ghost" id="ds-btn-close-spec-guide">收起说明</button>' : ''}
      </div>
      <div class="ds-source-grid">
        <div class="ds-source-card">
          <span class="ds-source-tag">来源 1 · 团队推荐</span>
          <strong>在线订阅 GitHub 规范库</strong>
          <p>粘贴团队规范仓库链接即可精准只同步规范目录，平时离线秒开；设计师发布新版本时自动温和提醒，一键更新到全团队最新。</p>
        </div>
        <div class="ds-source-card">
          <span class="ds-source-tag">来源 2 · Claude Design</span>
          <strong>导入本地导出的规范包</strong>
          <p>把从 Claude Design 导出的规范文件夹放进 <code>文稿/设计规范</code>，或点「添加规范源 → 本地文件夹」选中即可立即识别。</p>
        </div>
        <div class="ds-source-card">
          <span class="ds-source-tag">来源 3 · 自建规范</span>
          <strong>用 AI 整理自己的项目规范</strong>
          <p>文件夹内含入口说明文档（如 <code>01-AI入口.md</code> / <code>README.md</code>）和样式或组件清单（<code>tokens.json</code> / <code>manifest.json</code>）即可接入。</p>
        </div>
      </div>
      <div class="ds-spec-guide-foot">
        ${ICONS.check}
        <span>支持同一需求同时混用多套规范（如商家后台 + POS + H5）；在线订阅生效后会自动隐藏旧版同名本地规范，防止误用过期版本。</span>
      </div>
    </div>
  `;
}

function renderSpecChangelogModal() {
  if (!specChangelogData) {
    specClModalEl.classList.add('ds-hidden');
    return;
  }
  const d = specChangelogData;
  specClTitleEl.textContent = `${d.name} · 更新记录`;
  if (d.specVersion) {
    specClVerEl.textContent = d.specVersion;
    specClVerEl.classList.remove('ds-hidden');
  } else {
    specClVerEl.classList.add('ds-hidden');
  }

  const entries = d.changelog || [];
  if (!entries.length) {
    specClBodyEl.innerHTML = '<div style="font-size:12px;color:var(--ds-text-muted)">该规范暂未附带更新记录文档（更新记录.md）。</div>';
  } else {
    specClBodyEl.innerHTML = `
      <div class="ds-spec-cl-list">
        ${entries.map((ent, idx) => `
          <div class="ds-spec-cl-item ${idx === 0 ? 'is-latest' : ''}">
            <div class="ds-spec-cl-head">
              <div class="ds-group">
                <span class="ds-spec-cl-ver ds-tnum">${escapeHtml(ent.version)}</span>
                ${idx === 0 ? '<span class="ds-pill is-accent">当前版本</span>' : ''}
                <strong class="ds-spec-cl-name">${escapeHtml(ent.title)}</strong>
              </div>
              ${ent.date ? `<span class="ds-rel-date ds-tnum">${escapeHtml(ent.date)}</span>` : ''}
            </div>
            ${ent.summary ? `<p class="ds-spec-cl-summary">${escapeHtml(ent.summary)}</p>` : ''}
            ${ent.items.length ? `<ul class="ds-spec-cl-bullets">${ent.items.map((it) => `<li>${escapeHtml(it)}</li>`).join('')}</ul>` : ''}
          </div>
        `).join('')}
      </div>
    `;
  }
  specClModalEl.classList.remove('ds-hidden');
}

function renderPluginUpdateBanner() {
  const pu = snapshot?.pluginUpdate;
  if (!pu) return '';
  if (pu.status === 'applied' && pu.appliedVersion) {
    return `
      <div class="ds-remote-update-banner">
        <div class="ds-remote-update-main">
          <div class="ds-remote-update-title">
            <span class="ds-brief-dot"></span>
            <strong>Design Studio 已自动更新至 v${escapeHtml(pu.appliedVersion)}</strong>
            ${pu.previousVersion ? `<span class="ds-pill ds-tnum">v${escapeHtml(pu.previousVersion)} → v${escapeHtml(pu.appliedVersion)}</span>` : ''}
          </div>
          <div class="ds-remote-update-msg">${escapeHtml(pu.releaseNotes || (isStandaloneMode
            ? `重启 ${hostAppLabel} 或重开对话后即可使用新版本，你的个人设置、已订阅规范库和历史记录均完整保留。`
            : '重新打开面板即可使用新版本，你的个人设置、已订阅规范库和历史记录均完整保留。'))}</div>
        </div>
        <div class="ds-group">
          <button type="button" class="ds-btn ds-btn-sm" id="ds-btn-dismiss-plugin-upd">知道了</button>
        </div>
      </div>
    `;
  }
  if (pu.status === 'available' && pu.latestVersion) {
    return `
      <div class="ds-remote-update-banner">
        <div class="ds-remote-update-main">
          <div class="ds-remote-update-title">
            <span class="ds-brief-dot"></span>
            <strong>Design Studio 有新版本 v${escapeHtml(pu.latestVersion)}</strong>
            ${pu.releaseDate ? `<span class="ds-pill ds-tnum">${escapeHtml(pu.releaseDate)}</span>` : ''}
          </div>
          <div class="ds-remote-update-msg">${escapeHtml(pu.releaseNotes || '点击右侧一键无痛升级，不会影响个人配置与已订阅规范。')}</div>
        </div>
        <div class="ds-group">
          <button type="button" class="ds-btn ds-btn-primary" id="ds-btn-install-plugin-upd" ${pluginInstallingUpdate ? 'disabled' : ''}>
            ${ICONS.refresh}<span>${pluginInstallingUpdate ? '正在更新…' : '立即更新'}</span>
          </button>
        </div>
      </div>
    `;
  }
  return '';
}

function renderGlobalHome() {
  if (!snapshot) return;
  const verLabel = `v${snapshot.pluginMeta?.version || '1.0.0'}`;
  brandVerEl.textContent = verLabel;
  navVerEl.textContent = verLabel;
  countProtosEl.textContent = String(snapshot.conversations.length);
  countSpecsEl.textContent = String(snapshot.specs.length);
  specsUpdateDotEl.classList.toggle('ds-hidden', !snapshot.hasRemoteSpecUpdates);
  const puStatus = snapshot.pluginUpdate?.status;
  pluginUpdateDotEl.classList.toggle('ds-hidden', puStatus !== 'available' && puStatus !== 'applied');
  const homeBackCanvasBtn = document.getElementById('ds-home-back-canvas');
  if (homeBackCanvasBtn) {
    homeBackCanvasBtn.classList.toggle('ds-hidden', !isStandaloneMode);
  }

  document.querySelectorAll<HTMLElement>('[data-home-tab]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.homeTab === homeTab);
  });

  if (homeTab === 'prototypes') {
    const q = homeQuery.trim().toLowerCase();
    const list = (snapshot.conversations || []).filter((c) => {
      if (!q) return true;
      if (c.title.toLowerCase().includes(q)) return true;
      return c.artifacts.some((a) => a.title.toLowerCase().includes(q) || a.fileName.toLowerCase().includes(q));
    });

    const platShortMap: Record<'pc' | 'pos' | 'mobile', string> = {
      mobile: 'H5',
      pos: 'POS',
      pc: '后台',
    };

    const cardsHtml = list.map((c) => {
      const cover = c.artifacts[0];
      const coverUrl = cover?.url || '';
      const multiPlatLabel = c.platforms && c.platforms.length >= 2
        ? c.platforms.map((k) => platShortMap[k] || k).join(' · ')
        : '';
      return `
        <button type="button" class="ds-proto-card" data-open-conv="${escapeHtml(c.conversationId)}" data-open-conv-page="${escapeHtml(cover?.path || '')}">
          <div class="ds-thumb-wrap">
            ${coverUrl ? `<iframe class="ds-thumb-iframe" loading="lazy" tabindex="-1" sandbox="allow-scripts allow-same-origin" src="${escapeHtml(coverUrl)}"></iframe>` : ''}
            <div class="ds-thumb-shield"></div>
            <div class="ds-thumb-badges">
              ${c.archived ? '<span class="ds-glass-pill is-muted">已归档</span>' : ''}
              ${multiPlatLabel ? `<span class="ds-glass-pill">${escapeHtml(multiPlatLabel)}</span>` : ''}
              <span class="ds-glass-pill ds-tnum">${c.artifactCount > 0 ? `${c.artifactCount} 页` : `已收起 ${c.hiddenCount || 0} 页`}</span>
            </div>
          </div>
          <div class="ds-proto-foot">
            <div class="ds-proto-title" title="${escapeHtml(c.title)}">${escapeHtml(c.title)}</div>
            <div class="ds-proto-meta">
              <span class="ds-proto-dir">${escapeHtml(cover?.dirName || '')}</span>
              <span class="ds-proto-time ds-tnum">${formatShortTime(c.updatedAtMs)}</span>
            </div>
          </div>
        </button>
      `;
    }).join('');

    const bodyHtml = list.length
      ? `<div class="ds-card-grid">${cardsHtml}</div>`
      : `
        ${renderOnboardingCard()}
        <div class="ds-panel-card">
          <div class="ds-panel-head">
            <div>
              <h2>当前筛选下没有原型作品</h2>
              <p class="ds-panel-sub">你可以切换到「全部项目」、勾选「显示已归档」，或者直接打开本机已有的 HTML 文件预览</p>
            </div>
            <button type="button" class="ds-btn ds-btn-primary" id="ds-home-empty-open">${ICONS.folder}<span>打开本地 HTML</span></button>
          </div>
        </div>
      `;

    homeInnerEl.innerHTML = `
      <div class="ds-home-head">
        <div class="ds-home-title-wrap">
          <h1>全部原型</h1>
          <p>${isStandaloneMode ? `在 ${hostAppLabel} 中生成的交互式 HTML 原型项目，点击任意卡片进入全屏画布预览与打钉子` : '按需求自动归类的可交互 HTML 原型作品，点击任意卡片进入全屏演示'}</p>
        </div>
        <div class="ds-home-controls">
          <div class="ds-search-box">
            ${ICONS.search}
            <input id="ds-home-search" class="ds-input" type="text" value="${escapeHtml(homeQuery)}" placeholder="搜索原型或页面…" />
          </div>
          ${isStandaloneMode ? '' : `
          <div class="ds-seg" id="ds-scope-seg">
            <button type="button" class="ds-seg-btn ${snapshot.globalScopeFilter === 'project' ? 'is-active' : ''}" data-scope="project">当前项目</button>
            <button type="button" class="ds-seg-btn ${snapshot.globalScopeFilter === 'all' ? 'is-active' : ''}" data-scope="all">全部项目</button>
          </div>
          <label class="ds-archive-toggle">
            <input id="ds-chk-archived" type="checkbox" ${snapshot.globalIncludeArchived ? 'checked' : ''} />
            <span>显示已归档</span>
          </label>
          `}
        </div>
      </div>
      ${renderPluginUpdateBanner()}
      ${bodyHtml}
    `;

    thumbObserver.disconnect();
    homeInnerEl.querySelectorAll('.ds-thumb-wrap').forEach((el) => thumbObserver.observe(el));
    return;
  }

  if (homeTab === 'specs') {
    const platInfo: Record<'pc' | 'pos' | 'mobile', { label: string; icon: string }> = {
      pc: { label: '桌面后台', icon: ICONS.monitor },
      pos: { label: '收银 POS', icon: ICONS.tablet },
      mobile: { label: '移动 H5', icon: ICONS.phone },
    };

    const remoteSources = snapshot.remoteSpecSources || [];
    const updateSources = remoteSources.filter((r) => r.hasUpdate);
    const suppressed = snapshot.suppressedLocalSpecs || [];

    const updateBannerHtml = updateSources.length
      ? updateSources.map((src) => {
          const isSyncing = remoteSyncingId === src.id || remoteSyncingId === '__all__';
          const moreCount = Math.max(0, (src.pendingCommits?.length || 1) - 1);
          const msg = src.latestRemoteMessage || '远端设计规范有新版本可同步';
          return `
            <div class="ds-remote-update-banner">
              <div class="ds-remote-update-main">
                <div class="ds-remote-update-title">
                  <span class="ds-brief-dot"></span>
                  <strong>设计规范有更新</strong>
                  <span class="ds-pill">${escapeHtml(src.label)}${src.subpath ? ` · ${escapeHtml(src.subpath)}` : ''}</span>
                  ${moreCount > 0 ? `<span class="ds-remote-more ds-tnum">共 ${moreCount + 1} 处更新</span>` : ''}
                </div>
                <div class="ds-remote-update-msg">${escapeHtml(msg)}</div>
              </div>
              <div class="ds-group">
                <button type="button" class="ds-btn ds-btn-primary" data-sync-remote="${escapeHtml(src.id)}" ${isSyncing ? 'disabled' : ''}>
                  ${ICONS.refresh}<span>${isSyncing ? '正在更新…' : '一键更新'}</span>
                </button>
              </div>
            </div>
          `;
        }).join('')
      : '';

    const remoteStripHtml = remoteSources.length && !updateSources.length
      ? `<div class="ds-remote-strip">
          <div class="ds-remote-strip-left">
            ${ICONS.cloud}
            <span>已订阅在线规范库：</span>
            ${remoteSources.map((src) => {
              const statusText = src.lastError
                ? `检查失败`
                : (src.lastSyncedAt ? `已是最新 · ${formatShortTime(src.lastSyncedAt)}同步` : '已连接');
              return `<span class="ds-remote-chip ${src.lastError ? 'is-warn' : ''}" title="${escapeHtml(src.lastError || src.lastSyncedMessage || src.url)}"><strong>${escapeHtml(src.label)}</strong>${src.subpath ? ` (${escapeHtml(src.subpath)})` : ''} · ${escapeHtml(statusText)}</span>`;
            }).join('')}
          </div>
          <div class="ds-group">
            <button type="button" class="ds-link-btn" data-sync-remote="__all__" ${remoteSyncingId ? 'disabled' : ''}>${remoteSyncingId ? '同步中…' : '立即同步'}</button>
            <button type="button" class="ds-link-btn" id="ds-btn-manage-remotes">管理</button>
          </div>
        </div>`
      : '';

    const specCards = snapshot.specs.map((s) => {
      const plat = platInfo[s.platformKind] || platInfo.pc;
      const vpTags = s.viewports.filter((v) => v.width).map((v) => v.label).join(' · ') || '自适应';
      const isRemote = s.sourceType === 'remote';
      const sourceBadge = isRemote
        ? `<span class="ds-pill is-remote">${ICONS.cloud}<span>在线订阅</span></span>`
        : `<span class="ds-pill">${s.scope === 'project' ? '项目规范' : '本地目录'}</span>`;
      const verBadge = s.specVersion ? `<span class="ds-spec-ver-pill ds-tnum">${escapeHtml(s.specVersion)}</span>` : '';
      const metaSub = s.latestChangeTitle
        ? `最近更新${s.specUpdatedDate ? ` · ${s.specUpdatedDate}` : ''} · ${s.latestChangeTitle}`
        : (isRemote ? `来自在线库 ${s.remoteLabel}` : s.dir);
      return `
        <div class="ds-lib-card">
          <div class="ds-lib-banner is-${s.platformKind}">
            <span class="ds-lib-plat">${plat.icon}<span>${plat.label}</span></span>
            <div class="ds-lib-pills">
              ${verBadge}
              ${sourceBadge}
            </div>
          </div>
          <div class="ds-lib-body">
            <div class="ds-lib-name">${escapeHtml(s.name)}</div>
            <div class="ds-lib-tags">
              <span class="ds-lib-tag ds-tnum">${escapeHtml(vpTags)}</span>
              ${s.templateCount > 0 ? `<span class="ds-lib-tag ds-tnum">${s.templateCount} 个模板</span>` : ''}
              <span class="ds-lib-tag">${s.hasCheckTokens ? '支持自动规范体检' : '手工对照规范'}</span>
            </div>
            <div class="ds-lib-path" title="${escapeHtml(metaSub)}">${escapeHtml(metaSub)}</div>
          </div>
          <div class="ds-lib-foot">
            ${s.indexHtml ? `<button type="button" class="ds-btn ds-btn-primary" style="flex:1" data-view-spec="${escapeHtml(s.id)}" data-view-spec-html="${escapeHtml(s.indexHtml)}">${ICONS.book}<span>规范手册</span></button>` : ''}
            ${s.hasChangelog ? `<button type="button" class="ds-btn" data-view-spec-cl="${escapeHtml(s.id)}" title="查看这套设计规范的历史更新内容">${ICONS.history}<span>更新记录</span></button>` : ''}
            <button type="button" class="ds-btn ds-btn-icon" data-reveal-spec="${escapeHtml(s.dir)}" title="在访达中打开规范文件夹">${ICONS.folder}</button>
          </div>
        </div>
      `;
    }).join('');

    const suppressedNoteHtml = suppressed.length
      ? `<div class="ds-suppressed-note">
          <span>已自动隐藏 ${suppressed.length} 套旧版重复本地规范（原文件未删除），确保始终优先使用在线最新规范。</span>
          <button type="button" class="ds-link-btn" id="ds-btn-manage-remotes-2">去设置管理</button>
        </div>`
      : '';

    const showGuide = snapshot.specs.length === 0 || specGuideOpen;
    homeInnerEl.innerHTML = `
      <div class="ds-home-head">
        <div class="ds-home-title-wrap">
          <h1>设计规范库</h1>
          <p>支持在线订阅团队规范库与本地目录；开聊前可按需多选任意几套，画布自动按页匹配规范与画幅</p>
        </div>
        <div class="ds-home-controls">
          ${snapshot.specs.length > 0 ? `<button type="button" class="ds-btn ${specGuideOpen ? 'is-soft-active' : ''}" id="ds-btn-toggle-spec-guide">${ICONS.help}<span>规范从哪来</span></button>` : ''}
          ${remoteSources.length > 0 ? `<button type="button" class="ds-btn" id="ds-btn-check-remotes" ${remoteChecking ? 'disabled' : ''}>${ICONS.refresh}<span>${remoteChecking ? '检查中…' : '检查更新'}</span></button>` : ''}
          <button type="button" class="ds-btn ds-btn-primary" id="ds-btn-add-spec-root">${ICONS.plus}<span>添加规范源</span></button>
        </div>
      </div>
      ${updateBannerHtml}
      ${remoteStripHtml}
      ${showGuide ? renderSpecSourceGuide() : ''}
      ${snapshot.specs.length
        ? `<div class="ds-spec-grid">${specCards}</div>${suppressedNoteHtml}`
        : `
          <div class="ds-panel-card">
            <div class="ds-panel-head">
              <div>
                <h2>还没有接入设计规范</h2>
                <p class="ds-panel-sub">推荐直接连接团队 GitHub 在线规范库（后续自动感知更新），也可以挑选本地规范文件夹</p>
              </div>
              <div class="ds-group">
                <button type="button" class="ds-btn ds-btn-primary" id="ds-btn-empty-add-remote">${ICONS.cloud}<span>连接在线规范库</span></button>
                <button type="button" class="ds-btn" id="ds-btn-empty-pick-spec">${ICONS.folder}<span>从访达选本地文件夹…</span></button>
              </div>
            </div>
          </div>
        `
      }
    `;
    return;
  }

  if (homeTab === 'changelog') {
    const meta = snapshot.pluginMeta;
    const version = meta?.version || '1.0.0';
    const releaseDate = meta?.releaseDate || '';
    const channel = meta?.channel || '正式版';
    const summary = meta?.summary || '面向产品经理的规范驱动 HTML 原型工作台';
    const releases = meta?.releases || [];

    const catClass = (cat: string) => {
      if (cat.includes('新功能')) return 'is-feat';
      if (cat.includes('优化')) return 'is-opt';
      return 'is-fix';
    };

    const releaseCards = releases.map((rel, idx) => {
      const isLatest = idx === 0;
      const itemsHtml = (rel.highlights || []).map((h) => `
        <li class="ds-rel-item">
          <span class="ds-rel-cat ${catClass(h.category)}">${escapeHtml(h.category)}</span>
          <span class="ds-rel-text">${escapeHtml(h.text)}</span>
        </li>
      `).join('');
      return `
        <article class="ds-rel-card ${isLatest ? 'is-latest' : ''}">
          <div class="ds-rel-head">
            <div class="ds-rel-title-row">
              <span class="ds-rel-ver ds-tnum">v${escapeHtml(rel.version)}</span>
              ${rel.badge ? `<span class="ds-pill ${isLatest ? 'is-accent' : ''}">${escapeHtml(isLatest ? `当前${rel.badge}` : rel.badge)}</span>` : ''}
              <h2 class="ds-rel-title">${escapeHtml(rel.title)}</h2>
            </div>
            <span class="ds-rel-date ds-tnum">${escapeHtml(rel.date)}</span>
          </div>
          <ul class="ds-rel-list">${itemsHtml}</ul>
        </article>
      `;
    }).join('');

    homeInnerEl.innerHTML = `
      <div class="ds-home-head">
        <div class="ds-home-title-wrap">
          <h1>更新日志</h1>
          <p>查看 Design Studio 当前版本、完整迭代记录与团队升级说明</p>
        </div>
        <div class="ds-home-controls">
          <button type="button" class="ds-btn" id="ds-btn-check-plugin-upd" ${pluginCheckingUpdate ? 'disabled' : ''}>${ICONS.refresh}<span>${pluginCheckingUpdate ? '检查中…' : '检查更新'}</span></button>
          <button type="button" class="ds-btn" id="ds-btn-copy-team-guide">${ICONS.copy}<span>复制同事上手指南</span></button>
          ${meta?.pluginDir ? `<button type="button" class="ds-btn" data-reveal-plugin="${escapeHtml(meta.pluginDir)}">${ICONS.folder}<span>打开插件目录</span></button>` : ''}
        </div>
      </div>
      ${renderPluginUpdateBanner()}

      <div class="ds-ver-hero">
        <div class="ds-ver-hero-top">
          <div class="ds-ver-hero-main">
            <div class="ds-ver-hero-badges">
              <span class="ds-ver-hero-num ds-tnum">Design Studio v${escapeHtml(version)}</span>
              <span class="ds-pill is-accent">${escapeHtml(channel)}</span>
              ${snapshot.pluginUpdate?.autoUpdateEnabled !== false ? '<span class="ds-pill">已开启自动更新</span>' : '<span class="ds-pill">手动更新</span>'}
              ${releaseDate ? `<span class="ds-ver-hero-date ds-tnum">发布于 ${escapeHtml(releaseDate)}</span>` : ''}
            </div>
            <p class="ds-ver-hero-desc">${escapeHtml(summary)}</p>
          </div>
        </div>
        <div class="ds-ver-hero-note">
          ${ICONS.check}
          <span>升级说明：默认开启后台静默自动更新，发现新版本会自动校验完整性并平滑升级，个人配置与规范库均独立保存，绝不丢失。</span>
        </div>
      </div>

      <div class="ds-release-stack">
        ${releaseCards || '<div class="ds-panel-card"><p class="ds-panel-sub">暂无版本更新记录</p></div>'}
      </div>
    `;
    return;
  }

  // Settings tab
  const meta = snapshot.pluginMeta;
  const platName = meta?.platform === 'darwin' ? 'macOS' : meta?.platform === 'win32' ? 'Windows' : (meta?.platform || '本机');
  const remoteSources = snapshot.remoteSpecSources || [];
  const suppressed = snapshot.suppressedLocalSpecs || [];
  const remoteRows = remoteSources.map((src) => {
    const isSyncing = remoteSyncingId === src.id || remoteSyncingId === '__all__';
    const metaLine = [
      src.subpath ? `目录：${src.subpath}` : '根目录',
      `分支：${src.branch}`,
      src.hasToken ? '访问凭证已配置' : '自动复用本机登录',
      src.lastSyncedAt ? `上次同步 ${formatShortTime(src.lastSyncedAt)}` : '',
    ].filter(Boolean).join(' · ');
    return `
      <div class="ds-root-row">
        <div class="ds-root-info">
          <div class="ds-root-path-row">
            <span class="ds-root-path" title="${escapeHtml(src.url)}">${escapeHtml(src.owner ? `${src.owner}/${src.repo}` : src.label)}</span>
            ${src.hasUpdate ? '<span class="ds-pill is-accent">有新版可更新</span>' : (src.lastError ? '<span class="ds-pill is-warn-pill">检查失败</span>' : '<span class="ds-pill">已是最新</span>')}
          </div>
          <div class="ds-root-meta ds-tnum">${escapeHtml(metaLine)}</div>
          ${src.lastError ? `<div class="ds-root-err">${escapeHtml(src.lastError)}</div>` : ''}
        </div>
        <div class="ds-group">
          <button type="button" class="ds-btn ds-btn-sm ${src.hasUpdate ? 'ds-btn-primary' : ''}" data-sync-remote="${escapeHtml(src.id)}" ${isSyncing ? 'disabled' : ''}>${isSyncing ? '同步中…' : (src.hasUpdate ? '一键更新' : '同步')}</button>
          <button type="button" class="ds-btn ds-btn-sm" data-rm-remote="${escapeHtml(src.id)}">移除</button>
        </div>
      </div>
    `;
  }).join('');

  const rootRows = snapshot.globalSpecRoots.map((r) => `
    <div class="ds-root-row">
      <div class="ds-root-info">
        <div class="ds-root-path" title="${escapeHtml(r.path)}">${escapeHtml(r.path)}</div>
        <div class="ds-root-meta ds-tnum">${r.exists ? `已发现 ${r.specCount} 套规范` : '目录不存在（可移除或重新创建）'}</div>
      </div>
      <button type="button" class="ds-btn ds-btn-sm" data-rm-root="${escapeHtml(r.path)}">移除</button>
    </div>
  `).join('');

  homeInnerEl.innerHTML = `
    <div class="ds-home-head">
      <div class="ds-home-title-wrap">
        <h1>设置</h1>
        <p>管理在线规范库订阅、本地规范目录、上手指引与版本信息</p>
      </div>
    </div>
    <div class="ds-settings-stack">
      <div class="ds-panel-card">
        <div class="ds-panel-head">
          <div>
            <h2>在线规范库订阅</h2>
            <p class="ds-panel-sub">连接团队 GitHub 规范仓库，只拉取规范目录并在有新版时温和提醒一键更新，离线照常可用</p>
          </div>
          <div class="ds-group">
            ${remoteSources.length ? `<button type="button" class="ds-btn" id="ds-btn-settings-check-remotes" ${remoteChecking ? 'disabled' : ''}>${ICONS.refresh}<span>${remoteChecking ? '检查中…' : '检查更新'}</span></button>` : ''}
            <button type="button" class="ds-btn ds-btn-primary" id="ds-btn-settings-add-remote">${ICONS.cloud}<span>订阅在线库</span></button>
          </div>
        </div>
        ${remoteRows || '<div style="font-size:12px;color:var(--ds-text-muted)">暂未订阅在线规范库，点击右上角「订阅在线库」粘贴团队仓库链接即可接入</div>'}
        ${remoteSources.length ? `
          <label class="ds-pref-toggle">
            <input id="ds-chk-suppress-dup" type="checkbox" ${snapshot.suppressDuplicateLocal !== false ? 'checked' : ''} />
            <span>在线规范生效时自动隐藏旧版同名本地规范（不删除本地原文件${suppressed.length ? `，当前已隐藏 ${suppressed.length} 套` : ''}）</span>
          </label>
        ` : ''}
      </div>
      <div class="ds-panel-card">
        <div class="ds-panel-head">
          <div>
            <h2>本地规范目录</h2>
            <p class="ds-panel-sub">添加本机存放的规范文件夹，所有项目下都会自动扫描，不需要修改插件代码</p>
          </div>
          <button type="button" class="ds-btn" id="ds-btn-settings-add-root">${ICONS.plus}<span>添加本地目录</span></button>
        </div>
        ${rootRows || '<div style="font-size:12px;color:var(--ds-text-muted)">暂无本地规范目录，点击右上角「添加本地目录」选择本地规范文件夹</div>'}
      </div>
      ${renderOnboardingCard()}
      <div class="ds-panel-card">
        <div class="ds-panel-head">
          <div>
            <h2>关于 Design Studio</h2>
            <p class="ds-panel-sub">版本信息、自动更新设置、本机运行环境与升级数据保护说明</p>
          </div>
          <div class="ds-group">
            <button type="button" class="ds-btn" id="ds-btn-settings-check-plugin" ${pluginCheckingUpdate ? 'disabled' : ''}>${ICONS.refresh}<span>${pluginCheckingUpdate ? '检查中…' : '检查更新'}</span></button>
            <button type="button" class="ds-btn" id="ds-btn-go-changelog">${ICONS.history}<span>更新日志</span></button>
          </div>
        </div>
        ${renderPluginUpdateBanner()}
        <div class="ds-about-grid">
          <div class="ds-about-item">
            <span class="ds-about-label">当前版本</span>
            <span class="ds-about-val ds-tnum">v${escapeHtml(meta?.version || '1.0.0')} · ${escapeHtml(meta?.channel || '正式版')}${meta?.releaseDate ? `（${escapeHtml(meta.releaseDate)}）` : ''}</span>
          </div>
          <div class="ds-about-item">
            <span class="ds-about-label">运行环境</span>
            <span class="ds-about-val ds-tnum">${escapeHtml(platName)}${meta?.nodeVersion ? ` · Node ${escapeHtml(meta.nodeVersion)}` : ''}</span>
          </div>
          <div class="ds-about-item">
            <span class="ds-about-label">更新源与保护</span>
            <span class="ds-about-val">官方公开仓库校验升级，失败自动回滚，不丢个人配置</span>
          </div>
          ${meta?.pluginDir ? `
          <div class="ds-about-item">
            <span class="ds-about-label">插件位置</span>
            <div class="ds-about-path-row">
              <span class="ds-about-val ds-about-path" title="${escapeHtml(meta.pluginDir)}">${escapeHtml(meta.pluginDir)}</span>
              <button type="button" class="ds-btn ds-btn-sm" data-reveal-plugin="${escapeHtml(meta.pluginDir)}">打开</button>
            </div>
          </div>` : ''}
        </div>
        <label class="ds-pref-toggle">
          <input id="ds-chk-auto-update" type="checkbox" ${snapshot.pluginUpdate?.autoUpdateEnabled !== false ? 'checked' : ''} />
          <span>发现新版本时在后台自动静默更新（推荐；更新完重开面板生效，全程保留个人设置与规范库）</span>
        </label>
      </div>
    </div>
  `;
}

function closeHeaderPopovers(except?: 'token' | 'conv' | 'more' | 'calibrate' | 'hiddenTabs' | 'tabMenu') {
  if (except !== 'token') tokenPanelOpen = false;
  if (except !== 'conv') convPopoverOpen = false;
  if (except !== 'more') moreMenuOpen = false;
  if (except !== 'calibrate') calibratePopoverOpen = false;
  if (except !== 'hiddenTabs') hiddenTabsOpen = false;
  if (except !== 'tabMenu') tabMenuPath = null;
}

function renderTabMenu() {
  if (!tabMenuPath || !snapshot) {
    tabMenuEl.classList.add('ds-hidden');
    return;
  }
  const visibleCount = (snapshot.pages || []).length;
  tabMenuCloseOthersBtnEl.disabled = visibleCount <= 1;
  tabMenuEl.classList.remove('ds-hidden');
}

function renderHiddenTabsPopover() {
  const hidden = snapshot?.hiddenPages || [];
  if (!hiddenTabsOpen || !hidden.length) {
    hiddenTabsOpen = false;
    hiddenTabsPopoverEl.classList.add('ds-hidden');
    return;
  }
  const platLabels: Record<'pc' | 'pos' | 'mobile', string> = {
    pc: '后台',
    pos: 'POS',
    mobile: 'H5',
  };
  hiddenTabsTitleEl.textContent = `已收起的页面（${hidden.length}）`;
  hiddenTabsListEl.innerHTML = hidden
    .map((p) => {
      const pk = (p.platformKind || 'pc') as 'pc' | 'pos' | 'mobile';
      const pinNote = p.pinCount > 0 ? ` · 含 ${p.pinCount} 条待发批注` : '';
      return `
        <div class="ds-hidden-tab-row">
          <div class="ds-hidden-tab-info">
            <div class="ds-hidden-tab-title" title="${escapeHtml(p.title)}">
              <span class="ds-plat-chip is-${pk}">${platLabels[pk]}</span>
              <span class="ds-hidden-tab-name">${escapeHtml(p.title)}</span>
            </div>
            <div class="ds-hidden-tab-meta">${escapeHtml((p.specName || '原型页') + pinNote)}</div>
          </div>
          <button type="button" class="ds-btn ds-btn-sm ds-btn-primary" data-restore-page="${escapeHtml(p.path)}">恢复</button>
        </div>
      `;
    })
    .join('');
  hiddenTabsPopoverEl.classList.remove('ds-hidden');
}

function renderCalibratePopover() {
  const canCalibrate = surfaceMode === 'conversation' && snapshot?.conversationSource !== 'exact';
  if (!canCalibrate || !calibratePopoverOpen) {
    calibratePopoverEl.classList.add('ds-hidden');
    return;
  }
  const candidates = snapshot?.calibrationCandidates || [];
  if (!candidates.length) {
    calListEl.innerHTML = '<div class="ds-token-muted-card">当前项目暂无其他包含 HTML 原型的对话。</div>';
  } else {
    calListEl.innerHTML = candidates
      .map((c) => {
        const isCurrent = c.conversationId === snapshot?.activeConversationId;
        const metaLine = [
          `${c.artifactCount} 个页面`,
          c.updatedAtMs ? formatShortTime(c.updatedAtMs) : '',
        ].filter(Boolean).join(' · ');
        return `
          <button type="button" class="ds-cal-item ${isCurrent ? 'is-active' : ''}" data-cal-conv="${escapeHtml(c.conversationId)}">
            <div class="ds-cal-item-main">
              <div class="ds-cal-item-title">${escapeHtml(c.title)}</div>
              <div class="ds-cal-item-meta ds-tnum">${escapeHtml(metaLine)}</div>
            </div>
            ${isCurrent ? '<span class="ds-pill is-accent">当前</span>' : ''}
          </button>
        `;
      })
      .join('');
  }
  calibratePopoverEl.classList.remove('ds-hidden');
}

function shortSpecLabel(spec: SpecSummary | null) {
  if (!spec?.name) return '未识别规范';
  const cleaned = spec.name.replace(/\s*(设计规范|规范)\s*$/, '').trim();
  const base = cleaned || spec.name;
  return base.length > 10 ? `${base.slice(0, 10)}…` : base;
}

function renderViewports() {
  if (!snapshot) return;
  vpSegEl.innerHTML = (snapshot.viewports || [])
    .map((vp) => `<button type="button" class="ds-seg-btn ${vp.id === snapshot!.viewport ? 'is-active' : ''}" data-vp="${escapeHtml(vp.id)}">${escapeHtml(vp.label)}</button>`)
    .join('');
}

function renderTokenBadge() {
  if (!snapshot) return;
  const tc = snapshot.tokenCheck;
  const isPage = snapshot.previewKind === 'page';
  const specLabel = shortSpecLabel(snapshot.activeSpec);
  const fullSpecName = snapshot.activeSpec?.name || '当前规范';

  if (!isPage) {
    tokenBadgeEl.className = 'ds-badge is-muted';
    tokenBadgeEl.innerHTML = snapshot.activeSpec?.hasCheckTokens ? `${ICONS.check}<span>规范检查就绪</span>` : '<span>无检查脚本</span>';
    tokenBadgeEl.title = fullSpecName;
    tokenPanelOpen = false;
    tokenPanelEl.classList.add('ds-hidden');
    return;
  }

  if (!tc.supported) {
    tokenBadgeEl.className = 'ds-badge is-muted is-clickable';
    tokenBadgeEl.innerHTML = `<span>${escapeHtml(specLabel)} · 手工对照</span>`;
    tokenBadgeEl.title = `本页遵循「${fullSpecName}」（无自动体检脚本），点击可查看规范手册`;
  } else if (tc.ok) {
    tokenBadgeEl.className = 'ds-badge is-ok is-clickable';
    tokenBadgeEl.innerHTML = `${ICONS.check}<span>${escapeHtml(specLabel)}</span>`;
    tokenBadgeEl.title = `本页已通过「${fullSpecName}」体检，点击查看详情或规范手册`;
  } else {
    tokenBadgeEl.className = 'ds-badge is-warn is-clickable';
    tokenBadgeEl.innerHTML = `${ICONS.warn}<span>${escapeHtml(specLabel)} · <span class="ds-tnum">${tc.issueCount}</span> 处越界</span>`;
    tokenBadgeEl.title = `本页按「${fullSpecName}」检出 ${tc.issueCount} 处越界，点击查看详情`;
  }

  tokenSpecChipEl.textContent = fullSpecName;

  const showOpenSpec = Boolean(snapshot.activeSpec?.indexHtml);
  const showFixBtn = surfaceMode === 'conversation' && tc.supported && !tc.ok;
  tokenOpenSpecBtnEl.classList.toggle('ds-hidden', !showOpenSpec);
  tokenFixBtnEl.classList.toggle('ds-hidden', !showFixBtn);
  tokenFootEl.classList.toggle('ds-hidden', !showOpenSpec && !showFixBtn);

  if (tokenPanelOpen) {
    if (!tc.supported) {
      tokenListEl.innerHTML = `<div class="ds-token-muted-card">本页遵循「${escapeHtml(fullSpecName)}」，该规范暂未附带自动体检脚本，可点下方打开规范手册对照检查。</div>`;
    } else if (tc.ok) {
      tokenListEl.innerHTML = `<div class="ds-token-ok-card">${ICONS.check}<span>本页已通过「${escapeHtml(fullSpecName)}」规范体检，未发现越界颜色或字号。</span></div>`;
    } else {
      tokenListEl.innerHTML = tc.issues
        .slice(0, 40)
        .map((iss) => `<div class="ds-token-item"><strong>第 ${iss.line} 行</strong> · ${escapeHtml(iss.message)}</div>`)
        .join('');
    }
    tokenPanelEl.classList.remove('ds-hidden');
  } else {
    tokenPanelEl.classList.add('ds-hidden');
  }
}

function renderConvPopover() {
  const meta = snapshot?.activeConversationMeta;
  if (surfaceMode !== 'global' || snapshot?.previewKind !== 'page' || !meta) {
    convPopoverOpen = false;
    convPopoverEl.classList.add('ds-hidden');
    return;
  }

  if (!convPopoverOpen) {
    convPopoverEl.classList.add('ds-hidden');
    return;
  }

  convPopStatusEl.textContent = meta.archived ? '已归档' : '进行中';
  convPopStatusEl.className = `ds-pill ${meta.archived ? '' : 'is-accent'}`;

  const metaParts = [
    meta.projectName ? `项目：${meta.projectName}` : '',
    meta.updatedAtMs ? `最近活跃：${formatShortTime(meta.updatedAtMs)}` : '',
    meta.artifactCount > 0 ? `${meta.artifactCount} 个页面` : '',
  ].filter(Boolean);

  convPopBodyEl.innerHTML = `
    <div class="ds-conv-pop-card">
      <div class="ds-conv-pop-title">${escapeHtml(meta.title)}</div>
      <div class="ds-conv-pop-meta ds-tnum">${escapeHtml(metaParts.join(' · '))}</div>
    </div>
    <div class="ds-conv-pop-actions">
      <button id="ds-conv-copy-title" class="ds-btn ds-btn-primary" type="button" style="flex:1">${ICONS.copy}<span>复制对话标题</span></button>
      <button id="ds-conv-copy-prompt" class="ds-btn" type="button" style="flex:1">${ICONS.chat}<span>复制续聊指令</span></button>
    </div>
    <div class="ds-conv-pop-tip">在左侧对话列表搜索该标题即可回到原对话继续聊；进入对话后打开右侧 Design Studio 即可直接打钉子改稿（当前客户端暂不支持插件自动切换主窗口）。</div>
  `;

  convPopoverEl.classList.remove('ds-hidden');
}

function renderTabs() {
  if (!snapshot) return;
  const pages = snapshot.pages || [];
  const hiddenPages = snapshot.hiddenPages || [];
  const hasHidden = hiddenPages.length > 0;
  let shouldShowTabs = false;
  if (snapshot.previewKind === 'page') {
    shouldShowTabs = surfaceMode === 'conversation'
      ? (pages.length >= 1 || hasHidden)
      : (pages.length >= 2 || hasHidden);
  } else if (snapshot.previewKind === 'spec') {
    shouldShowTabs = (pages.length >= 1 || hasHidden) && !specOpenedFromLibrary;
  } else if (snapshot.previewKind === 'empty') {
    shouldShowTabs = hasHidden;
  }

  tabsEl.classList.toggle('ds-hidden', !shouldShowTabs);
  if (!shouldShowTabs) {
    tabsEl.innerHTML = '';
    hiddenTabsOpen = false;
    hiddenTabsPopoverEl.classList.add('ds-hidden');
    return;
  }

  const uniquePlats = new Set([...pages, ...hiddenPages].map((p) => p.platformKind || 'pc'));
  const showPlatChips = uniquePlats.size >= 2;
  const platLabels: Record<'pc' | 'pos' | 'mobile', string> = {
    pc: '后台',
    pos: 'POS',
    mobile: 'H5',
  };

  let scrollHtml = pages
    .map((p) => {
      const isActive = snapshot!.previewKind === 'page' && p.path === snapshot!.activePagePath;
      const pk = (p.platformKind || 'pc') as 'pc' | 'pos' | 'mobile';
      const platChip = showPlatChips ? `<span class="ds-plat-chip is-${pk}">${platLabels[pk]}</span>` : '';
      const dot = surfaceMode === 'conversation' && p.pinCount > 0 ? `<span class="ds-tab-dot ds-tnum">${p.pinCount}</span>` : '';
      const tip = p.specName ? `${p.title} · ${p.specName}\n右键可关闭其他标签` : `${p.title}\n右键可关闭其他标签`;
      return `
        <div class="ds-tab ${isActive ? 'is-active' : ''}" data-page="${escapeHtml(p.path)}" title="${escapeHtml(tip)}">
          <button type="button" class="ds-tab-main" data-select-page="${escapeHtml(p.path)}">
            ${platChip}<span class="ds-tab-label">${escapeHtml(p.title)}</span>${dot}
          </button>
          <button type="button" class="ds-tab-close" data-close-page="${escapeHtml(p.path)}" title="收起此标签（不删除本地文件）" aria-label="收起此标签">${ICONS.close}</button>
        </div>
      `;
    })
    .join('');

  if (snapshot.previewKind === 'spec' && snapshot.specPreviewRelPath) {
    scrollHtml += `<div class="ds-tab is-active"><button type="button" class="ds-tab-main" data-spec-rel="${escapeHtml(snapshot.specPreviewRelPath)}"><span class="ds-tab-label">规范手册 · ${escapeHtml(snapshot.specPreviewRelPath)}</span></button></div>`;
  }

  const rightHtml = hasHidden
    ? `<div class="ds-tabs-right"><button type="button" id="ds-btn-hidden-tabs" class="ds-hidden-tabs-btn ${hiddenTabsOpen ? 'is-active' : ''}" title="查看并恢复已收起的页面">已收起 <span class="ds-tnum">${hiddenPages.length}</span> ▾</button></div>`
    : '';

  tabsEl.innerHTML = `<div class="ds-tabs-scroll">${scrollHtml}</div>${rightHtml}`;
  renderHiddenTabsPopover();
}

function buildBriefInstructionText(chosen: SpecSummary[], forDirectPaste = false) {
  const platName: Record<'pc' | 'pos' | 'mobile', string> = {
    pc: '桌面后台',
    pos: '收银 POS',
    mobile: '移动 H5',
  };
  if (forDirectPaste) {
    const names = chosen.map((s) => `「${s.name}」`).join('、');
    if (isStandaloneMode) {
      return `本次原型设计请先调用 Design Studio 的 get_active_spec 读取以下设计规范，严格按规范出稿，写完后调用 check_design_tokens 自检，再调用 open_design_canvas 在画布打开预览：${names}。\n\n本次需求：`;
    }
    return `本次原型设计请严格遵循以下设计规范（多端页面各自套用对应规范，生成后在右侧 Design Studio 画布打开预览）：${names}。\n\n本次需求：`;
  }
  const specLines = chosen.map((s) => {
    const entryPath = s.entryFile ? `${s.dir}/${s.entryFile}` : s.dir;
    return `- ${s.name}（${platName[s.platformKind] || '桌面'}，specId: \`${s.id}\`，入口：${entryPath}）`;
  });
  return [
    '【Design Studio · 本轮需求选定的设计规范】',
    '用户在开始本轮设计前勾选了以下规范，请按不同端分别严格遵循：',
    ...specLines,
    '',
    '执行要求：',
    '1. 生成页面前，请先对以上每一套选定规范分别调用 `get_active_spec({ specId })` 读取入口规范与硬规则（规范目录只读，严禁修改）。',
    '2. 若需求涉及多个端，每个页面按各自所属端套用对应规范，并在 HTML `<head>` 中加入 `<meta name="design-spec" content="<规范名称>">`。',
    '3. 写完后对每个页面按对应 `specId` 调用 `check_design_tokens` 自检，再调用 `open_design_canvas`（在 `pages` 数组中为每页传入对应 `specId`）展示到右侧画布。',
  ].join('\n');
}

async function syncBriefSpecsToChat() {
  if (!snapshot || surfaceMode !== 'conversation') return;
  const caps = app.getHostCapabilities();
  if (!caps?.updateModelContext) return;

  const chosen = snapshot.specs.filter((s) => selectedBriefSpecIds.has(s.id));
  briefSyncing = true;
  renderEmptyState();
  try {
    if (!chosen.length) {
      await app.updateModelContext({ content: [] });
      showToast('已清空挂载的设计规范');
      return;
    }

    const contextText = buildBriefInstructionText(chosen, false);
    await app.updateModelContext({
      content: [{ type: 'text', text: contextText }],
    });
    showToast(`已挂载 ${chosen.length} 套规范到左侧输入框`);
  } catch (err) {
    console.error('[design-studio] updateModelContext failed:', err);
    showToast('挂载规范失败，可点下方按钮复制规范指令');
  } finally {
    briefSyncing = false;
    renderEmptyState();
  }
}

function renderEmptyState() {
  if (!snapshot) return;
  const hiddenCount = snapshot.hiddenPages?.length || 0;
  const pendingUpdateSrc = (snapshot.remoteSpecSources || []).find((r) => r.hasUpdate) || null;

  if (hiddenCount > 0) {
    emptyHiddenBannerEl.classList.remove('ds-hidden');
    emptyHiddenBannerEl.innerHTML = `
      <div class="ds-empty-hidden-info">
        <strong>本对话的 ${hiddenCount} 个原型页面已全部收起</strong>
        <span>本地 HTML 文件均完好保留，随时可以一键恢复查看，或重新选规范生成新稿。</span>
      </div>
      <div class="ds-group">
        <button type="button" class="ds-btn ds-btn-sm ds-btn-primary" id="ds-empty-restore-all">恢复全部页面</button>
      </div>
    `;
  } else if (pendingUpdateSrc && surfaceMode === 'conversation') {
    const isSyncing = Boolean(remoteSyncingId);
    emptyHiddenBannerEl.classList.remove('ds-hidden');
    emptyHiddenBannerEl.innerHTML = `
      <div class="ds-empty-hidden-info">
        <strong>设计规范有新版可同步（${escapeHtml(pendingUpdateSrc.label)}）</strong>
        <span>${escapeHtml(pendingUpdateSrc.latestRemoteMessage || '同步后再开始设计，确保使用最新规范版本。')}</span>
      </div>
      <div class="ds-group">
        <button type="button" class="ds-btn ds-btn-sm ds-btn-primary" id="ds-empty-sync-remote" ${isSyncing ? 'disabled' : ''}>${isSyncing ? '更新中…' : '一键更新规范'}</button>
      </div>
    `;
  } else {
    emptyHiddenBannerEl.classList.add('ds-hidden');
    emptyHiddenBannerEl.innerHTML = '';
  }

  if (surfaceMode === 'global' && hiddenCount > 0) {
    emptyTitleEl.textContent = snapshot.activeConversationTitle || '页面已收起';
    emptyDescEl.textContent = '你可以点上方「恢复全部页面」，或点标签栏右侧的「已收起」按需恢复其中某一页。';
    emptySpecsEl.innerHTML = '';
    briefStatusEl.classList.add('ds-hidden');
    emptyActionsEl.innerHTML = '<button type="button" class="ds-btn" id="ds-empty-back-home">返回全部原型</button>';
    return;
  }

  const platInfo: Record<'pc' | 'pos' | 'mobile', { label: string; icon: string }> = {
    pc: { label: '桌面后台', icon: ICONS.monitor },
    pos: { label: '收银 POS', icon: ICONS.tablet },
    mobile: { label: '移动 H5', icon: ICONS.phone },
  };

  const canAttach = surfaceMode === 'conversation' && Boolean(app.getHostCapabilities()?.updateModelContext);

  emptyTitleEl.textContent = '开始本轮原型设计';
  emptyDescEl.textContent = canAttach
    ? '勾选这次需求会用到的规范（支持多选，如 H5 + POS + 后台），勾选后会自动挂到左侧聊天输入框，直接描述需求即可。'
    : (isStandaloneMode
      ? `勾选这次需求会用到的规范（支持多选，如 H5 + POS + 后台），点下方复制后粘贴到 ${hostAppLabel} 聊天框并写上需求即可。`
      : '勾选这次需求会用到的规范（支持多选，如 H5 + POS + 后台），点下方一键复制后粘贴到左侧输入框，接着写需求即可。');

  // Drop any IDs that no longer exist
  const validSpecIds = new Set(snapshot.specs.map((s) => s.id));
  for (const id of Array.from(selectedBriefSpecIds)) {
    if (!validSpecIds.has(id)) selectedBriefSpecIds.delete(id);
  }

  emptySpecsEl.innerHTML = snapshot.specs.length
    ? snapshot.specs
        .map((s) => {
          const plat = platInfo[s.platformKind] || platInfo.pc;
          const isChecked = selectedBriefSpecIds.has(s.id);
          const vpTags = s.viewports.filter((v) => v.width).map((v) => v.label).join(' · ') || '自适应';
          return `
            <div class="ds-brief-card ${isChecked ? 'is-selected' : ''}" role="checkbox" aria-checked="${isChecked ? 'true' : 'false'}" tabindex="0" data-toggle-brief-spec="${escapeHtml(s.id)}">
              <div class="ds-brief-top">
                <span class="ds-brief-plat is-${s.platformKind}">${plat.icon}<span>${plat.label}</span>${s.specVersion ? `<span class="ds-brief-ver ds-tnum">${escapeHtml(s.specVersion)}</span>` : ''}</span>
                <span class="ds-brief-check">${isChecked ? ICONS.check : ''}</span>
              </div>
              <div class="ds-brief-name">${escapeHtml(s.name)}</div>
              <div class="ds-brief-foot">
                <span class="ds-brief-vp ds-tnum">${escapeHtml(vpTags)}</span>
                ${s.indexHtml ? `<button type="button" class="ds-link-btn" data-empty-view-spec="${escapeHtml(s.id)}" data-empty-view-html="${escapeHtml(s.indexHtml)}">看手册</button>` : ''}
              </div>
            </div>
          `;
        })
        .join('')
    : '<div class="ds-token-muted-card">暂未发现设计规范，可在左侧边栏进入「Design Studio → 设计规范」添加你的规范目录。</div>';

  const chosen = snapshot.specs.filter((s) => selectedBriefSpecIds.has(s.id));
  if (snapshot.specs.length > 0) {
    briefStatusEl.classList.remove('ds-hidden');
    if (canAttach) {
      if (chosen.length > 0) {
        const names = chosen.map((s) => shortSpecLabel(s)).join(' · ');
        briefStatusEl.className = 'ds-brief-status is-ready';
        briefStatusEl.innerHTML = `
          <div class="ds-brief-status-main">
            <span class="ds-brief-dot"></span>
            <span>${briefSyncing ? '正在挂载到左侧输入框…' : `已挂载 ${chosen.length} 套规范（${escapeHtml(names)}），现在去左侧聊天框直接说需求即可`}</span>
          </div>
          <button type="button" class="ds-link-btn" id="ds-brief-clear">清空</button>
        `;
      } else {
        briefStatusEl.className = 'ds-brief-status';
        briefStatusEl.innerHTML = `
          <div class="ds-brief-status-main">
            <span>点上方卡片勾选本次要用的规范；也可以直接在左侧对话里口头告诉 AI。</span>
          </div>
        `;
      }
    } else if (chosen.length > 0) {
      const names = chosen.map((s) => shortSpecLabel(s)).join(' · ');
      briefStatusEl.className = 'ds-brief-status is-ready';
      briefStatusEl.innerHTML = `
        <div class="ds-brief-status-main">
          <span class="ds-brief-dot"></span>
          <span>已选 ${chosen.length} 套规范（${escapeHtml(names)}）</span>
        </div>
        <div class="ds-group">
          <button type="button" class="ds-link-btn" id="ds-brief-clear">清空</button>
          <button type="button" class="ds-btn ds-btn-sm ds-btn-primary" id="ds-brief-copy">${ICONS.copy}<span>${isStandaloneMode ? `复制给 ${hostAppLabel} 开聊` : '复制去左侧开聊'}</span></button>
        </div>
      `;
    } else {
      briefStatusEl.className = 'ds-brief-status';
      briefStatusEl.innerHTML = `
        <div class="ds-brief-status-main">
          <span>${isStandaloneMode ? `点上方卡片勾选本次要用的规范，选完一键复制贴到 ${hostAppLabel} 即可。` : '点上方卡片勾选本次要用的规范（新对话发出第一条消息前，选完一键复制贴到左侧即可）。'}</span>
        </div>
      `;
    }
  } else {
    briefStatusEl.classList.add('ds-hidden');
  }

  const actions: string[] = [];
  if (surfaceMode === 'conversation' && !isDraftConversation && snapshot.conversationSource !== 'exact' && (snapshot.calibrationCandidates?.length || 0) > 0) {
    actions.push('<button type="button" class="ds-btn" id="ds-empty-calibrate">不是这条对话？点此校准</button>');
  }
  emptyActionsEl.innerHTML = actions.join('');
}

function getAllConversationPins(): ConversationPinItem[] {
  if (!snapshot || surfaceMode !== 'conversation') return [];
  if (Array.isArray(snapshot.conversationPins)) return snapshot.conversationPins;
  if (!snapshot.activePagePath) return [];
  return (snapshot.pins || []).map((p) => ({
    ...p,
    status: p.status === 'sent' ? 'sent' : 'open',
    pagePath: snapshot!.activePagePath!,
    pageTitle: snapshot!.currentTitle || '当前页面',
    specId: snapshot!.activeSpec?.id || null,
    specName: snapshot!.activeSpec?.name || '',
    specEntryPath: snapshot!.activeSpec?.entryFile
      ? `${snapshot!.activeSpec.dir}/${snapshot!.activeSpec.entryFile}`
      : (snapshot!.activeSpec?.dir || ''),
    platformKind: snapshot!.activeSpec?.platformKind || 'pc',
  }));
}

function buildHiddenPinsContext(openPins: ConversationPinItem[]) {
  const byPage = new Map<string, ConversationPinItem[]>();
  for (const p of openPins) {
    if (!byPage.has(p.pagePath)) byPage.set(p.pagePath, []);
    byPage.get(p.pagePath)!.push(p);
  }
  const lines = [
    '【Design Studio · 画布定点批注定位信息】',
    '用户在画布上标注了以下待修改批注，请精准按元素定位修改对应 HTML 文件，改完后按对应规范调用 `check_design_tokens` 自检，并调用 `open_design_canvas` 刷新右侧画布：',
  ];
  for (const [pagePath, list] of byPage.entries()) {
    const first = list[0];
    lines.push('');
    lines.push(`## 页面：${first.pageTitle}`);
    lines.push(`- 页面路径：${pagePath}`);
    if (first.specName) lines.push(`- 对应规范：${first.specName} (${first.specId || ''})`);
    if (first.specEntryPath) lines.push(`- 规范入口：${first.specEntryPath}`);
    for (const p of list) {
      lines.push(`${p.number}. 【修改意见】${p.text}`);
      if (p.targetLabel) lines.push(`   - 目标元素：${p.targetLabel}`);
      if (p.selector) lines.push(`   - CSS 选择器：\`${p.selector}\``);
      if (p.elementText) lines.push(`   - 当前文案：${p.elementText}`);
      if (p.outerHtmlSnippet) lines.push(`   - HTML 片段：\`${p.outerHtmlSnippet}\``);
    }
  }
  return lines.join('\n');
}

async function syncOpenPinsToChat() {
  if (!snapshot || surfaceMode !== 'conversation') return;
  if (!app.getHostCapabilities()?.updateModelContext) return;
  const openPins = getAllConversationPins().filter((p) => p.status !== 'sent');
  try {
    if (!openPins.length) {
      await app.updateModelContext({ content: [] });
    } else {
      await app.updateModelContext({
        content: [{ type: 'text', text: buildHiddenPinsContext(openPins) }],
      });
    }
  } catch (err) {
    console.warn('[design-studio] syncOpenPinsToChat failed:', err);
  }
}

function renderPinsBar() {
  if (!snapshot || surfaceMode !== 'conversation' || snapshot.previewKind === 'empty') {
    pinbarEl.classList.add('ds-hidden');
    pinDrawerOpen = false;
    return;
  }
  const allPins = getAllConversationPins();
  const openPins = allPins.filter((p) => p.status !== 'sent');
  const sentPins = allPins.filter((p) => p.status === 'sent');

  if (allPins.length === 0) {
    pinbarEl.classList.add('ds-hidden');
    pinDrawerOpen = false;
    return;
  }

  pinbarEl.classList.remove('ds-hidden');
  const multiPage = (snapshot.pages || []).length >= 2;
  const openPageCount = new Set(openPins.map((p) => p.pagePath)).size;

  const summaryParts: string[] = [];
  if (openPins.length > 0) {
    summaryParts.push(openPageCount >= 2 ? `待发 ${openPins.length} 条（${openPageCount} 页）` : `待发 ${openPins.length} 条`);
  }
  if (sentPins.length > 0) {
    summaryParts.push(`待验收 ${sentPins.length} 条`);
  }
  pinToggleListBtnEl.textContent = `${summaryParts.join(' · ')} ${pinDrawerOpen ? '▴' : '▾'}`;

  const canAttach = Boolean(app.getHostCapabilities()?.updateModelContext);
  pinMountedPillEl.classList.toggle('ds-hidden', !(openPins.length > 0 && canAttach));
  pinClearBtnEl.classList.toggle('ds-hidden', openPins.length === 0);
  pinSendBtnEl.classList.toggle('ds-hidden', openPins.length === 0);
  if (openPins.length > 0) {
    pinSendBtnEl.textContent = isStandaloneMode ? `复制给 ${hostAppLabel} 修改 →` : '发给 AI 修改 →';
  }
  pinResolveAllBtnEl.classList.toggle('ds-hidden', !(openPins.length === 0 && sentPins.length > 0));

  pinListEl.classList.toggle('ds-hidden', !pinDrawerOpen);
  if (!pinDrawerOpen) {
    pinListEl.innerHTML = '';
    return;
  }

  const renderGroup = (title: string, items: ConversationPinItem[], isSentGroup: boolean) => {
    if (!items.length) return '';
    const rows = items.map((pin) => {
      const targetText = pin.targetLabel || pin.elementText || pin.selector;
      const pageChip = multiPage ? `<span class="ds-pin-page-chip">${escapeHtml(pin.pageTitle)}</span>` : '';
      return `
        <div class="ds-pin-row ${isSentGroup ? 'is-sent' : ''}">
          <span class="ds-pin-num ${isSentGroup ? 'is-sent' : ''} ds-tnum">${pin.number}</span>
          <button type="button" class="ds-pin-body ds-pin-focus-btn" data-focus-pin="${escapeHtml(pin.id)}" data-pin-page="${escapeHtml(pin.pagePath)}" title="点击定位到页面元素">
            <div class="ds-pin-text">${pageChip}<span>${escapeHtml(pin.text)}</span></div>
            <div class="ds-pin-meta">${escapeHtml(targetText)}</div>
          </button>
          <div class="ds-pin-row-actions">
            ${isSentGroup ? `<button type="button" class="ds-btn ds-btn-sm ds-btn-ghost" data-resolve-pin="${escapeHtml(pin.id)}" data-pin-page="${escapeHtml(pin.pagePath)}" title="确认已改好，标记验收通过">${ICONS.check}<span>通过</span></button>` : ''}
            <button type="button" class="ds-btn ds-btn-ghost ds-btn-icon" data-edit-pin="${escapeHtml(pin.id)}" data-pin-page="${escapeHtml(pin.pagePath)}" title="${isSentGroup ? '编辑并重新发起修改' : '编辑这条批注'}">${ICONS.edit}</button>
            <button type="button" class="ds-btn ds-btn-ghost ds-btn-icon" data-del-pin="${escapeHtml(pin.id)}" data-pin-page="${escapeHtml(pin.pagePath)}" title="删除这条批注">${ICONS.trash}</button>
          </div>
        </div>
      `;
    }).join('');
    return `
      <div class="ds-pin-group">
        <div class="ds-pin-group-head">
          <span>${title}</span>
          ${isSentGroup ? '<button type="button" class="ds-link-btn" data-resolve-all-sent="1">全部验收通过</button>' : ''}
        </div>
        ${rows}
      </div>
    `;
  };

  pinListEl.innerHTML = [
    renderGroup(`待发修改（${openPins.length}）`, openPins, false),
    renderGroup(`待验收 · AI 已收到（${sentPins.length}）`, sentPins, true),
  ].filter(Boolean).join('');
}

function renderStudio(forceReloadFrame = false) {
  if (!snapshot) return;
  const isConv = surfaceMode === 'conversation';
  const isPage = snapshot.previewKind === 'page';
  const isSpec = snapshot.previewKind === 'spec';

  topbarEl.classList.toggle('is-global', !isConv || isStandaloneMode);

  const showBack = !isConv || isStandaloneMode;
  backBtnEl.classList.toggle('ds-hidden', !showBack);
  backDivEl.classList.toggle('ds-hidden', !showBack);
  if (showBack) {
    backBtnEl.innerHTML = isStandaloneMode && isConv && !specOpenedFromLibrary
      ? `${ICONS.grid}<span>工作台</span>`
      : `${ICONS.arrowLeft}<span>返回</span>`;
    backBtnEl.title = isStandaloneMode && isConv ? '打开 Design Studio 工作台（管理规范库与全部原型）' : '返回首页';
  }

  const showTitle = !isConv || isStandaloneMode;
  studioTitleEl.classList.toggle('ds-hidden', !showTitle);
  if (showTitle) {
    const titleText = isSpec
      ? `${snapshot.activeSpec?.name || '规范手册'} · 规范手册`
      : (snapshot.activeConversationMeta?.title || snapshot.activeConversationTitle || snapshot.currentTitle || '本地 HTML 预览');
    studioTitleEl.textContent = titleText;
    studioTitleEl.title = titleText;
  }

  const showArchivedChip = !isConv && !isStandaloneMode && isPage && Boolean(snapshot.activeConversationMeta?.archived);
  studioArchivedEl.classList.toggle('ds-hidden', !showArchivedChip);

  convLockEl.classList.toggle('ds-hidden', !isConv || isStandaloneMode);
  if (isConv && !isStandaloneMode) {
    if (isDraftConversation) {
      convLockEl.classList.remove('is-calibratable');
      convLockEl.disabled = true;
      convLockEl.innerHTML = `${ICONS.chat}<span>新建对话</span>`;
      convLockEl.title = '新建对话（尚未发送第一条消息）';
    } else {
      const label = snapshot.activeConversationTitle || '当前对话';
      const canCalibrate = snapshot.conversationSource !== 'exact';
      convLockEl.classList.toggle('is-calibratable', canCalibrate);
      convLockEl.disabled = !canCalibrate;
      if (!canCalibrate) {
        convLockEl.innerHTML = `${ICONS.lock}<span>${escapeHtml(label)}</span>`;
        convLockEl.title = `已精准锁定当前对话：${label}`;
      } else if (snapshot.conversationSource === 'manual') {
        convLockEl.innerHTML = `${ICONS.lock}<span>${escapeHtml(label)}</span><span class="ds-cal-caret">▾</span>`;
        convLockEl.title = `已手动锁定对话：${label}（点击可重新校准）`;
      } else {
        convLockEl.innerHTML = `${ICONS.lock}<span>${escapeHtml(label)}</span><span class="ds-cal-tag">校准 ▾</span>`;
        convLockEl.title = `点击可校准为左侧正在聊的对话`;
      }
    }
  }

  vpSegEl.classList.toggle('ds-hidden', !isPage && !isSpec);
  tokenBadgeEl.classList.toggle('ds-hidden', !isPage);
  const showBackProto = isSpec && (isConv || (!specOpenedFromLibrary && Boolean(snapshot.activePagePath)));
  backProtoBtnEl.classList.toggle('ds-hidden', !showBackProto);
  backProtoBtnEl.innerHTML = `${ICONS.arrowLeft}<span>${snapshot.activePagePath ? '返回原型' : '返回'}</span>`;
  locateConvBtnEl.classList.toggle('ds-hidden', isConv || isStandaloneMode || !isPage || !snapshot.activeConversationMeta);
  annotateBtnEl.classList.toggle('ds-hidden', !isConv || !isPage);
  sourceBtnEl.classList.toggle('ds-hidden', !isConv || isStandaloneMode || !isPage);

  const showReveal = isPage && Boolean(snapshot.activePagePath);
  revealBtnEl.classList.toggle('ds-hidden', !showReveal);
  const showMore = (!isConv || isStandaloneMode) && isPage && Boolean(snapshot.activePagePath);
  moreBtnEl.classList.toggle('ds-hidden', !showMore);
  if (!showMore) moreMenuOpen = false;
  if (isStandaloneMode) {
    document.title = isPage && snapshot.currentTitle
      ? `${snapshot.currentTitle} · Design Studio`
      : 'Design Studio · 原型画布';
  }

  renderViewports();
  renderTokenBadge();
  renderConvPopover();
  renderCalibratePopover();
  renderTabMenu();
  moreCopyPathBtnEl.disabled = !(isPage && snapshot.activePagePath);
  moreOpenSpecBtnEl.disabled = !snapshot.activeSpec?.indexHtml;
  moreMenuEl.classList.toggle('ds-hidden', !(showMore && moreMenuOpen));
  renderTabs();
  renderPinsBar();

  if (isPage && selectedBriefSpecIds.size > 0) {
    selectedBriefSpecIds.clear();
  }

  annotateBtnEl.disabled = !isPage;
  if ((!isPage || !isConv) && annotateMode) {
    annotateMode = false;
  }
  annotateBtnEl.classList.toggle('is-active', annotateMode);
  annotateBannerEl.classList.toggle('ds-hidden', !(isConv && annotateMode));

  revealBtnEl.disabled = !(isPage && snapshot.activePagePath);
  sourceBtnEl.disabled = !(isPage && snapshot.activePagePath);

  if (snapshot.previewUrl) {
    emptyEl.classList.add('ds-hidden');
    frameShellEl.classList.remove('ds-hidden');
    const targetUrl = forceReloadFrame
      ? `${snapshot.previewUrl}?_r=${++reloadCounter}`
      : snapshot.previewUrl;
    if (forceReloadFrame || iframeEl.dataset.baseUrl !== snapshot.previewUrl) {
      iframeEl.dataset.baseUrl = snapshot.previewUrl;
      iframeEl.src = targetUrl;
    }
  } else {
    delete iframeEl.dataset.baseUrl;
    frameShellEl.classList.add('ds-hidden');
    emptyEl.classList.remove('ds-hidden');
    renderEmptyState();
  }

  updateFrameScaling();
  syncIframeState();
}

function render(forceReloadFrame = false) {
  if (!snapshot) return;
  syncSse(snapshot.previewOrigin);

  const showHome = surfaceMode === 'global' && globalView === 'home';
  homeEl.classList.toggle('ds-hidden', !showHome);
  studioEl.classList.toggle('ds-hidden', showHome);

  if (showHome) {
    closeHeaderPopovers();
    tokenPanelEl.classList.add('ds-hidden');
    convPopoverEl.classList.add('ds-hidden');
    moreMenuEl.classList.add('ds-hidden');
    calibratePopoverEl.classList.add('ds-hidden');
    tabMenuEl.classList.add('ds-hidden');
    hiddenTabsPopoverEl.classList.add('ds-hidden');
    renderGlobalHome();
  } else {
    renderStudio(forceReloadFrame);
  }
}

function applyConversationSnapshot(next: CanvasSnapshot, forceReload: boolean) {
  if (surfaceMode === 'conversation' && next.activeConversationId) {
    if (next.conversationSource === 'exact') {
      pinnedConversationId = next.activeConversationId;
      pinnedSource = 'exact';
    } else if (next.conversationSource === 'manual') {
      pinnedConversationId = next.activeConversationId;
      pinnedSource = 'manual';
    } else if (!pinnedConversationId || pinnedSource === 'none') {
      pinnedConversationId = next.activeConversationId;
      pinnedSource = 'detected';
    }
  }
  snapshot = next;
  render(forceReload);
}

async function refreshSnapshotAndFrame() {
  try {
    const res = await app.callServerTool({
      name: 'app_get_state',
      arguments: scopeParams(),
    });
    if (res.structuredContent) {
      applyConversationSnapshot(res.structuredContent as unknown as CanvasSnapshot, true);
    }
  } catch (err) {
    console.error('[design-studio] refresh failed:', err);
  }
}

async function savePins(nextPins: PinItem[], targetPagePath?: string, syncComposer = true) {
  const pagePath = targetPagePath || snapshot?.activePagePath;
  if (!pagePath) return;
  const renumbered = nextPins.map((p, i) => ({
    ...p,
    number: i + 1,
    status: p.status === 'sent' ? 'sent' : 'open',
  }));
  const res = await app.callServerTool({
    name: 'app_save_pins',
    arguments: { ...scopeParams(), pagePath, pins: renumbered },
  });
  if (res.structuredContent) {
    snapshot = res.structuredContent as unknown as CanvasSnapshot;
    render(false);
    if (syncComposer) {
      await syncOpenPinsToChat();
    }
  }
}

async function updateConversationPins(
  action: 'mark_all_open_sent' | 'resolve_sent' | 'clear_open' | 'delete_one' | 'reopen_one',
  opts: { pagePath?: string; pinId?: string; text?: string } = {},
  syncComposer = true,
) {
  if (!snapshot) return;
  const allPagePaths = Array.from(new Set([
    ...(snapshot.pages || []).map((p) => p.path),
    ...getAllConversationPins().map((p) => p.pagePath),
  ].filter(Boolean)));
  const res = await app.callServerTool({
    name: 'app_update_conversation_pins',
    arguments: {
      ...scopeParams(),
      action,
      pagePaths: allPagePaths,
      ...(opts.pagePath ? { pagePath: opts.pagePath } : {}),
      ...(opts.pinId ? { pinId: opts.pinId } : {}),
      ...(opts.text ? { text: opts.text } : {}),
    },
  });
  if (res.structuredContent) {
    snapshot = res.structuredContent as unknown as CanvasSnapshot;
    render(false);
    if (syncComposer) {
      await syncOpenPinsToChat();
    }
  }
}

function openCommentPopover(pick: PickedElement | null, existingPin: (PinItem & { pagePath?: string }) | null) {
  pendingPick = pick;
  editingPinId = existingPin ? existingPin.id : null;
  editingPinPagePath = existingPin?.pagePath || snapshot?.activePagePath || null;
  editingPinStatus = existingPin?.status === 'sent' ? 'sent' : 'open';

  if (existingPin) {
    popoverLabelEl.textContent = editingPinStatus === 'sent'
      ? `待验收批注 #${existingPin.number}`
      : `编辑批注 #${existingPin.number}`;
    targetPreviewEl.textContent = existingPin.targetLabel || existingPin.elementText || existingPin.selector;
    commentInputEl.value = existingPin.text;
    commentDeleteBtnEl.classList.remove('ds-hidden');
    commentResolveBtnEl.classList.toggle('ds-hidden', editingPinStatus !== 'sent');
    commentSaveBtnEl.textContent = editingPinStatus === 'sent' ? '更新并重新待发' : '保存修改';
  } else if (pick) {
    popoverLabelEl.textContent = `新增批注 #${(snapshot?.pins.length || 0) + 1}`;
    targetPreviewEl.textContent = pick.targetLabel || (pick.elementText ? `${pick.tag} · ${pick.elementText}` : pick.tag);
    commentInputEl.value = '';
    commentDeleteBtnEl.classList.add('ds-hidden');
    commentResolveBtnEl.classList.add('ds-hidden');
    commentSaveBtnEl.textContent = '保存钉子';
  }

  const stageRect = stageEl.getBoundingClientRect();
  const left = Math.min(window.innerWidth - 348, Math.max(12, stageRect.left + (pick?.clientX ?? 80)));
  const top = Math.min(window.innerHeight - 230, Math.max(54, stageRect.top + (pick?.clientY ?? 80)));
  commentPopoverEl.style.left = `${Math.round(left)}px`;
  commentPopoverEl.style.top = `${Math.round(top)}px`;
  commentPopoverEl.classList.remove('ds-hidden');
  syncIframeState();
  window.setTimeout(() => commentInputEl.focus(), 20);
}

function closeCommentPopover() {
  pendingPick = null;
  editingPinId = null;
  editingPinPagePath = null;
  editingPinStatus = 'open';
  commentPopoverEl.classList.add('ds-hidden');
  syncIframeState();
}

function buildCleanHumanPinMessage(openPins: ConversationPinItem[]) {
  const byPage = new Map<string, ConversationPinItem[]>();
  for (const p of openPins) {
    if (!byPage.has(p.pagePath)) byPage.set(p.pagePath, []);
    byPage.get(p.pagePath)!.push(p);
  }
  const pageGroups = Array.from(byPage.values());
  const formatLine = (idx: number, p: ConversationPinItem) => {
    const label = p.targetLabel ? `${p.targetLabel}：` : '';
    return `${idx}. ${label}${p.text}`;
  };

  if (pageGroups.length === 1) {
    const list = pageGroups[0];
    const title = list[0].pageTitle || '当前页面';
    return [
      `请按画布上的 ${list.length} 条批注修改「${title}」：`,
      ...list.map((p, i) => formatLine(i + 1, p)),
    ].join('\n');
  }

  const lines = [`请按画布上的 ${openPins.length} 条批注修改以下 ${pageGroups.length} 个页面：`];
  let seq = 1;
  for (const list of pageGroups) {
    lines.push(`【${list[0].pageTitle}】`);
    for (const p of list) {
      lines.push(formatLine(seq++, p));
    }
  }
  return lines.join('\n');
}

function buildStandalonePinPrompt(openPins: ConversationPinItem[]) {
  const humanBody = buildCleanHumanPinMessage(openPins);
  return `请先调用 Design Studio 的 get_design_pins 读取画布上这 ${openPins.length} 条批注的精确元素定位与对应规范，按规范精准修改页面、体检通过后再调用 open_design_canvas 刷新画布。\n\n${humanBody}`;
}

async function submitPinsToAi() {
  const openPins = getAllConversationPins().filter((p) => p.status !== 'sent');
  if (!openPins.length) return;

  if (isStandaloneMode) {
    const promptText = buildStandalonePinPrompt(openPins);
    pinSendBtnEl.disabled = true;
    pinSendBtnEl.textContent = '复制中…';
    try {
      const copied = await copyText(promptText);
      await updateConversationPins('mark_all_open_sent', {}, false);
      annotateMode = false;
      render(false);
      showToast(copied
        ? `已复制修改指令！切回 ${hostAppLabel} 按 ${pasteShortcutLabel} 回车即可精准修改`
        : `批注已转入「待验收」，切回 ${hostAppLabel} 说「按画布批注修改」即可`);
    } catch (err) {
      console.error('[design-studio] standalone pin submit failed:', err);
      showToast('操作失败，请重试');
    } finally {
      pinSendBtnEl.disabled = false;
      pinSendBtnEl.textContent = `复制给 ${hostAppLabel} 修改 →`;
    }
    return;
  }

  const caps = app.getHostCapabilities();
  if (!caps?.message) {
    showToast('请在对话侧边栏打开 Design Studio 使用定点修改');
    return;
  }

  const promptText = buildCleanHumanPinMessage(openPins);
  pinSendBtnEl.disabled = true;
  pinSendBtnEl.textContent = '发送中…';
  try {
    // Clear pending composer pill so it won't stick onto the user's next unrelated message
    if (caps.updateModelContext) {
      try {
        await app.updateModelContext({ content: [] });
      } catch {}
    }
    const res = await app.sendMessage({
      role: 'user',
      content: [{ type: 'text', text: promptText }],
    });
    if (!res?.isError) {
      await updateConversationPins('mark_all_open_sent', {}, false);
      annotateMode = false;
      render(false);
      showToast('已发给 AI 修改，批注已转入「待验收」');
    } else {
      showToast('发送失败，请重试');
    }
  } catch (err) {
    console.error('[design-studio] sendMessage failed:', err);
    showToast('发送失败，请检查对话连接');
  } finally {
    pinSendBtnEl.disabled = false;
    pinSendBtnEl.textContent = '发给 AI 修改 →';
  }
}

async function openLocalTarget(targetPath: string) {
  browseError = '';
  browseNotice = '';
  try {
    if (modalKind === 'spec-root') {
      const res = await app.callServerTool({
        name: 'app_add_spec_root',
        arguments: { ...scopeParams(), dirPath: targetPath },
      });
      if (res.isError) {
        browseError = (res.content?.[0] as any)?.text || '添加失败';
        renderOpenModal();
        return;
      }
      if (res.structuredContent) {
        const payload = res.structuredContent as unknown as (CanvasSnapshot & {
          lastAddedSpecRoot?: { path: string; specCount: number; specNames: string[] };
        });
        snapshot = payload;
        openModalVisible = false;
        openModalEl.classList.add('ds-hidden');
        render(false);
        const added = payload.lastAddedSpecRoot;
        if (added && added.specCount > 0) {
          const previewNames = added.specNames.slice(0, 3).join('、');
          const more = added.specNames.length > 3 ? ` 等 ${added.specCount} 套` : '';
          showToast(`已添加目录，识别到 ${added.specCount} 套规范（${previewNames}${more}）`);
        } else {
          showToast('已添加目录（当前未识别到规范，放入规范包后会自动出现）');
        }
      }
      return;
    }

    const res = await app.callServerTool({
      name: 'app_open_local_path',
      arguments: { ...scopeParams(), targetPath },
    });
    if (res.isError) {
      browseError = (res.content?.[0] as any)?.text || '打开失败';
      renderOpenModal();
      return;
    }
    if (res.structuredContent) {
      snapshot = res.structuredContent as unknown as CanvasSnapshot;
      openModalVisible = false;
      openModalEl.classList.add('ds-hidden');
      if (isStandaloneMode) {
        surfaceMode = 'conversation';
        pinnedConversationId = snapshot.activeConversationId || null;
        pinnedSource = pinnedConversationId ? 'exact' : 'none';
        specOpenedFromLibrary = false;
        globalView = 'preview';
      } else if (surfaceMode === 'global') {
        specOpenedFromLibrary = false;
        globalView = 'preview';
      }
      render(true);
      showToast('已打开页面');
    }
  } catch (err) {
    browseError = err instanceof Error ? err.message : '操作失败';
    renderOpenModal();
  }
}

async function triggerNativeSpecFolderPick() {
  if (nativePicking) return;
  nativePicking = true;
  browseError = '';
  browseNotice = '';
  if (openModalVisible) renderOpenModal();
  try {
    const res = await app.callServerTool({
      name: 'app_pick_folder',
      arguments: {
        prompt: '请选择设计规范所在的文件夹（总目录或单套规范均可）',
        ...(browseData?.currentDir ? { defaultDir: browseData.currentDir } : {}),
      },
    });
    const picked = res.structuredContent as unknown as {
      supported?: boolean;
      cancelled?: boolean;
      path?: string | null;
      specCount?: number;
      specNames?: string[];
    } | undefined;

    if (!picked?.supported) {
      if (!openModalVisible) openFileModal('spec-root');
      browseNotice = '当前环境暂不支持系统文件夹窗口，可以直接在下方浏览或粘贴路径添加。';
      renderOpenModal();
      return;
    }
    if (picked.cancelled || !picked.path) {
      return;
    }
    if ((picked.specCount || 0) > 0) {
      modalKind = 'spec-root';
      await openLocalTarget(picked.path);
      return;
    }
    // User picked a folder with 0 detected specs — open modal right inside it with helpful guidance
    if (!openModalVisible) {
      openFileModal('spec-root', picked.path);
    } else {
      await loadBrowseDir(picked.path);
    }
    const baseName = picked.path.split(/[\\/]/).filter(Boolean).pop() || picked.path;
    browseNotice = `所选文件夹「${baseName}」里暂未识别到设计规范（需含入口文档和样式或 manifest.json）。你可以点进下方子文件夹看看，或点右侧「仍然添加」。`;
    renderOpenModal();
  } catch {
    if (!openModalVisible) openFileModal('spec-root');
    browseNotice = '未能拉起系统文件夹窗口，请直接在下方浏览选择。';
    renderOpenModal();
  } finally {
    nativePicking = false;
    if (openModalVisible) renderOpenModal();
  }
}

async function loadBrowseDir(dirPath?: string) {
  browseError = '';
  try {
    const isSpecRoot = modalKind === 'spec-root';
    const res = await app.callServerTool({
      name: 'app_browse_dir',
      arguments: {
        ...(dirPath ? { dirPath } : {}),
        ...(browseQuery ? { query: browseQuery } : {}),
        dirsOnly: isSpecRoot,
        detectSpecs: isSpecRoot,
      },
    });
    if (res.isError) {
      browseError = (res.content?.[0] as any)?.text || '读取目录失败';
    } else if (res.structuredContent) {
      browseData = res.structuredContent as unknown as BrowseResult;
    }
  } catch (err) {
    browseError = err instanceof Error ? err.message : '读取目录失败';
  }
  renderOpenModal();
}

function openFileModal(kind: 'file' | 'spec-root' = 'file', initialDir?: string, initialSpecTab: 'remote' | 'local' = 'remote') {
  modalKind = kind;
  openModalVisible = true;
  browseError = '';
  browseNotice = '';
  browseQuery = '';
  browseData = null;
  pathInputEl.value = '';
  openModalTab = kind === 'spec-root' ? 'browse' : 'recent';
  specModalTab = initialDir ? 'local' : initialSpecTab;

  modalTitleEl.textContent = kind === 'spec-root' ? '添加设计规范源' : '打开本地 HTML 原型';
  pathInputEl.placeholder = '粘贴任意 .html 文件或文件夹路径，回车直接打开';
  modalPathbarEl.classList.toggle('ds-hidden', kind === 'spec-root');
  modalTabsEl.classList.remove('ds-hidden');

  if (kind === 'spec-root') {
    mtabRecentEl.textContent = '在线规范库（推荐）';
    mtabBrowseEl.textContent = '本地文件夹';
  } else {
    mtabRecentEl.textContent = '最近 & 项目内';
    mtabBrowseEl.textContent = '浏览文件夹';
  }

  openModalEl.classList.remove('ds-hidden');
  renderOpenModal();
  if (kind === 'spec-root' && specModalTab === 'local') {
    loadBrowseDir(initialDir ?? undefined);
  } else if (kind === 'file' && openModalTab === 'browse') {
    loadBrowseDir(initialDir ?? (snapshot?.workspaceDir || undefined));
  }
}

function closeFileModal() {
  openModalVisible = false;
  openModalEl.classList.add('ds-hidden');
}

async function submitRemoteSpecSource() {
  const url = remoteFormUrl.trim();
  if (!url) {
    browseError = '请输入团队设计规范的 GitHub 仓库链接';
    renderOpenModal();
    return;
  }
  remoteConnecting = true;
  browseError = '';
  browseNotice = '';
  renderOpenModal();
  try {
    const res = await app.callServerTool({
      name: 'app_add_remote_spec_source',
      arguments: {
        ...scopeParams(),
        repoUrl: url,
        ...(remoteFormBranch.trim() ? { branch: remoteFormBranch.trim() } : {}),
        ...(remoteFormSubpath.trim() ? { subpath: remoteFormSubpath.trim() } : {}),
        ...(remoteFormToken.trim() ? { token: remoteFormToken.trim() } : {}),
      },
    });
    if (res.isError) {
      browseError = (res.content?.[0] as any)?.text || '连接在线规范库失败';
      if (/访问凭证|私有仓库/.test(browseError)) {
        remoteFormAdvOpen = true;
      }
      renderOpenModal();
      return;
    }
    if (res.structuredContent) {
      const payload = res.structuredContent as unknown as (CanvasSnapshot & {
        lastAddedRemoteSpec?: { label: string; specCount: number; specNames: string[]; suppressedCount?: number };
      });
      snapshot = payload;
      remoteFormUrl = '';
      remoteFormBranch = '';
      remoteFormSubpath = '';
      remoteFormToken = '';
      remoteFormAdvOpen = false;
      openModalVisible = false;
      openModalEl.classList.add('ds-hidden');
      render(false);
      const added = payload.lastAddedRemoteSpec;
      if (added) {
        const names = added.specNames.slice(0, 3).join('、');
        const dupTip = added.suppressedCount ? `，已自动隐藏 ${added.suppressedCount} 套旧版重复本地规范` : '';
        showToast(`已订阅并同步 ${added.specCount} 套最新规范（${names}）${dupTip}`);
      } else {
        showToast('已订阅并同步在线规范库');
      }
    }
  } catch (err) {
    browseError = err instanceof Error ? err.message : '连接失败，请检查网络';
    renderOpenModal();
  } finally {
    remoteConnecting = false;
    if (openModalVisible) renderOpenModal();
  }
}

async function checkRemoteSpecs(silent = false, sourceId?: string) {
  if (remoteChecking) return;
  remoteChecking = true;
  if (!silent && surfaceMode === 'global') renderGlobalHome();
  try {
    const res = await app.callServerTool({
      name: 'app_check_remote_specs',
      arguments: {
        ...scopeParams(),
        ...(sourceId ? { sourceId } : {}),
        silent,
      },
    });
    if (res.structuredContent) {
      snapshot = res.structuredContent as unknown as CanvasSnapshot;
      render(false);
      if (!silent) {
        showToast(snapshot.hasRemoteSpecUpdates ? '发现设计规范有新版，可点击「一键更新」' : '全部在线设计规范已是最新版本');
      }
    }
  } catch {
    if (!silent) showToast('检查更新失败，请稍后重试');
  } finally {
    remoteChecking = false;
    if (!silent) render(false);
  }
}

async function syncRemoteSpec(sourceId?: string) {
  if (remoteSyncingId) return;
  remoteSyncingId = sourceId || '__all__';
  render(false);
  try {
    const res = await app.callServerTool({
      name: 'app_sync_remote_spec',
      arguments: {
        ...scopeParams(),
        ...(sourceId && sourceId !== '__all__' ? { sourceId } : {}),
      },
    });
    if (res.isError) {
      showToast((res.content?.[0] as any)?.text || '同步失败，请稍后重试');
      return;
    }
    if (res.structuredContent) {
      const payload = res.structuredContent as unknown as (CanvasSnapshot & {
        syncSummary?: { upgraded?: Array<{ name: string; from: string; to: string }> };
      });
      snapshot = payload;
      render(false);
      const upgraded = payload.syncSummary?.upgraded || [];
      if (upgraded.length) {
        const summary = upgraded.map((u) => `${u.name.replace(/设计规范$/, '')} ${u.to}`).join('、');
        showToast(`设计规范已更新：${summary}`);
      } else {
        showToast('在线设计规范已同步至最新');
      }
    }
  } catch {
    showToast('同步失败，请检查网络连接');
  } finally {
    remoteSyncingId = null;
    render(false);
  }
}

function maybeAutoCheckRemoteSpecs() {
  if (autoCheckTriggered || !snapshot) return;
  const sources = snapshot.remoteSpecSources || [];
  if (!sources.length) return;
  const FIVE_MIN = 5 * 60 * 1000;
  const now = Date.now();
  const needsCheck = sources.some((s) => !s.lastCheckedAt || (now - s.lastCheckedAt) > FIVE_MIN);
  if (!needsCheck) return;
  autoCheckTriggered = true;
  void checkRemoteSpecs(true);
}

async function checkPluginForUpdate(silent = false) {
  if (pluginCheckingUpdate) return;
  pluginCheckingUpdate = true;
  if (!silent && surfaceMode === 'global') renderGlobalHome();
  try {
    const res = await app.callServerTool({
      name: 'app_check_plugin_update',
      arguments: {
        ...scopeParams(),
        silent,
        autoInstall: true,
      },
    });
    if (res.structuredContent) {
      const payload = res.structuredContent as unknown as (CanvasSnapshot & {
        pluginUpdateCheck?: { ok: boolean; hasUpdate: boolean; autoInstalled: boolean; appliedVersion: string | null; error: string | null };
      });
      snapshot = payload;
      render(false);
      const info = payload.pluginUpdateCheck;
      if (info?.autoInstalled && info.appliedVersion) {
        showToast(`已自动更新至 Design Studio v${info.appliedVersion}，重新打开面板即可使用`);
      } else if (!silent) {
        if (!info?.ok) {
          showToast(info?.error || '检查更新失败，请稍后重试');
        } else if (info.hasUpdate) {
          showToast(`发现新版本 v${payload.pluginUpdate?.latestVersion || ''}，可点击「立即更新」`);
        } else {
          showToast(`当前已是最新版本（v${payload.pluginMeta?.version || ''}）`);
        }
      }
    }
  } catch {
    if (!silent) showToast('检查更新失败，请稍后重试');
  } finally {
    pluginCheckingUpdate = false;
    if (!silent) render(false);
  }
}

async function installPluginUpdateNow() {
  if (pluginInstallingUpdate) return;
  pluginInstallingUpdate = true;
  render(false);
  try {
    const res = await app.callServerTool({
      name: 'app_install_plugin_update',
      arguments: scopeParams(),
    });
    if (res.isError) {
      showToast((res.content?.[0] as any)?.text || '更新失败，当前版本未受影响');
      return;
    }
    if (res.structuredContent) {
      snapshot = res.structuredContent as unknown as CanvasSnapshot;
      render(false);
      const ver = snapshot.pluginUpdate?.appliedVersion || snapshot.pluginMeta?.version || '';
      showToast(`已更新至 Design Studio v${ver}，重新打开面板即可生效`);
    }
  } catch {
    showToast('更新失败，请检查网络连接');
  } finally {
    pluginInstallingUpdate = false;
    render(false);
  }
}

function maybeAutoCheckPluginUpdate() {
  if (pluginAutoCheckTriggered || !snapshot) return;
  const pu = snapshot.pluginUpdate;
  if (!pu || pu.status === 'applied') return;
  const TEN_MIN = 10 * 60 * 1000;
  const now = Date.now();
  if (pu.checkedAt && (now - pu.checkedAt) < TEN_MIN) return;
  pluginAutoCheckTriggered = true;
  void checkPluginForUpdate(true);
}

function renderOpenModal() {
  if (!openModalVisible) return;
  if (modalKind === 'spec-root') {
    mtabRecentEl.classList.toggle('is-active', specModalTab === 'remote');
    mtabBrowseEl.classList.toggle('is-active', specModalTab === 'local');
  } else {
    mtabRecentEl.classList.toggle('is-active', openModalTab === 'recent');
    mtabBrowseEl.classList.toggle('is-active', openModalTab === 'browse');
  }

  let html = '';
  if (browseError) {
    html += `<div class="ds-modal-error">${escapeHtml(browseError)}</div>`;
  }
  if (browseNotice) {
    html += `<div class="ds-modal-notice">${ICONS.warn}<span>${escapeHtml(browseNotice)}</span></div>`;
  }

  if (modalKind === 'spec-root' && specModalTab === 'remote') {
    html += `
      <div class="ds-remote-form">
        <div class="ds-remote-intro">
          <strong>订阅团队在线设计规范库</strong>
          <span>粘贴 GitHub 仓库链接后，插件会只精准同步其中的规范目录（自动识别 <code>规范/</code>、<code>设计规范/</code> 等），并在本地保留离线镜像；以后设计师更新规范时自动提醒一键同步。</span>
        </div>
        <div class="ds-field">
          <label class="ds-field-label" for="ds-remote-url">GitHub 仓库链接</label>
          <input id="ds-remote-url" class="ds-input" type="text" value="${escapeHtml(remoteFormUrl)}" placeholder="例如 https://github.com/团队名/设计规范仓库" ${remoteConnecting ? 'disabled' : ''} />
        </div>
        <details class="ds-remote-adv" ${remoteFormAdvOpen ? 'open' : ''}>
          <summary>高级选项 / 私有仓库访问凭证（可选）</summary>
          <div class="ds-remote-adv-body">
            <div class="ds-field-row">
              <div class="ds-field">
                <label class="ds-field-label" for="ds-remote-subpath">规范子目录（留空自动识别）</label>
                <input id="ds-remote-subpath" class="ds-input" type="text" value="${escapeHtml(remoteFormSubpath)}" placeholder="如 规范 或 specs" ${remoteConnecting ? 'disabled' : ''} />
              </div>
              <div class="ds-field" style="max-width:140px">
                <label class="ds-field-label" for="ds-remote-branch">分支</label>
                <input id="ds-remote-branch" class="ds-input" type="text" value="${escapeHtml(remoteFormBranch)}" placeholder="main" ${remoteConnecting ? 'disabled' : ''} />
              </div>
            </div>
            <div class="ds-field">
              <label class="ds-field-label" for="ds-remote-token">私有仓库个人访问凭证（可选）</label>
              <input id="ds-remote-token" class="ds-input" type="password" value="${escapeHtml(remoteFormToken)}" placeholder="留空则默认自动复用本机已登录的 GitHub 账号" ${remoteConnecting ? 'disabled' : ''} />
              <span class="ds-field-hint">仅当该仓库为私有、且这台电脑尚未登录 GitHub 时才需要填写；凭证仅保存在本机数据中，不会分享给他人。</span>
            </div>
          </div>
        </details>
        <div class="ds-remote-form-foot">
          <span class="ds-field-hint">同步完成后，同名旧本地规范会自动隐藏（原文件不删除）。</span>
          <button type="button" class="ds-btn ds-btn-primary" id="ds-btn-connect-remote" ${remoteConnecting ? 'disabled' : ''}>
            ${ICONS.cloud}<span>${remoteConnecting ? '正在连接并同步规范…' : '连接并同步规范'}</span>
          </button>
        </div>
      </div>
    `;
    openBodyEl.innerHTML = html;
    return;
  }

  if (modalKind === 'file' && openModalTab === 'recent') {
    const recent = snapshot?.recentItems || [];
    const wsFiles = snapshot?.workspaceHtmlFiles || [];

    html += '<div><div class="ds-modal-section-title">最近打开</div>';
    if (recent.length) {
      html += '<div class="ds-file-list">' + recent.map((item) => `
        <button type="button" class="ds-file-item" data-open-path="${escapeHtml(item.path)}">
          <div class="ds-file-main">
            <div class="ds-file-title">${ICONS.file}<span>${escapeHtml(item.title)}</span></div>
            <div class="ds-file-sub">${escapeHtml(item.dirName)} · ${escapeHtml(item.path)}</div>
          </div>
        </button>
      `).join('') + '</div>';
    } else {
      html += '<div style="font-size:12px;color:var(--ds-text-muted)">还没有最近打开记录</div>';
    }
    html += '</div>';

    html += '<div><div class="ds-modal-section-title">当前工作区内的 HTML 页面</div>';
    if (wsFiles.length) {
      html += '<div class="ds-file-list">' + wsFiles.map((item) => `
        <button type="button" class="ds-file-item" data-open-path="${escapeHtml(item.path)}">
          <div class="ds-file-main">
            <div class="ds-file-title">${ICONS.file}<span>${escapeHtml(item.title)}</span></div>
            <div class="ds-file-sub">${escapeHtml(item.relPath)}</div>
          </div>
        </button>
      `).join('') + '</div>';
    } else {
      html += '<div style="font-size:12px;color:var(--ds-text-muted)">当前工作区暂未扫描到 HTML 文件，可切到「浏览文件夹」打开其他位置的页面</div>';
    }
    html += '</div>';

    openBodyEl.innerHTML = html;
    return;
  }

  const isSpecRoot = modalKind === 'spec-root';
  if (isSpecRoot) {
    const pickLabel = snapshot?.pluginMeta?.platform === 'win32'
      ? (nativePicking ? '正在打开系统窗口…' : '选择本地文件夹…')
      : (nativePicking ? '正在打开访达…' : '从访达选择文件夹…');
    html += `
      <div class="ds-pick-hero">
        <div class="ds-pick-hero-text">
          <strong>直接从电脑挑选规范文件夹</strong>
          <span>可选「包含多套规范的总文件夹」或「单套规范文件夹」，只读引用不改原文件</span>
        </div>
        <button type="button" class="ds-btn ds-btn-primary" id="ds-btn-native-pick" ${nativePicking ? 'disabled' : ''}>
          ${ICONS.folder}<span>${pickLabel}</span>
        </button>
      </div>
      <div class="ds-modal-divider"><span>或直接在下方浏览选择（自动识别含规范的文件夹）</span></div>
    `;
  }

  const quickRoots = browseData?.quickRoots || [];
  html += '<div class="ds-browse-tools">';
  if (browseData?.parentDir) {
    html += `<button type="button" class="ds-pill-btn" data-browse-dir="${escapeHtml(browseData.parentDir)}">↑ 上一级</button>`;
  }
  for (const qr of quickRoots) {
    html += `<button type="button" class="ds-pill-btn" data-browse-dir="${escapeHtml(qr.path)}">${escapeHtml(qr.label)}</button>`;
  }
  html += `<input id="ds-browse-search" class="ds-input" style="height:26px;flex:1;min-width:120px" type="text" value="${escapeHtml(browseQuery)}" placeholder="${isSpecRoot ? '搜索文件夹名…' : '过滤文件夹或文件名…'}" />`;
  html += '</div>';

  if (browseData) {
    if (isSpecRoot) {
      const info = browseData.currentSpecInfo;
      const specCount = info?.specCount || 0;
      const specSummary = specCount > 0
        ? (info?.isSelfSpec
            ? `已识别为规范：${info.specNames[0]}`
            : `已识别到 ${specCount} 套规范：${info!.specNames.slice(0, 3).join('、')}${specCount > 3 ? ' 等' : ''}`)
        : '当前目录未直接识别到规范，请点进下方带绿色标记的文件夹';
      html += `
        <div class="ds-spec-cwd-card ${specCount > 0 ? 'has-specs' : ''}">
          <div class="ds-spec-cwd-main">
            <div class="ds-browse-cwd-path" title="${escapeHtml(browseData.currentDir)}">${escapeHtml(browseData.currentDir)}</div>
            <div class="ds-spec-cwd-status">${specCount > 0 ? ICONS.check : ''}<span>${escapeHtml(specSummary)}</span></div>
          </div>
          <button type="button" class="ds-btn ds-btn-sm ${specCount > 0 ? 'ds-btn-primary' : ''}" data-open-path="${escapeHtml(browseData.currentDir)}">
            ${specCount > 0 ? '添加此文件夹' : '仍然添加'}
          </button>
        </div>
      `;
    } else {
      const showCwdAction = browseData.htmlFiles.length > 0;
      html += `
        <div class="ds-browse-cwd">
          <span class="ds-browse-cwd-path" title="${escapeHtml(browseData.currentDir)}">${escapeHtml(browseData.currentDir)}</span>
          ${showCwdAction ? `<button type="button" class="ds-btn ds-btn-sm ds-btn-primary" data-open-path="${escapeHtml(browseData.currentDir)}">打开此目录 (${browseData.htmlFiles.length})</button>` : ''}
        </div>
      `;
    }

    const items: string[] = [];
    for (const d of browseData.dirs) {
      const count = d.specCount || 0;
      if (isSpecRoot && count > 0) {
        const badgeText = d.isSelfSpec ? '设计规范' : `含 ${count} 套规范`;
        const subNames = d.specNames && d.specNames.length ? d.specNames.slice(0, 3).join(' · ') : '';
        items.push(`
          <div class="ds-file-item is-spec-match">
            <button type="button" class="ds-file-hit" data-browse-dir="${escapeHtml(d.path)}">
              <div class="ds-file-main">
                <div class="ds-file-title">
                  ${ICONS.folder}
                  <span>${escapeHtml(d.name)}</span>
                  <span class="ds-spec-hit-pill ds-tnum">${escapeHtml(badgeText)}</span>
                </div>
                ${subNames ? `<div class="ds-file-sub">${escapeHtml(subNames)}</div>` : ''}
              </div>
            </button>
            <div class="ds-file-row-acts">
              <button type="button" class="ds-btn ds-btn-sm ds-btn-primary" data-open-path="${escapeHtml(d.path)}">添加</button>
              <button type="button" class="ds-btn ds-btn-sm ds-btn-ghost" data-browse-dir="${escapeHtml(d.path)}" title="进入查看内部文件夹">进入 ›</button>
            </div>
          </div>
        `);
      } else {
        items.push(`
          <button type="button" class="ds-file-item" data-browse-dir="${escapeHtml(d.path)}">
            <div class="ds-file-main"><div class="ds-file-title">${ICONS.folder}<span>${escapeHtml(d.name)}</span></div></div>
            <span style="font-size:11px;color:var(--ds-text-muted)">进入 ›</span>
          </button>
        `);
      }
    }
    if (!isSpecRoot) {
      for (const f of browseData.htmlFiles) {
        items.push(`
          <button type="button" class="ds-file-item" data-open-path="${escapeHtml(f.path)}">
            <div class="ds-file-main">
              <div class="ds-file-title">${ICONS.file}<span>${escapeHtml(f.title)}</span></div>
              <div class="ds-file-sub">${escapeHtml(f.name)}</div>
            </div>
            <span style="font-size:11px;color:var(--ds-accent-text);font-weight:600">打开</span>
          </button>
        `);
      }
    }
    html += items.length
      ? `<div class="ds-file-list">${items.join('')}</div>`
      : `<div style="font-size:12px;color:var(--ds-text-muted)">这个文件夹里没有${isSpecRoot ? '子文件夹' : '子文件夹或 HTML 文件'}</div>`;

    if (isSpecRoot) {
      html += `
        <div class="ds-inline-paste">
          <input id="ds-spec-paste-input" class="ds-input" type="text" placeholder="或直接粘贴本地文件夹路径，回车添加（例如 ~/Documents/设计规范）" />
          <button type="button" class="ds-btn ds-btn-sm" id="ds-spec-paste-go">添加</button>
        </div>
      `;
    }
  } else {
    html += '<div style="font-size:12px;color:var(--ds-text-muted)">正在扫描文件夹…</div>';
  }

  const wasSearchFocused = document.activeElement && (document.activeElement as HTMLElement).id === 'ds-browse-search';
  const selStart = wasSearchFocused ? (document.activeElement as HTMLInputElement).selectionStart : null;
  openBodyEl.innerHTML = html;
  if (wasSearchFocused) {
    const nextInput = document.getElementById('ds-browse-search') as HTMLInputElement | null;
    if (nextInput) {
      nextInput.focus();
      if (selStart !== null) nextInput.setSelectionRange(selStart, selStart);
    }
  }
}

async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    if (ok) return true;
  } catch {}
  if (isStandaloneMode) {
    try {
      const res = await app.callServerTool({
        name: 'app_copy_to_clipboard',
        arguments: { text },
      });
      return Boolean((res?.structuredContent as any)?.ok);
    } catch {}
  }
  return false;
}

// Home Rail & Lobby events
document.querySelectorAll<HTMLElement>('[data-home-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    homeTab = btn.dataset.homeTab as typeof homeTab;
    renderGlobalHome();
  });
});

brandVerEl.addEventListener('click', () => {
  homeTab = 'changelog';
  renderGlobalHome();
});

document.getElementById('ds-home-open-local')!.addEventListener('click', () => openFileModal('file'));

document.getElementById('ds-home-back-canvas')?.addEventListener('click', async () => {
  closeHeaderPopovers();
  specOpenedFromLibrary = false;
  surfaceMode = 'conversation';
  globalView = 'preview';
  await refreshSnapshotAndFrame();
});

homeInnerEl.addEventListener('click', async (e) => {
  const target = e.target as HTMLElement;

  const protoCard = target.closest<HTMLElement>('[data-open-conv]');
  if (protoCard) {
    const convId = protoCard.dataset.openConv!;
    const pagePath = protoCard.dataset.openConvPage || undefined;
    const res = await app.callServerTool({
      name: 'app_select_conversation',
      arguments: { surfaceMode: 'global', conversationId: convId, ...(pagePath ? { pagePath } : {}) },
    });
    if (res.structuredContent) {
      snapshot = res.structuredContent as unknown as CanvasSnapshot;
      specOpenedFromLibrary = false;
      closeHeaderPopovers();
      if (isStandaloneMode) {
        surfaceMode = 'conversation';
        pinnedConversationId = convId;
        pinnedSource = 'exact';
      }
      globalView = 'preview';
      render(true);
    }
    return;
  }

  const scopeBtn = target.closest<HTMLElement>('[data-scope]');
  if (scopeBtn) {
    const res = await app.callServerTool({
      name: 'app_set_global_filters',
      arguments: { scopeFilter: scopeBtn.dataset.scope as 'project' | 'all' },
    });
    if (res.structuredContent) {
      snapshot = res.structuredContent as unknown as CanvasSnapshot;
      render(false);
    }
    return;
  }

  const viewSpecBtn = target.closest<HTMLElement>('[data-view-spec]');
  if (viewSpecBtn) {
    const specId = viewSpecBtn.dataset.viewSpec!;
    const relHtml = viewSpecBtn.dataset.viewSpecHtml!;
    await app.callServerTool({
      name: 'app_select_spec',
      arguments: { surfaceMode: 'global', specId, applyTo: 'spec-preview' },
    });
    const res = await app.callServerTool({
      name: 'app_select_page',
      arguments: { surfaceMode: 'global', specPreviewRelPath: relHtml, specId },
    });
    if (res.structuredContent) {
      snapshot = res.structuredContent as unknown as CanvasSnapshot;
      specOpenedFromLibrary = true;
      closeHeaderPopovers();
      globalView = 'preview';
      render(true);
    }
    return;
  }

  const revealSpecBtn = target.closest<HTMLElement>('[data-reveal-spec]');
  if (revealSpecBtn) {
    const res = await app.callServerTool({
      name: 'app_reveal_in_finder',
      arguments: { filePath: revealSpecBtn.dataset.revealSpec! },
    });
    if (res.isError) {
      showToast((res.content?.[0] as any)?.text || '打开目录失败');
    } else {
      showToast('已在访达中打开规范目录');
    }
    return;
  }

  const rmRootBtn = target.closest<HTMLElement>('[data-rm-root]');
  if (rmRootBtn) {
    const res = await app.callServerTool({
      name: 'app_remove_spec_root',
      arguments: { surfaceMode: 'global', dirPath: rmRootBtn.dataset.rmRoot! },
    });
    if (res.structuredContent) {
      snapshot = res.structuredContent as unknown as CanvasSnapshot;
      render(false);
      showToast('已移除规范目录');
    }
    return;
  }

  if (target.closest('#ds-btn-toggle-spec-guide')) {
    specGuideOpen = !specGuideOpen;
    renderGlobalHome();
    return;
  }

  if (target.closest('#ds-btn-close-spec-guide')) {
    specGuideOpen = false;
    renderGlobalHome();
    return;
  }

  const viewSpecClBtn = target.closest<HTMLElement>('[data-view-spec-cl]');
  if (viewSpecClBtn) {
    const specId = viewSpecClBtn.dataset.viewSpecCl!;
    const res = await app.callServerTool({
      name: 'app_get_spec_changelog',
      arguments: { specId },
    });
    if (res.structuredContent) {
      specChangelogData = res.structuredContent as unknown as SpecChangelogPayload;
      renderSpecChangelogModal();
    }
    return;
  }

  const syncRemoteBtn = target.closest<HTMLElement>('[data-sync-remote]');
  if (syncRemoteBtn) {
    await syncRemoteSpec(syncRemoteBtn.dataset.syncRemote!);
    return;
  }

  const rmRemoteBtn = target.closest<HTMLElement>('[data-rm-remote]');
  if (rmRemoteBtn) {
    const res = await app.callServerTool({
      name: 'app_remove_remote_spec_source',
      arguments: { surfaceMode: 'global', sourceId: rmRemoteBtn.dataset.rmRemote! },
    });
    if (res.structuredContent) {
      snapshot = res.structuredContent as unknown as CanvasSnapshot;
      render(false);
      showToast('已取消订阅该在线规范库');
    }
    return;
  }

  if (target.closest('#ds-btn-check-remotes') || target.closest('#ds-btn-settings-check-remotes')) {
    await checkRemoteSpecs(false);
    return;
  }

  if (target.closest('#ds-btn-manage-remotes') || target.closest('#ds-btn-manage-remotes-2')) {
    homeTab = 'settings';
    renderGlobalHome();
    return;
  }

  if (target.closest('#ds-btn-empty-pick-spec')) {
    triggerNativeSpecFolderPick();
    return;
  }

  if (
    target.closest('#ds-btn-add-spec-root')
    || target.closest('#ds-btn-empty-add-remote')
    || target.closest('#ds-btn-settings-add-remote')
  ) {
    openFileModal('spec-root', undefined, 'remote');
    return;
  }

  if (target.closest('#ds-btn-empty-add-spec') || target.closest('#ds-btn-settings-add-root')) {
    openFileModal('spec-root', undefined, 'local');
    return;
  }

  if (target.closest('#ds-btn-check-plugin-upd') || target.closest('#ds-btn-settings-check-plugin')) {
    await checkPluginForUpdate(false);
    return;
  }

  if (target.closest('#ds-btn-install-plugin-upd')) {
    await installPluginUpdateNow();
    return;
  }

  if (target.closest('#ds-btn-dismiss-plugin-upd')) {
    const res = await app.callServerTool({
      name: 'app_dismiss_plugin_update_notice',
      arguments: scopeParams(),
    });
    if (res.structuredContent) {
      snapshot = res.structuredContent as unknown as CanvasSnapshot;
      render(false);
    }
    return;
  }

  if (target.closest('#ds-btn-go-changelog')) {
    homeTab = 'changelog';
    renderGlobalHome();
    return;
  }

  const revealPluginBtn = target.closest<HTMLElement>('[data-reveal-plugin]');
  if (revealPluginBtn) {
    const res = await app.callServerTool({
      name: 'app_reveal_in_finder',
      arguments: { filePath: revealPluginBtn.dataset.revealPlugin! },
    });
    if (res.isError) {
      showToast((res.content?.[0] as any)?.text || '打开插件目录失败');
    } else {
      showToast('已在访达中打开插件目录');
    }
    return;
  }

  if (target.closest('#ds-btn-copy-team-guide')) {
    const ver = snapshot?.pluginMeta?.version || '1.0.0';
    const guideText = [
      `【Design Studio v${ver} · 团队产品经理 4 步上手指南】`,
      '',
      '1. 开聊前选规范：点「+ 新建会话」，再点右上角「+」打开右侧 Design Studio，勾选本次要用的一套或多套设计规范（如商家后台 / POS / QR 点餐），点「复制去左侧开聊」。',
      '2. 说需求自动出稿：直接用大白话描述功能、字段或发参考图，AI 会自动按所选规范出交互原型并推到右侧画布。',
      '3. 看原型与体检：右侧可直接点击交互、切换多端页面（H5 自动套手机框），顶部实时显示规范体检结果，越界可一键修回规范。',
      '4. 打钉子批注改稿：点顶部「批注」直接在画面上插钉子写修改意见（支持跨页一起标），标完点「发给 AI 修改 →」即可；改完后钉子转为「待验收」，核对满意点「通过」。',
    ].join('\n');
    const ok = await copyText(guideText);
    showToast(ok ? '已复制同事上手指南，可直接发飞书给同事' : '复制失败，请重试');
    return;
  }

  if (target.closest('#ds-home-empty-open')) {
    openFileModal('file');
  }
});

homeInnerEl.addEventListener('input', (e) => {
  const input = e.target as HTMLInputElement;
  if (input && input.id === 'ds-home-search') {
    const selStart = input.selectionStart;
    homeQuery = input.value;
    renderGlobalHome();
    const nextInput = document.getElementById('ds-home-search') as HTMLInputElement | null;
    if (nextInput) {
      nextInput.focus();
      if (selStart !== null) nextInput.setSelectionRange(selStart, selStart);
    }
  }
});

homeInnerEl.addEventListener('change', async (e) => {
  const input = e.target as HTMLInputElement;
  if (input && input.id === 'ds-chk-archived') {
    const res = await app.callServerTool({
      name: 'app_set_global_filters',
      arguments: { includeArchived: input.checked },
    });
    if (res.structuredContent) {
      snapshot = res.structuredContent as unknown as CanvasSnapshot;
      render(false);
    }
    return;
  }
  if (input && input.id === 'ds-chk-suppress-dup') {
    const res = await app.callServerTool({
      name: 'app_set_spec_preferences',
      arguments: { surfaceMode: 'global', suppressDuplicateLocal: input.checked },
    });
    if (res.structuredContent) {
      snapshot = res.structuredContent as unknown as CanvasSnapshot;
      render(false);
      showToast(input.checked ? '已自动隐藏旧版重复本地规范' : '已恢复显示本地规范目录中的所有规范');
    }
    return;
  }
  if (input && input.id === 'ds-chk-auto-update') {
    const res = await app.callServerTool({
      name: 'app_set_auto_update',
      arguments: { surfaceMode: 'global', enabled: input.checked },
    });
    if (res.structuredContent) {
      snapshot = res.structuredContent as unknown as CanvasSnapshot;
      render(false);
      showToast(input.checked ? '已开启默认静默自动更新' : '已切换为手动更新（发现新版时仅提示）');
    }
  }
});

// Studio Preview events
backBtnEl.addEventListener('click', async () => {
  closeHeaderPopovers();
  specOpenedFromLibrary = false;
  if (isStandaloneMode) {
    surfaceMode = 'global';
    globalView = 'home';
    await refreshSnapshotAndFrame();
    return;
  }
  globalView = 'home';
  render(false);
});

vpSegEl.addEventListener('click', async (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-vp]');
  if (!btn) return;
  const vpId = btn.dataset.vp!;
  const res = await app.callServerTool({
    name: 'app_set_viewport',
    arguments: {
      ...scopeParams(),
      viewport: vpId,
      ...(snapshot?.previewKind === 'page' && snapshot.activePagePath ? { pagePath: snapshot.activePagePath } : {}),
    },
  });
  if (res.structuredContent) {
    snapshot = res.structuredContent as unknown as CanvasSnapshot;
    render(false);
  }
});

async function manageTabs(
  action: 'hide_one' | 'hide_others' | 'restore_one' | 'restore_all',
  pagePath?: string,
) {
  if (!snapshot) return;
  const prevActive = snapshot.activePagePath;
  const targetTitle = [...(snapshot.pages || []), ...(snapshot.hiddenPages || [])]
    .find((p) => p.path === pagePath)?.title || '';
  const prevVisibleCount = (snapshot.pages || []).length;

  closeCommentPopover();
  closeHeaderPopovers();
  const res = await app.callServerTool({
    name: 'app_manage_tabs',
    arguments: {
      ...scopeParams(),
      action,
      ...(pagePath ? { pagePath } : {}),
    },
  });
  if (res.structuredContent) {
    snapshot = res.structuredContent as unknown as CanvasSnapshot;
    const activeChanged = snapshot.activePagePath !== prevActive;
    render(activeChanged);
    if (surfaceMode === 'conversation') {
      await syncOpenPinsToChat();
    }
    if (action === 'hide_one') {
      showToast(targetTitle ? `已收起「${targetTitle}」（原文件未删除，可在右侧「已收起」恢复）` : '已收起该标签（原文件未删除）');
    } else if (action === 'hide_others') {
      const closedCount = Math.max(0, prevVisibleCount - 1);
      showToast(closedCount > 0 ? `已收起其他 ${closedCount} 个标签，仅保留当前页` : '当前仅剩这一页');
    } else if (action === 'restore_one') {
      showToast(targetTitle ? `已恢复「${targetTitle}」` : '已恢复页面');
    } else if (action === 'restore_all') {
      showToast('已恢复全部收起的页面');
    }
  }
}

tabsEl.addEventListener('click', async (e) => {
  const target = e.target as HTMLElement;

  const hiddenToggle = target.closest<HTMLElement>('#ds-btn-hidden-tabs');
  if (hiddenToggle) {
    e.stopPropagation();
    hiddenTabsOpen = !hiddenTabsOpen;
    if (hiddenTabsOpen) closeHeaderPopovers('hiddenTabs');
    renderTabs();
    return;
  }

  const closeBtn = target.closest<HTMLElement>('[data-close-page]');
  if (closeBtn) {
    e.stopPropagation();
    await manageTabs('hide_one', closeBtn.dataset.closePage!);
    return;
  }

  const tabBtn = target.closest<HTMLElement>('[data-select-page]');
  if (!tabBtn) return;
  closeCommentPopover();
  closeHeaderPopovers();
  const pagePath = tabBtn.dataset.selectPage!;
  const res = await app.callServerTool({
    name: 'app_select_page',
    arguments: { ...scopeParams(), pagePath, specPreviewRelPath: null },
  });
  if (res.structuredContent) {
    snapshot = res.structuredContent as unknown as CanvasSnapshot;
    render(true);
  }
});

tabsEl.addEventListener('auxclick', async (e) => {
  if (e.button !== 1) return;
  const tabEl = (e.target as HTMLElement).closest<HTMLElement>('.ds-tab[data-page]');
  if (!tabEl) return;
  e.preventDefault();
  await manageTabs('hide_one', tabEl.dataset.page!);
});

tabsEl.addEventListener('contextmenu', (e) => {
  const tabEl = (e.target as HTMLElement).closest<HTMLElement>('.ds-tab[data-page]');
  if (!tabEl) return;
  e.preventDefault();
  e.stopPropagation();
  tabMenuPath = tabEl.dataset.page!;
  closeHeaderPopovers('tabMenu');
  renderTabMenu();
  const left = Math.min(window.innerWidth - 178, Math.max(8, e.clientX));
  const top = Math.min(window.innerHeight - 130, Math.max(44, e.clientY));
  tabMenuEl.style.left = `${Math.round(left)}px`;
  tabMenuEl.style.top = `${Math.round(top)}px`;
  renderTokenBadge();
  renderConvPopover();
  renderCalibratePopover();
  renderHiddenTabsPopover();
  moreMenuEl.classList.add('ds-hidden');
});

tabMenuCloseBtnEl.addEventListener('click', async () => {
  if (!tabMenuPath) return;
  await manageTabs('hide_one', tabMenuPath);
});

tabMenuCloseOthersBtnEl.addEventListener('click', async () => {
  if (!tabMenuPath) return;
  await manageTabs('hide_others', tabMenuPath);
});

tabMenuRevealBtnEl.addEventListener('click', async () => {
  if (!tabMenuPath) return;
  const p = tabMenuPath;
  closeHeaderPopovers();
  renderTabMenu();
  const res = await app.callServerTool({
    name: 'app_reveal_in_finder',
    arguments: { filePath: p },
  });
  showToast(res.isError ? ((res.content?.[0] as any)?.text || '定位失败') : '已在访达中定位文件');
});

document.getElementById('ds-hidden-tabs-close')!.addEventListener('click', () => {
  hiddenTabsOpen = false;
  renderTabs();
});

document.getElementById('ds-btn-restore-all')!.addEventListener('click', async () => {
  await manageTabs('restore_all');
});

hiddenTabsListEl.addEventListener('click', async (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-restore-page]');
  if (!btn) return;
  await manageTabs('restore_one', btn.dataset.restorePage!);
});

backProtoBtnEl.addEventListener('click', async () => {
  closeHeaderPopovers();
  const res = await app.callServerTool({
    name: 'app_select_page',
    arguments: { ...scopeParams(), specPreviewRelPath: null },
  });
  if (res.structuredContent) {
    snapshot = res.structuredContent as unknown as CanvasSnapshot;
    specOpenedFromLibrary = false;
    render(true);
  }
});

annotateBtnEl.addEventListener('click', () => {
  annotateMode = !annotateMode;
  if (!annotateMode) closeCommentPopover();
  render(false);
});

document.getElementById('ds-banner-exit')!.addEventListener('click', () => {
  annotateMode = false;
  closeCommentPopover();
  render(false);
});

revealBtnEl.addEventListener('click', async () => {
  if (!snapshot?.activePagePath) return;
  const res = await app.callServerTool({
    name: 'app_reveal_in_finder',
    arguments: { filePath: snapshot.activePagePath },
  });
  if (res.isError) {
    showToast((res.content?.[0] as any)?.text || '定位失败');
  } else {
    showToast('已在访达中定位文件');
  }
});

locateConvBtnEl.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!snapshot?.activeConversationMeta) return;
  convPopoverOpen = !convPopoverOpen;
  if (convPopoverOpen) closeHeaderPopovers('conv');
  renderStudio(false);
});

document.getElementById('ds-conv-pop-close')!.addEventListener('click', () => {
  convPopoverOpen = false;
  renderConvPopover();
});

convPopBodyEl.addEventListener('click', async (e) => {
  const target = e.target as HTMLElement;
  const meta = snapshot?.activeConversationMeta;
  if (!meta) return;

  if (target.closest('#ds-conv-copy-title')) {
    const ok = await copyText(meta.title);
    showToast(ok ? '已复制对话标题，在左侧搜索即可找到并继续聊' : '复制失败');
    return;
  }

  if (target.closest('#ds-conv-copy-prompt')) {
    const specName = snapshot?.activeSpec?.name || '当前设计规范';
    const prompt = [
      `请继续修改我们在「${meta.title}」中的 HTML 原型页面：`,
      snapshot?.activePagePath ? `- 页面文件：${snapshot.activePagePath}` : '',
      `- 参考规范：${specName}`,
      '',
      '我想调整的地方：',
    ].filter(Boolean).join('\n');
    const ok = await copyText(prompt);
    showToast(ok ? '已复制续聊指令，进入对话粘贴即可继续改稿' : '复制失败');
  }
});

moreBtnEl.addEventListener('click', (e) => {
  e.stopPropagation();
  moreMenuOpen = !moreMenuOpen;
  if (moreMenuOpen) closeHeaderPopovers('more');
  renderStudio(false);
});

moreCopyPathBtnEl.addEventListener('click', async () => {
  if (!snapshot?.activePagePath) return;
  const ok = await copyText(snapshot.activePagePath);
  moreMenuOpen = false;
  moreMenuEl.classList.add('ds-hidden');
  showToast(ok ? '已复制文件路径' : '复制失败');
});

moreOpenSpecBtnEl.addEventListener('click', async () => {
  if (!snapshot?.activeSpec?.indexHtml) return;
  closeHeaderPopovers();
  specOpenedFromLibrary = false;
  const res = await app.callServerTool({
    name: 'app_select_page',
    arguments: { ...scopeParams(), specPreviewRelPath: snapshot.activeSpec.indexHtml, specId: snapshot.activeSpec.id },
  });
  if (res.structuredContent) {
    snapshot = res.structuredContent as unknown as CanvasSnapshot;
    render(true);
  }
});

refreshBtnEl.addEventListener('click', () => {
  refreshSnapshotAndFrame();
  showToast('已刷新预览');
});

sourceBtnEl.addEventListener('click', async () => {
  if (!snapshot?.activePagePath) return;
  try {
    const result = await app.request(
      {
        method: 'com.google.antigravity/toggle-aux-pane',
        params: { tabType: 'fileView', uri: `file://${snapshot.activePagePath}` },
      },
      z.object({ isError: z.boolean().optional() }).passthrough(),
    );
    if (result?.isError) {
      showToast('当前视图不支持直接打开源码页签');
    }
  } catch {
    showToast('当前视图不支持直接打开源码页签');
  }
});

tokenBadgeEl.addEventListener('click', (e) => {
  e.stopPropagation();
  if (!snapshot || snapshot.previewKind !== 'page') {
    return;
  }
  tokenPanelOpen = !tokenPanelOpen;
  if (tokenPanelOpen) closeHeaderPopovers('token');
  renderStudio(false);
});

document.getElementById('ds-token-close')!.addEventListener('click', () => {
  tokenPanelOpen = false;
  renderTokenBadge();
});

tokenOpenSpecBtnEl.addEventListener('click', async () => {
  if (!snapshot?.activeSpec?.indexHtml) return;
  closeHeaderPopovers();
  specOpenedFromLibrary = false;
  const res = await app.callServerTool({
    name: 'app_select_page',
    arguments: { ...scopeParams(), specPreviewRelPath: snapshot.activeSpec.indexHtml, specId: snapshot.activeSpec.id },
  });
  if (res.structuredContent) {
    snapshot = res.structuredContent as unknown as CanvasSnapshot;
    render(true);
  }
});

document.addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  if (!tokenPanelOpen && !convPopoverOpen && !moreMenuOpen && !calibratePopoverOpen && !hiddenTabsOpen && !tabMenuPath) return;
  if (
    target.closest('#ds-token-panel')
    || target.closest('#ds-token-badge')
    || target.closest('#ds-conv-popover')
    || target.closest('#ds-btn-locate-conv')
    || target.closest('#ds-more-menu')
    || target.closest('#ds-btn-more')
    || target.closest('#ds-calibrate-popover')
    || target.closest('#ds-conv-lock')
    || target.closest('#ds-hidden-tabs-popover')
    || target.closest('#ds-btn-hidden-tabs')
    || target.closest('#ds-tab-menu')
  ) {
    return;
  }
  closeHeaderPopovers();
  renderTokenBadge();
  renderConvPopover();
  renderCalibratePopover();
  renderTabMenu();
  renderHiddenTabsPopover();
  moreMenuEl.classList.add('ds-hidden');
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && specChangelogData) {
    specChangelogData = null;
    renderSpecChangelogModal();
    return;
  }
  if (e.key === 'Escape' && (tabMenuPath || hiddenTabsOpen || moreMenuOpen || tokenPanelOpen || convPopoverOpen || calibratePopoverOpen)) {
    closeHeaderPopovers();
    renderTokenBadge();
    renderConvPopover();
    renderCalibratePopover();
    renderTabMenu();
    renderHiddenTabsPopover();
    moreMenuEl.classList.add('ds-hidden');
  }
});

window.addEventListener('blur', () => {
  if (tokenPanelOpen || convPopoverOpen || moreMenuOpen || calibratePopoverOpen || hiddenTabsOpen || tabMenuPath) {
    closeHeaderPopovers();
    renderTokenBadge();
    renderConvPopover();
    renderCalibratePopover();
    renderTabMenu();
    renderHiddenTabsPopover();
    moreMenuEl.classList.add('ds-hidden');
  }
});

convLockEl.addEventListener('click', (e) => {
  e.stopPropagation();
  if (surfaceMode !== 'conversation' || snapshot?.conversationSource === 'exact') return;
  calibratePopoverOpen = !calibratePopoverOpen;
  if (calibratePopoverOpen) closeHeaderPopovers('calibrate');
  renderStudio(false);
});

document.getElementById('ds-cal-close')!.addEventListener('click', () => {
  calibratePopoverOpen = false;
  renderCalibratePopover();
});

calListEl.addEventListener('click', async (e) => {
  const item = (e.target as HTMLElement).closest<HTMLElement>('[data-cal-conv]');
  if (!item) return;
  const pickedId = item.dataset.calConv!;
  const res = await app.callServerTool({
    name: 'app_get_state',
    arguments: { surfaceMode: 'conversation', conversationId: pickedId, calibration: true },
  });
  if (res.structuredContent) {
    pinnedConversationId = pickedId;
    pinnedSource = 'manual';
    calibratePopoverOpen = false;
    const next = res.structuredContent as unknown as CanvasSnapshot;
    applyConversationSnapshot(next, true);
    showToast(`已锁定为「${next.activeConversationTitle || '所选对话'}」`);
  }
});

tokenFixBtnEl.addEventListener('click', async () => {
  if (!snapshot?.activePagePath || !snapshot.tokenCheck.issues.length) return;
  const issuesText = snapshot.tokenCheck.issues
    .slice(0, 15)
    .map((i) => `- 第 ${i.line} 行：${i.message}`)
    .join('\n');
  const fixPrompt = `请修复 ${snapshot.activePagePath} 中违反「${snapshot.activeSpec?.name || ''}」规范的样式问题：\n${issuesText}\n改完后请重新体检并调用 open_design_canvas 刷新画布。`;
  if (isStandaloneMode) {
    const copied = await copyText(fixPrompt);
    tokenPanelOpen = false;
    renderTokenBadge();
    showToast(copied ? `已复制修复指令，切回 ${hostAppLabel} 按 ${pasteShortcutLabel} 回车即可修复` : '复制失败，请手动查看问题列表');
    return;
  }
  if (!app.getHostCapabilities()?.message) {
    showToast('请在对话侧边栏中点击此按钮发给 AI 修复');
    return;
  }
  await app.sendMessage({
    role: 'user',
    content: [{
      type: 'text',
      text: fixPrompt,
    }],
  });
  tokenPanelOpen = false;
  renderTokenBadge();
  showToast('已发给 AI 修复');
});

emptyEl.addEventListener('click', async (e) => {
  const target = e.target as HTMLElement;

  if (target.closest('#ds-empty-restore-all')) {
    await manageTabs('restore_all');
    return;
  }

  if (target.closest('#ds-empty-sync-remote')) {
    await syncRemoteSpec('__all__');
    return;
  }

  if (target.closest('#ds-empty-back-home')) {
    closeHeaderPopovers();
    specOpenedFromLibrary = false;
    globalView = 'home';
    render(false);
    return;
  }

  const viewSpecLink = target.closest<HTMLElement>('[data-empty-view-spec]');
  if (viewSpecLink) {
    e.stopPropagation();
    const specId = viewSpecLink.dataset.emptyViewSpec!;
    const relHtml = viewSpecLink.dataset.emptyViewHtml!;
    const res = await app.callServerTool({
      name: 'app_select_page',
      arguments: { ...scopeParams(), specPreviewRelPath: relHtml, specId },
    });
    if (res.structuredContent) {
      snapshot = res.structuredContent as unknown as CanvasSnapshot;
      render(true);
    }
    return;
  }

  const card = target.closest<HTMLElement>('[data-toggle-brief-spec]');
  if (card) {
    const specId = card.dataset.toggleBriefSpec!;
    if (selectedBriefSpecIds.has(specId)) {
      selectedBriefSpecIds.delete(specId);
    } else {
      selectedBriefSpecIds.add(specId);
    }
    renderEmptyState();
    await syncBriefSpecsToChat();
    return;
  }

  if (target.closest('#ds-brief-copy')) {
    const chosen = (snapshot?.specs || []).filter((s) => selectedBriefSpecIds.has(s.id));
    if (!chosen.length) return;
    const text = buildBriefInstructionText(chosen, true);
    const ok = await copyText(text);
    showToast(ok
      ? (isStandaloneMode ? `已复制规范指令，切回 ${hostAppLabel} 按 ${pasteShortcutLabel} 并接着写需求即可` : '已复制规范指令，粘贴到左侧输入框并接着写需求即可')
      : '复制失败');
    return;
  }

  if (target.closest('#ds-brief-clear')) {
    selectedBriefSpecIds.clear();
    renderEmptyState();
    await syncBriefSpecsToChat();
    return;
  }

  if (target.id === 'ds-empty-calibrate') {
    calibratePopoverOpen = true;
    closeHeaderPopovers('calibrate');
    renderStudio(false);
  }
});

emptyEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' || e.key === ' ') {
    const card = (e.target as HTMLElement).closest<HTMLElement>('[data-toggle-brief-spec]');
    if (card) {
      e.preventDefault();
      card.click();
    }
  }
});

document.getElementById('ds-popover-close')!.addEventListener('click', closeCommentPopover);
document.getElementById('ds-comment-cancel')!.addEventListener('click', closeCommentPopover);

commentDeleteBtnEl.addEventListener('click', async () => {
  if (!editingPinId || !editingPinPagePath) return;
  await updateConversationPins('delete_one', { pagePath: editingPinPagePath, pinId: editingPinId }, true);
  closeCommentPopover();
  showToast('已删除这条批注');
});

commentResolveBtnEl.addEventListener('click', async () => {
  if (!editingPinId || !editingPinPagePath) return;
  await updateConversationPins('delete_one', { pagePath: editingPinPagePath, pinId: editingPinId }, true);
  closeCommentPopover();
  showToast('已标记验收通过');
});

commentSaveBtnEl.addEventListener('click', async () => {
  const text = commentInputEl.value.trim();
  if (!text || !snapshot) return;

  if (editingPinId && editingPinPagePath) {
    if (editingPinPagePath === snapshot.activePagePath) {
      const updated = (snapshot.pins || []).map((p) => (
        p.id === editingPinId ? { ...p, text, status: 'open' as const } : p
      ));
      await savePins(updated, editingPinPagePath, true);
    } else {
      await updateConversationPins('reopen_one', { pagePath: editingPinPagePath, pinId: editingPinId, text }, true);
    }
    showToast(editingPinStatus === 'sent' ? '已重新加入待发修改' : '已更新批注');
  } else if (pendingPick) {
    const currentPins = [...(snapshot.pins || [])];
    currentPins.push({
      id: `pin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      number: currentPins.length + 1,
      status: 'open',
      text,
      selector: pendingPick.selector,
      tag: pendingPick.tag,
      targetLabel: pendingPick.targetLabel,
      elementText: pendingPick.elementText,
      outerHtmlSnippet: pendingPick.outerHtmlSnippet,
      relX: pendingPick.relX,
      relY: pendingPick.relY,
      elRatioX: pendingPick.elRatioX,
      elRatioY: pendingPick.elRatioY,
      createdAt: Date.now(),
    });
    await savePins(currentPins, snapshot.activePagePath || undefined, true);
    showToast(app.getHostCapabilities()?.updateModelContext ? '已保存并挂到左侧输入框' : '已保存钉子');
  }
  closeCommentPopover();
});

commentInputEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && !e.shiftKey) {
    e.preventDefault();
    commentSaveBtnEl.click();
  } else if (e.key === 'Escape') {
    closeCommentPopover();
  }
});

pinToggleListBtnEl.addEventListener('click', () => {
  pinDrawerOpen = !pinDrawerOpen;
  renderPinsBar();
});

pinClearBtnEl.addEventListener('click', async () => {
  await updateConversationPins('clear_open', {}, true);
  showToast('已清空待发批注');
});

pinResolveAllBtnEl.addEventListener('click', async () => {
  await updateConversationPins('resolve_sent', {}, true);
  showToast('全部批注已验收通过');
});

pinListEl.addEventListener('click', async (e) => {
  const target = e.target as HTMLElement;
  if (!snapshot) return;

  if (target.closest('[data-resolve-all-sent]')) {
    await updateConversationPins('resolve_sent', {}, true);
    showToast('全部待验收批注已清空');
    return;
  }

  const resolveBtn = target.closest<HTMLElement>('[data-resolve-pin]');
  if (resolveBtn) {
    await updateConversationPins('delete_one', {
      pagePath: resolveBtn.dataset.pinPage!,
      pinId: resolveBtn.dataset.resolvePin!,
    }, true);
    showToast('已验收通过');
    return;
  }

  const delBtn = target.closest<HTMLElement>('[data-del-pin]');
  if (delBtn) {
    await updateConversationPins('delete_one', {
      pagePath: delBtn.dataset.pinPage!,
      pinId: delBtn.dataset.delPin!,
    }, true);
    showToast('已删除批注');
    return;
  }

  const editBtn = target.closest<HTMLElement>('[data-edit-pin]');
  if (editBtn) {
    const pinId = editBtn.dataset.editPin!;
    const pinPage = editBtn.dataset.pinPage!;
    const found = getAllConversationPins().find((p) => p.id === pinId && p.pagePath === pinPage);
    if (found) {
      openCommentPopover(null, found);
    }
    return;
  }

  const focusBtn = target.closest<HTMLElement>('[data-focus-pin]');
  if (focusBtn) {
    const pinId = focusBtn.dataset.focusPin!;
    const pinPage = focusBtn.dataset.pinPage!;
    const found = getAllConversationPins().find((p) => p.id === pinId && p.pagePath === pinPage);
    if (!found) return;
    if (pinPage !== snapshot.activePagePath) {
      pendingFocusSelector = found.selector;
      const res = await app.callServerTool({
        name: 'app_select_page',
        arguments: { ...scopeParams(), pagePath: pinPage, specPreviewRelPath: null },
      });
      if (res.structuredContent) {
        snapshot = res.structuredContent as unknown as CanvasSnapshot;
        render(true);
      }
    } else {
      postToIframe({ type: 'design-studio:focus-pin', selector: found.selector, id: found.id });
    }
  }
});

pinSendBtnEl.addEventListener('click', submitPinsToAi);

document.getElementById('ds-open-close')!.addEventListener('click', closeFileModal);
openModalEl.addEventListener('click', (e) => {
  if (e.target === openModalEl) closeFileModal();
});
document.getElementById('ds-path-go')!.addEventListener('click', () => {
  const val = pathInputEl.value.trim();
  if (val) openLocalTarget(val);
});
pathInputEl.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    const val = pathInputEl.value.trim();
    if (val) openLocalTarget(val);
  } else if (e.key === 'Escape') {
    closeFileModal();
  }
});
mtabRecentEl.addEventListener('click', () => {
  if (modalKind === 'spec-root') {
    specModalTab = 'remote';
    browseError = '';
    browseNotice = '';
    renderOpenModal();
    return;
  }
  openModalTab = 'recent';
  browseError = '';
  renderOpenModal();
});
mtabBrowseEl.addEventListener('click', () => {
  if (modalKind === 'spec-root') {
    specModalTab = 'local';
    browseError = '';
    browseNotice = '';
    renderOpenModal();
    if (!browseData) {
      loadBrowseDir(undefined);
    }
    return;
  }
  openModalTab = 'browse';
  browseError = '';
  renderOpenModal();
  if (!browseData) {
    loadBrowseDir(snapshot?.workspaceDir || undefined);
  }
});
document.getElementById('ds-spec-cl-close')!.addEventListener('click', () => {
  specChangelogData = null;
  renderSpecChangelogModal();
});
specClModalEl.addEventListener('click', (e) => {
  if (e.target === specClModalEl) {
    specChangelogData = null;
    renderSpecChangelogModal();
  }
});
openBodyEl.addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  if (target.closest('#ds-btn-connect-remote')) {
    void submitRemoteSpecSource();
    return;
  }
  if (target.closest('#ds-btn-native-pick')) {
    triggerNativeSpecFolderPick();
    return;
  }
  if (target.closest('#ds-spec-paste-go')) {
    const inp = document.getElementById('ds-spec-paste-input') as HTMLInputElement | null;
    const val = inp?.value.trim();
    if (val) openLocalTarget(val);
    return;
  }
  const openBtn = target.closest<HTMLElement>('[data-open-path]');
  if (openBtn) {
    openLocalTarget(openBtn.dataset.openPath!);
    return;
  }
  const dirBtn = target.closest<HTMLElement>('[data-browse-dir]');
  if (dirBtn) {
    browseQuery = '';
    browseNotice = '';
    loadBrowseDir(dirBtn.dataset.browseDir!);
  }
});
openBodyEl.addEventListener('keydown', (e) => {
  const input = e.target as HTMLInputElement;
  if (input && input.id === 'ds-remote-url') {
    if (e.key === 'Enter') {
      e.preventDefault();
      void submitRemoteSpecSource();
    } else if (e.key === 'Escape') {
      closeFileModal();
    }
    return;
  }
  if (input && input.id === 'ds-spec-paste-input') {
    if (e.key === 'Enter') {
      const val = input.value.trim();
      if (val) openLocalTarget(val);
    } else if (e.key === 'Escape') {
      closeFileModal();
    }
  }
});
openBodyEl.addEventListener('input', (e) => {
  const input = e.target as HTMLInputElement;
  if (!input) return;
  if (input.id === 'ds-browse-search') {
    browseQuery = input.value;
    loadBrowseDir(browseData?.currentDir);
  } else if (input.id === 'ds-remote-url') {
    remoteFormUrl = input.value;
  } else if (input.id === 'ds-remote-subpath') {
    remoteFormSubpath = input.value;
  } else if (input.id === 'ds-remote-branch') {
    remoteFormBranch = input.value;
  } else if (input.id === 'ds-remote-token') {
    remoteFormToken = input.value;
  }
});

iframeEl.addEventListener('load', () => {
  syncIframeState();
  if (pendingFocusSelector) {
    const sel = pendingFocusSelector;
    pendingFocusSelector = null;
    window.setTimeout(() => {
      postToIframe({ type: 'design-studio:focus-pin', selector: sel });
    }, 120);
  }
});

window.addEventListener('resize', () => {
  updateFrameScaling();
});

window.addEventListener('message', async (e) => {
  if (!snapshot?.previewOrigin || e.origin !== snapshot.previewOrigin) return;
  const data = e.data;
  if (!data || typeof data !== 'object') return;

  if (data.type === 'design-studio:element-picked' && data.payload) {
    openCommentPopover(data.payload as PickedElement, null);
  } else if (data.type === 'design-studio:pin-clicked' && data.id) {
    const existing = snapshot.pins.find((p) => p.id === data.id);
    if (existing) openCommentPopover(null, existing);
  } else if (data.type === 'design-studio:page-loaded' && data.pathname) {
    const matched = snapshot.pages.find((p) => {
      try {
        return new URL(p.url).pathname === data.pathname;
      } catch {
        return false;
      }
    });
    if (matched && matched.path !== snapshot.activePagePath) {
      const res = await app.callServerTool({
        name: 'app_select_page',
        arguments: { ...scopeParams(), pagePath: matched.path, specPreviewRelPath: null },
      });
      if (res.structuredContent) {
        snapshot = res.structuredContent as unknown as CanvasSnapshot;
        if (snapshot.previewUrl) iframeEl.dataset.baseUrl = snapshot.previewUrl;
        render(false);
      }
    }
  }
});

function extractHostConversationId(ctx: any): string | null {
  if (!ctx || typeof ctx !== 'object') return null;
  const candidates = [
    ctx.conversationId,
    ctx.rootConversationId,
    ctx['antigravity.google/root_conversation_id'],
    ctx['antigravity.google/conversation_id'],
    ctx['com.google.antigravity/conversationId'],
    ctx['com.google.antigravity/rootConversationId'],
  ];
  for (const val of candidates) {
    if (typeof val === 'string' && val.trim()) return val.trim();
  }
  return null;
}

function resolveSurfaceFromHost() {
  if (isStandaloneMode) {
    isDraftConversation = false;
    return;
  }
  const caps = app.getHostCapabilities();
  if (declaredSurface === 'global' || declaredSurface === 'conversation') {
    surfaceMode = declaredSurface;
  } else if (caps) {
    surfaceMode = caps.message ? 'conversation' : 'global';
  }
  isDraftConversation = surfaceMode === 'conversation' && Boolean(caps) && !caps?.message;
}

// Register MCP App lifecycle handlers BEFORE connect()
app.ontoolinput = () => {};

app.ontoolresult = (result) => {
  resolveSurfaceFromHost();
  if (result?.structuredContent) {
    const next = result.structuredContent as unknown as CanvasSnapshot;
    if (surfaceMode === 'global' && next.surfaceMode !== 'global') {
      void refreshSnapshotAndFrame();
      return;
    }
    if (isDraftConversation) {
      if (next.conversationSource === 'exact' && next.activeConversationId) {
        // Real conversation now exists (e.g. AI called open_design_canvas after first message)
        isDraftConversation = false;
      } else {
        // Ignore heuristic old-conversation snapshot on brand-new unsent chat; fetch clean draft state
        void refreshSnapshotAndFrame();
        return;
      }
    }
    applyConversationSnapshot(next, true);
  }
};

app.onhostcontextchanged = (ctx) => {
  applyHostTheme(ctx);
  resolveSurfaceFromHost();
  const hostConvId = extractHostConversationId(ctx);
  if (surfaceMode === 'conversation' && hostConvId && hostConvId !== pinnedConversationId) {
    isDraftConversation = false;
    pinnedConversationId = hostConvId;
    pinnedSource = 'exact';
    void refreshSnapshotAndFrame();
  }
};

async function init() {
  await app.connect();
  resolveSurfaceFromHost();
  const ctx = app.getHostContext();
  applyHostTheme(ctx);

  if (isStandaloneMode) {
    surfaceMode = 'conversation';
    globalView = 'preview';
    await refreshSnapshotAndFrame();
    if (!snapshot || snapshot.previewKind === 'empty') {
      const snap = snapshot as CanvasSnapshot | null;
      if (snap && snap.specs.length === 0) {
        surfaceMode = 'global';
        globalView = 'home';
        homeTab = 'specs';
        await refreshSnapshotAndFrame();
      }
    }
    maybeAutoCheckRemoteSpecs();
    maybeAutoCheckPluginUpdate();
    return;
  }

  const hostConvId = extractHostConversationId(ctx);
  if (surfaceMode === 'conversation' && hostConvId) {
    isDraftConversation = false;
    pinnedConversationId = hostConvId;
    pinnedSource = 'exact';
  }

  if (surfaceMode === 'global' || isDraftConversation) {
    if (!snapshot || snapshot.surfaceMode !== surfaceMode || (isDraftConversation && snapshot.previewKind === 'page')) {
      await refreshSnapshotAndFrame();
    }
    maybeAutoCheckRemoteSpecs();
    maybeAutoCheckPluginUpdate();
    return;
  }

  // Wait briefly for host ontoolresult before falling back to app_get_state
  await new Promise((resolve) => window.setTimeout(resolve, 80));
  if (!snapshot || snapshot.surfaceMode !== 'conversation' || (hostConvId && snapshot.activeConversationId !== hostConvId)) {
    await refreshSnapshotAndFrame();
  }
  maybeAutoCheckRemoteSpecs();
  maybeAutoCheckPluginUpdate();
}

init().catch((err) => {
  console.error('[design-studio] failed to connect MCP App:', err);
});
