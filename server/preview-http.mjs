import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

const BRIDGE_JS = `(() => {
  if (window.__dsBridgeLoaded) return;
  window.__dsBridgeLoaded = true;

  let mode = 'browse';
  let pins = [];
  let hoverBox = null;
  let hoverLabel = null;
  let pinLayer = null;
  let pinTip = null;
  let focusBox = null;
  let focusTimer = null;

  function ensureOverlay() {
    if (!document.body) return false;
    if (!hoverBox) {
      hoverBox = document.createElement('div');
      hoverBox.setAttribute('data-ds-ui', '1');
      hoverBox.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483645;border:2px solid #00BE64;background:rgba(0,226,113,0.12);border-radius:6px;display:none;transition:all 60ms ease;';
      document.documentElement.appendChild(hoverBox);

      hoverLabel = document.createElement('div');
      hoverLabel.setAttribute('data-ds-ui', '1');
      hoverLabel.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483646;background:#0F172A;color:#fff;font:600 11px/1.3 system-ui,sans-serif;padding:3px 8px;border-radius:6px;white-space:nowrap;max-width:220px;overflow:hidden;text-overflow:ellipsis;display:none;box-shadow:0 2px 8px rgba(0,0,0,0.25);';
      document.documentElement.appendChild(hoverLabel);
    }
    if (!pinLayer) {
      pinLayer = document.createElement('div');
      pinLayer.setAttribute('data-ds-ui', '1');
      pinLayer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
      document.documentElement.appendChild(pinLayer);
    }
    if (!pinTip) {
      pinTip = document.createElement('div');
      pinTip.setAttribute('data-ds-ui', '1');
      pinTip.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;max-width:260px;background:#0F172A;color:#F8FAFC;font:500 12px/1.45 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;padding:8px 10px;border-radius:10px;box-shadow:0 10px 28px rgba(15,23,42,0.34);display:none;word-break:break-word;';
      document.documentElement.appendChild(pinTip);
    }
    if (!focusBox) {
      focusBox = document.createElement('div');
      focusBox.setAttribute('data-ds-ui', '1');
      focusBox.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483646;border:2.5px solid #00BE64;background:rgba(0,190,100,0.14);border-radius:8px;box-shadow:0 0 0 4px rgba(0,190,100,0.2);display:none;transition:opacity 240ms ease;';
      document.documentElement.appendChild(focusBox);
    }
    return true;
  }

  function resolveSemanticTarget(el) {
    if (!el || el.nodeType !== 1 || isOwnUi(el)) return null;
    const inlineTags = new Set(['span', 'svg', 'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'use', 'b', 'i', 'em', 'strong', 'small']);
    const tag = el.tagName.toLowerCase();
    if (inlineTags.has(tag) && el.closest) {
      const semantic = el.closest('button, a, label, th, td, li, [role="button"], [role="tab"]');
      if (semantic && !isOwnUi(semantic)) return semantic;
    }
    return el;
  }

  function friendlyTargetLabel(el) {
    if (!el || el.nodeType !== 1) return '页面元素';
    const tag = el.tagName.toLowerCase();
    const role = (el.getAttribute && el.getAttribute('role')) || '';
    const map = {
      button: '按钮',
      a: '链接',
      input: '输入框',
      select: '下拉框',
      textarea: '文本框',
      img: '图片',
      th: '表头',
      td: '表格单元格',
      h1: '标题',
      h2: '标题',
      h3: '小标题',
      h4: '小标题',
      nav: '导航区',
      header: '顶栏区',
      footer: '底栏区',
      table: '表格',
      form: '表单',
      label: '字段标签',
      li: '列表项',
    };
    const kind = role === 'button' ? '按钮' : role === 'tab' ? '页签' : (map[tag] || '区块');
    const rawText = (el.innerText || (el.getAttribute && (el.getAttribute('aria-label') || el.getAttribute('placeholder'))) || '').replace(/\\s+/g, ' ').trim();
    const shortText = rawText.length > 26 ? rawText.slice(0, 26) + '…' : rawText;
    return shortText ? kind + '「' + shortText + '」' : kind;
  }

  function showPinTip(pin, anchorBtn) {
    if (!ensureOverlay() || !pinTip) return;
    const isSent = pin.status === 'sent';
    const r = anchorBtn.getBoundingClientRect();
    pinTip.innerHTML = '';
    const head = document.createElement('div');
    head.style.cssText = 'display:flex;align-items:center;gap:6px;margin-bottom:4px;font-size:11px;color:#94A3B8;';
    const badge = document.createElement('span');
    badge.textContent = isSent ? ('#' + pin.number + ' · 待验收') : ('#' + pin.number + ' · 待修改');
    badge.style.cssText = 'font-weight:700;color:' + (isSent ? '#CBD5E1' : '#34D399') + ';';
    const hint = document.createElement('span');
    hint.textContent = '点击编辑';
    hint.style.cssText = 'margin-left:auto;font-size:10px;opacity:0.8;';
    head.appendChild(badge);
    head.appendChild(hint);
    const body = document.createElement('div');
    body.textContent = pin.text || '';
    pinTip.appendChild(head);
    pinTip.appendChild(body);
    pinTip.style.display = 'block';
    const tipRect = pinTip.getBoundingClientRect();
    const left = Math.max(8, Math.min(window.innerWidth - tipRect.width - 8, r.left + r.width / 2 - tipRect.width / 2));
    const top = r.top > tipRect.height + 12 ? (r.top - tipRect.height - 8) : (r.bottom + 8);
    pinTip.style.left = Math.round(left) + 'px';
    pinTip.style.top = Math.round(top) + 'px';
  }

  function hidePinTip() {
    if (pinTip) pinTip.style.display = 'none';
  }

  function focusElementBySelector(selector) {
    if (!ensureOverlay() || !selector) return;
    let target = null;
    try { target = document.querySelector(selector); } catch {}
    if (!target) return;
    try { target.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' }); } catch {}
    const drawHighlight = () => {
      const r = target.getBoundingClientRect();
      if (r.width <= 0 && r.height <= 0) return;
      focusBox.style.left = Math.max(0, r.left - 3) + 'px';
      focusBox.style.top = Math.max(0, r.top - 3) + 'px';
      focusBox.style.width = (r.width + 6) + 'px';
      focusBox.style.height = (r.height + 6) + 'px';
      focusBox.style.opacity = '1';
      focusBox.style.display = 'block';
    };
    window.setTimeout(drawHighlight, 180);
    window.clearTimeout(focusTimer);
    focusTimer = window.setTimeout(() => {
      if (focusBox) {
        focusBox.style.opacity = '0';
        window.setTimeout(() => { if (focusBox) focusBox.style.display = 'none'; }, 240);
      }
    }, 1500);
  }

  function isOwnUi(el) {
    return !!(el && el.closest && el.closest('[data-ds-ui="1"]'));
  }

  function cssEscape(str) {
    if (window.CSS && CSS.escape) return CSS.escape(str);
    return String(str).replace(/[^a-zA-Z0-9_-]/g, '\\\\$&');
  }

  function buildSelector(el) {
    if (!el || el.nodeType !== 1) return 'body';
    if (el.id) return '#' + cssEscape(el.id);

    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && cur !== document.documentElement) {
      let part = cur.tagName.toLowerCase();
      if (cur.id) {
        parts.unshift('#' + cssEscape(cur.id));
        break;
      }
      const dataAct = cur.getAttribute('data-act');
      const dataV = cur.getAttribute('data-v');
      if (dataAct) {
        part += '[data-act="' + dataAct.replace(/"/g, '\\\\"') + '"]';
        if (dataV) part += '[data-v="' + dataV.replace(/"/g, '\\\\"') + '"]';
      } else if (cur.parentElement) {
        const siblings = Array.from(cur.parentElement.children).filter((c) => c.tagName === cur.tagName);
        if (siblings.length > 1) {
          part += ':nth-of-type(' + (siblings.indexOf(cur) + 1) + ')';
        }
      }
      parts.unshift(part);
      const candidate = parts.join(' > ');
      try {
        if (document.querySelectorAll(candidate).length === 1) return candidate;
      } catch {}
      cur = cur.parentElement;
    }
    return parts.join(' > ') || 'body';
  }

  function snippetOf(el) {
    try {
      const clone = el.cloneNode(true);
      if (clone.querySelectorAll) {
        clone.querySelectorAll('[data-ds-ui="1"]').forEach((n) => n.remove());
      }
      return (clone.outerHTML || '').replace(/\\s+/g, ' ').trim().slice(0, 350);
    } catch {
      return '';
    }
  }

  function renderPins() {
    if (!ensureOverlay() || !pinLayer) return;
    pinLayer.innerHTML = '';
    const docW = Math.max(document.documentElement.scrollWidth, window.innerWidth, 1);
    const docH = Math.max(document.documentElement.scrollHeight, window.innerHeight, 1);

    for (const pin of pins) {
      let x = (pin.relX || 0.5) * docW - window.scrollX;
      let y = (pin.relY || 0.2) * docH - window.scrollY;
      if (pin.selector) {
        try {
          const target = document.querySelector(pin.selector);
          if (target) {
            const rect = target.getBoundingClientRect();
            if (rect.width > 0 || rect.height > 0) {
              x = rect.left + Math.min(rect.width - 10, Math.max(10, rect.width * (pin.elRatioX ?? 0.5)));
              y = rect.top + Math.min(rect.height - 10, Math.max(10, rect.height * (pin.elRatioY ?? 0.2)));
            }
          }
        } catch {}
      }

      const isSent = pin.status === 'sent';
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('data-ds-ui', '1');
      btn.textContent = String(pin.number);
      btn.style.cssText = [
        'position:fixed',
        'pointer-events:auto',
        'left:' + Math.round(x - 13) + 'px',
        'top:' + Math.round(y - 13) + 'px',
        'width:26px',
        'height:26px',
        'border-radius:999px',
        'border:2px solid #fff',
        'background:' + (pin.active ? '#0F172A' : (isSent ? 'rgba(71,85,105,0.78)' : '#00BE64')),
        'color:#fff',
        'font:700 12px/1 system-ui,sans-serif',
        'display:flex',
        'align-items:center',
        'justify-content:center',
        'cursor:pointer',
        'box-shadow:' + (isSent ? '0 2px 6px rgba(15,23,42,0.2)' : '0 3px 10px rgba(15,23,42,0.32)'),
        'opacity:' + (isSent && !pin.active ? '0.82' : '1'),
        'padding:0',
        'transition:transform 120ms ease',
      ].join(';');
      btn.addEventListener('mouseenter', () => {
        btn.style.transform = 'scale(1.12)';
        showPinTip(pin, btn);
      });
      btn.addEventListener('mouseleave', () => {
        btn.style.transform = '';
        hidePinTip();
      });
      btn.addEventListener('click', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        hidePinTip();
        window.parent.postMessage({ type: 'design-studio:pin-clicked', id: pin.id }, '*');
      });
      pinLayer.appendChild(btn);
    }
  }

  function updateHover(rawEl) {
    if (!ensureOverlay()) return;
    const el = resolveSemanticTarget(rawEl);
    if (mode !== 'annotate' || !el || isOwnUi(el) || el === document.documentElement) {
      hoverBox.style.display = 'none';
      hoverLabel.style.display = 'none';
      return;
    }
    const r = el.getBoundingClientRect();
    hoverBox.style.display = 'block';
    hoverBox.style.left = r.left + 'px';
    hoverBox.style.top = r.top + 'px';
    hoverBox.style.width = r.width + 'px';
    hoverBox.style.height = r.height + 'px';

    hoverLabel.textContent = friendlyTargetLabel(el);
    hoverLabel.style.display = 'block';
    hoverLabel.style.left = Math.max(4, Math.min(window.innerWidth - 220, r.left)) + 'px';
    hoverLabel.style.top = (r.top > 28 ? r.top - 26 : r.bottom + 4) + 'px';
  }

  document.addEventListener('mousemove', (e) => {
    if (mode !== 'annotate') return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    updateHover(el);
  }, true);

  document.addEventListener('mouseleave', () => {
    if (hoverBox) hoverBox.style.display = 'none';
    if (hoverLabel) hoverLabel.style.display = 'none';
  }, true);

  function blockIfAnnotating(e) {
    if (mode !== 'annotate') return;
    if (isOwnUi(e.target)) return;
    e.preventDefault();
    e.stopPropagation();
  }

  document.addEventListener('pointerdown', blockIfAnnotating, true);
  document.addEventListener('mousedown', blockIfAnnotating, true);
  document.addEventListener('click', (e) => {
    if (mode !== 'annotate') return;
    if (isOwnUi(e.target)) return;
    e.preventDefault();
    e.stopPropagation();

    const rawEl = document.elementFromPoint(e.clientX, e.clientY) || e.target;
    const el = resolveSemanticTarget(rawEl);
    if (!el || isOwnUi(el)) return;
    const rect = el.getBoundingClientRect();
    const docW = Math.max(document.documentElement.scrollWidth, window.innerWidth, 1);
    const docH = Math.max(document.documentElement.scrollHeight, window.innerHeight, 1);
    const relX = (e.clientX + window.scrollX) / docW;
    const relY = (e.clientY + window.scrollY) / docH;
    const elRatioX = rect.width > 0 ? Math.max(0.05, Math.min(0.95, (e.clientX - rect.left) / rect.width)) : 0.5;
    const elRatioY = rect.height > 0 ? Math.max(0.05, Math.min(0.95, (e.clientY - rect.top) / rect.height)) : 0.5;

    const text = (el.innerText || el.getAttribute('aria-label') || el.getAttribute('placeholder') || '').replace(/\\s+/g, ' ').trim().slice(0, 120);
    window.parent.postMessage({
      type: 'design-studio:element-picked',
      payload: {
        selector: buildSelector(el),
        tag: el.tagName.toLowerCase(),
        targetLabel: friendlyTargetLabel(el),
        elementText: text,
        outerHtmlSnippet: snippetOf(el),
        relX,
        relY,
        elRatioX,
        elRatioY,
        clientX: e.clientX,
        clientY: e.clientY,
      },
    }, '*');
  }, true);

  window.addEventListener('message', (e) => {
    const data = e.data;
    if (!data || typeof data !== 'object') return;
    if (data.type === 'design-studio:set-mode') {
      mode = data.mode === 'annotate' ? 'annotate' : 'browse';
      document.documentElement.style.cursor = mode === 'annotate' ? 'crosshair' : '';
      if (mode !== 'annotate') {
        if (hoverBox) hoverBox.style.display = 'none';
        if (hoverLabel) hoverLabel.style.display = 'none';
      }
    } else if (data.type === 'design-studio:render-pins') {
      pins = Array.isArray(data.pins) ? data.pins : [];
      hidePinTip();
      renderPins();
    } else if (data.type === 'design-studio:focus-pin' && data.selector) {
      focusElementBySelector(data.selector);
    }
  });

  window.addEventListener('scroll', () => { hidePinTip(); renderPins(); }, true);
  window.addEventListener('resize', () => renderPins());

  function notifyLoaded() {
    ensureOverlay();
    renderPins();
    window.parent.postMessage({
      type: 'design-studio:page-loaded',
      pathname: location.pathname,
      title: document.title || '',
    }, '*');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', notifyLoaded);
  } else {
    notifyLoaded();
  }
})();`;

function isInsideRoot(target, root) {
  const resolvedTarget = path.resolve(target);
  const resolvedRoot = path.resolve(root);
  return resolvedTarget === resolvedRoot || resolvedTarget.startsWith(resolvedRoot + path.sep);
}

function injectBridge(html) {
  const scriptTag = '<script src="/__ds__/bridge.js" data-ds-bridge="1"></script>';
  if (/<\/body>/i.test(html)) {
    return html.replace(/<\/body>/i, `${scriptTag}</body>`);
  }
  return `${html}\n${scriptTag}`;
}

function isLocalOrigin(rawUrl, port) {
  if (!rawUrl) return true;
  try {
    const u = new URL(rawUrl);
    return (u.hostname === '127.0.0.1' || u.hostname === 'localhost') && String(u.port) === String(port);
  } catch {
    return false;
  }
}

function readJsonBody(req, maxBytes = 4 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function launchUrlInBrowser(url) {
  try {
    if (process.platform === 'darwin') {
      const child = spawn('open', [url], { stdio: 'ignore', detached: true });
      child.unref();
      return true;
    }
    if (process.platform === 'win32') {
      const child = spawn('cmd', ['/c', 'start', '', url], { stdio: 'ignore', detached: true, windowsHide: true });
      child.unref();
      return true;
    }
    const child = spawn('xdg-open', [url], { stdio: 'ignore', detached: true });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

/**
 * Start a localhost-only preview HTTP server for prototypes, spec packages,
 * and optional standalone browser UI (used by Codex and other MCP hosts).
 */
export async function startPreviewServer({
  getContext,
  getAppHtml,
  onToolCall,
  hostMode = 'antigravity',
}) {
  const mounts = new Map(); // mountId -> dirPath
  const dirToMount = new Map();
  const sseClients = new Set();
  const standaloneSseClients = new Set();
  const watchers = new Map(); // dirPath -> FSWatcher
  const sessionToken = crypto.randomBytes(16).toString('hex');
  let debounceTimer = null;
  let lastBrowserOpenAt = 0;
  let boundPort = 0;

  function registerDirMount(dirPath) {
    const resolved = path.resolve(dirPath);
    if (dirToMount.has(resolved)) return dirToMount.get(resolved);
    const mountId = crypto.createHash('sha1').update(resolved).digest('hex').slice(0, 10);
    mounts.set(mountId, resolved);
    dirToMount.set(resolved, mountId);
    watchDirectory(resolved);
    return mountId;
  }

  function emitReload(reason = 'change') {
    const payload = `event: reload\ndata: ${JSON.stringify({ reason, ts: Date.now() })}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(payload);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  function watchDirectory(dirPath) {
    if (watchers.has(dirPath) || !fs.existsSync(dirPath)) return;
    try {
      const watcher = fs.watch(dirPath, (_eventType, filename) => {
        if (filename && !/\.(html?|css|js)$/i.test(String(filename))) return;
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => emitReload('file-change'), 150);
      });
      watcher.on('error', () => {});
      watchers.set(dirPath, watcher);
    } catch {
      // Ignore watch failures on non-watchable paths
    }
  }

  function sendFile(res, filePath) {
    const ext = path.extname(filePath).toLowerCase();
    const mime = MIME_TYPES[ext] || 'application/octet-stream';
    if (ext === '.html' || ext === '.htm') {
      const raw = fs.readFileSync(filePath, 'utf8');
      const injected = injectBridge(raw);
      res.writeHead(200, {
        'Content-Type': mime,
        'Cache-Control': 'no-store',
      });
      res.end(injected);
      return;
    }
    res.writeHead(200, {
      'Content-Type': mime,
      'Cache-Control': 'no-store',
    });
    fs.createReadStream(filePath).pipe(res);
  }

  function resolveFromSpec(specDir, relPath) {
    if (!specDir || !fs.existsSync(specDir)) return null;
    const cleanRel = relPath.replace(/^\/+/, '');
    const direct = path.resolve(specDir, cleanRel);
    if (isInsideRoot(direct, specDir) && fs.existsSync(direct) && fs.statSync(direct).isFile()) {
      return direct;
    }
    // Support paths like sub/kit/admin.css or kit/admin.css
    const kitIdx = cleanRel.indexOf('kit/');
    if (kitIdx >= 0) {
      const kitCandidate = path.resolve(specDir, cleanRel.slice(kitIdx));
      if (isInsideRoot(kitCandidate, specDir) && fs.existsSync(kitCandidate) && fs.statSync(kitCandidate).isFile()) {
        return kitCandidate;
      }
    }
    for (const prefix of ['assets/', 'tokens.css', 'pos-tokens.css']) {
      const idx = cleanRel.indexOf(prefix);
      if (idx >= 0) {
        const cand = path.resolve(specDir, cleanRel.slice(idx));
        if (isInsideRoot(cand, specDir) && fs.existsSync(cand) && fs.statSync(cand).isFile()) {
          return cand;
        }
      }
    }
    return null;
  }

  const server = http.createServer(async (req, res) => {
    try {
      const parsedUrl = new URL(req.url || '/', 'http://127.0.0.1');
      const pathname = decodeURIComponent(parsedUrl.pathname);

      if (pathname === '/__ds__/health') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, hostMode, standaloneClients: standaloneSseClients.size }));
        return;
      }

      if ((pathname === '/' || pathname === '/__ds__/app') && typeof getAppHtml === 'function') {
        const html = getAppHtml({
          hostMode,
          token: sessionToken,
          origin: `http://127.0.0.1:${boundPort}`,
        });
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end(html);
        return;
      }

      if (pathname === '/__ds__/tool') {
        if (req.method !== 'POST') {
          res.writeHead(405, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ isError: true, content: [{ type: 'text', text: 'Method Not Allowed' }] }));
          return;
        }
        const reqToken = String(req.headers['x-ds-token'] || '');
        const reqOrigin = req.headers.origin ? String(req.headers.origin) : '';
        if (reqToken !== sessionToken || !isLocalOrigin(reqOrigin, boundPort) || typeof onToolCall !== 'function') {
          res.writeHead(403, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ isError: true, content: [{ type: 'text', text: 'Forbidden' }] }));
          return;
        }
        let payload;
        try {
          payload = await readJsonBody(req);
        } catch (parseErr) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ isError: true, content: [{ type: 'text', text: parseErr.message || 'Invalid JSON' }] }));
          return;
        }
        const toolName = typeof payload?.name === 'string' ? payload.name.trim() : '';
        const toolArgs = payload?.arguments && typeof payload.arguments === 'object' ? payload.arguments : {};
        try {
          const result = await onToolCall(toolName, toolArgs);
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
          });
          res.end(JSON.stringify(result || { content: [{ type: 'text', text: 'ok' }] }));
        } catch (toolErr) {
          res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({
            isError: true,
            content: [{ type: 'text', text: toolErr?.message || '工具执行失败' }],
          }));
        }
        return;
      }

      if (pathname === '/__ds__/events') {
        const isStandaloneClient = parsedUrl.searchParams.get('client') === 'standalone';
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
          'Access-Control-Allow-Origin': '*',
        });
        res.write(`event: connected\ndata: ${JSON.stringify({ ts: Date.now(), hostMode })}\n\n`);
        sseClients.add(res);
        if (isStandaloneClient) standaloneSseClients.add(res);
        req.on('close', () => {
          sseClients.delete(res);
          standaloneSseClients.delete(res);
        });
        return;
      }

      if (pathname === '/__ds__/bridge.js') {
        res.writeHead(200, {
          'Content-Type': 'application/javascript; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(BRIDGE_JS);
        return;
      }

      const ctx = getContext();

      // Serve spec package assets: /spec/<specIndex>/<relpath>
      const specMatch = pathname.match(/^\/spec\/(\d+)\/(.*)$/);
      if (specMatch) {
        const specIndex = Number(specMatch[1]);
        const relPath = specMatch[2] || 'index.html';
        const spec = (ctx.specs || [])[specIndex];
        if (!spec || !spec.dir) {
          res.writeHead(404).end('Spec not found');
          return;
        }
        const resolved = path.resolve(spec.dir, relPath);
        if (!isInsideRoot(resolved, spec.dir)) {
          res.writeHead(403).end('Forbidden');
          return;
        }
        if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
          res.writeHead(404).end('Not found');
          return;
        }
        sendFile(res, resolved);
        return;
      }

      // Serve mounted page directory: /page/<mountId>/sub/<filename> or /page/<mountId>/<relpath>
      const pageMatch = pathname.match(/^\/page\/([a-f0-9]+)\/(.*)$/);
      if (pageMatch) {
        const mountId = pageMatch[1];
        let relPath = pageMatch[2] || '';
        const mountDir = mounts.get(mountId);
        if (!mountDir) {
          res.writeHead(404).end('Mount not found');
          return;
        }

        // Virtual `sub/` segment lets `../kit/...` resolve to `/page/<mountId>/kit/...` cleanly.
        const strippedRel = relPath.startsWith('sub/') ? relPath.slice(4) : relPath;
        const localCandidate = path.resolve(mountDir, strippedRel);
        if (!isInsideRoot(localCandidate, mountDir)) {
          res.writeHead(403).end('Forbidden');
          return;
        }
        if (fs.existsSync(localCandidate) && fs.statSync(localCandidate).isFile()) {
          sendFile(res, localCandidate);
          return;
        }

        // Check parent dir inside workspace (e.g. ../shared.css) if still inside workspaceDir
        if (ctx.workspaceDir && !relPath.startsWith('sub/')) {
          const parentCandidate = path.resolve(mountDir, '..', relPath);
          if (
            isInsideRoot(parentCandidate, ctx.workspaceDir)
            && fs.existsSync(parentCandidate)
            && fs.statSync(parentCandidate).isFile()
          ) {
            sendFile(res, parentCandidate);
            return;
          }
        }

        // Fallback to active spec dir first, then any other discovered spec matching kit/tokens
        const activeSpecDir = ctx.activeSpec?.dir;
        const fromActive = resolveFromSpec(activeSpecDir, strippedRel);
        if (fromActive) {
          sendFile(res, fromActive);
          return;
        }
        for (const spec of ctx.specs || []) {
          if (!spec?.dir || spec.dir === activeSpecDir) continue;
          const fromOther = resolveFromSpec(spec.dir, strippedRel);
          if (fromOther) {
            sendFile(res, fromOther);
            return;
          }
        }

        res.writeHead(404).end('Not found');
        return;
      }

      res.writeHead(404).end('Not found');
    } catch (err) {
      console.error('[design-studio] preview server error:', err);
      res.writeHead(500).end('Internal Server Error');
    }
  });

  // Bind exclusively to 127.0.0.1
  let port = null;
  for (let candidate = 17432; candidate <= 17449; candidate++) {
    try {
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(candidate, '127.0.0.1', () => {
          server.removeListener('error', reject);
          resolve();
        });
      });
      port = candidate;
      break;
    } catch {
      // Try next port
    }
  }

  if (port === null) {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => {
        server.removeListener('error', reject);
        resolve();
      });
    });
    const addr = server.address();
    port = typeof addr === 'object' && addr ? addr.port : 0;
  }

  boundPort = port;
  const origin = `http://127.0.0.1:${port}`;
  const appUrl = `${origin}/__ds__/app`;

  function hasStandaloneClient() {
    return standaloneSseClients.size > 0;
  }

  function openInBrowser(force = false) {
    const now = Date.now();
    if (!force && (standaloneSseClients.size > 0 || now - lastBrowserOpenAt < 4000)) {
      return false;
    }
    lastBrowserOpenAt = now;
    return launchUrlInBrowser(appUrl);
  }

  function buildPageUrl(filePath) {
    const resolved = path.resolve(filePath);
    const mountId = registerDirMount(path.dirname(resolved));
    const fileName = encodeURIComponent(path.basename(resolved));
    return `${origin}/page/${mountId}/sub/${fileName}`;
  }

  function buildSpecUrl(specIndex, relPath) {
    const clean = (relPath || 'index.html').split('/').map(encodeURIComponent).join('/');
    return `${origin}/spec/${specIndex}/${clean}`;
  }

  async function close() {
    clearTimeout(debounceTimer);
    for (const w of watchers.values()) {
      try { w.close(); } catch {}
    }
    watchers.clear();
    for (const res of sseClients) {
      try { res.end(); } catch {}
    }
    sseClients.clear();
    standaloneSseClients.clear();
    await new Promise((resolve) => server.close(() => resolve()));
  }

  return {
    port,
    origin,
    appUrl,
    sessionToken,
    hasStandaloneClient,
    openInBrowser,
    buildPageUrl,
    buildSpecUrl,
    emitReload,
    registerDirMount,
    close,
  };
}
