import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { DatabaseSync } from 'node:sqlite';
import { discoverSpecs, detectSpecForPage, resolvePageSpec } from './specs.mjs';
import { indexConversations, detectActiveConversationId } from './conversations.mjs';
import { runTokenCheck } from './check-tokens.mjs';
import { startPreviewServer } from './preview-http.mjs';
import { parseGithubRepoInput } from './remote-specs.mjs';
import { compareSemver } from './self-update.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PLUGIN_ROOT = path.resolve(__dirname, '..');

/**
 * Create a self-contained mock global spec library (Admin + POS + QR/H5) so tests run identically on any machine.
 */
function createMockGlobalSpecRoot() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-mock-specs-'));

  const adminDir = path.join(root, '商家后台设计规范');
  fs.mkdirSync(path.join(adminDir, 'kit'), { recursive: true });
  fs.mkdirSync(path.join(adminDir, 'templates'), { recursive: true });
  fs.writeFileSync(path.join(adminDir, '01-AI入口.md'), '# 商家后台设计规范\nPC 后台 1440×900 / 1280×800\n');
  fs.writeFileSync(path.join(adminDir, 'index.html'), '<!doctype html><html><head><title>商家后台规范手册</title></head><body>Admin Spec</body></html>');
  fs.writeFileSync(path.join(adminDir, 'kit', 'admin.css'), 'body{color:#111}');
  fs.writeFileSync(path.join(adminDir, 'templates', 'list.html'), '<!doctype html><html><head><title>列表页 · 页面模板</title></head><body>ok</body></html>');
  fs.writeFileSync(
    path.join(adminDir, 'kit', 'check-tokens.js'),
    `const fs = require('fs');
const target = process.argv[2];
const txt = fs.readFileSync(target, 'utf8');
const errs = [];
if (txt.includes('#ff00ff')) errs.push(target + ':1  禁止颜色 #ff00ff');
if (txt.includes('99px')) errs.push(target + ':1  禁止字号 99px');
if (errs.length) { console.log(errs.join('\\n')); process.exit(1); }
process.exit(0);
`,
  );

  const posDir = path.join(root, 'POS 设计规范');
  fs.mkdirSync(path.join(posDir, 'kit'), { recursive: true });
  fs.writeFileSync(path.join(posDir, '01-AI入口.md'), '# POS 设计规范\n收银机 1280×800 和 1024×768\n');
  fs.writeFileSync(path.join(posDir, 'pos-tokens.css'), ':root{--pos-blue:#2563eb}');
  fs.writeFileSync(path.join(posDir, 'index.html'), '<!doctype html><html><head><title>POS 规范手册</title></head><body>POS Spec</body></html>');
  fs.writeFileSync(path.join(posDir, 'kit', 'check-tokens.js'), 'process.exit(0);\n');

  const qrDir = path.join(root, 'QR 点餐设计规范');
  fs.mkdirSync(qrDir, { recursive: true });
  fs.writeFileSync(path.join(qrDir, '01-AI入口.md'), '# QR 点餐设计规范\n手机端 390×844 / 375×667\n');
  fs.writeFileSync(path.join(qrDir, 'tokens.css'), ':root{--brand:#00be64}');
  fs.writeFileSync(path.join(qrDir, 'index.html'), '<!doctype html><html><head><title>QR 规范手册</title></head><body>QR Spec</body></html>');

  return root;
}

async function testSpecDiscovery(mockSpecRoot) {
  const tmpWs = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-ws-'));
  const mockProjSpec = path.join(tmpWs, 'docs', 'custom-spec');
  fs.mkdirSync(mockProjSpec, { recursive: true });
  fs.writeFileSync(path.join(mockProjSpec, 'manifest.json'), JSON.stringify({ name: '测试项目规范' }));
  fs.writeFileSync(path.join(mockProjSpec, '01-AI入口.md'), '# 测试规范入口');

  const mockArchivedFake = path.join(tmpWs, '归档项目', 'archive-demo-fake');
  fs.mkdirSync(mockArchivedFake, { recursive: true });
  fs.writeFileSync(path.join(mockArchivedFake, 'MANIFEST.json'), JSON.stringify({ name: 'FakeArchive' }));

  const specs = discoverSpecs({
    workspaceDir: tmpWs,
    globalSpecRoots: [mockSpecRoot],
  });

  const names = specs.map((s) => s.name);
  assert.ok(!names.includes('FakeArchive') && !names.includes('archive-demo-fake'), 'Generic MANIFEST.json in archive folder must NOT match as spec');
  assert.ok(names.includes('测试项目规范'), `Expected project spec, got: ${names}`);
  assert.ok(names.includes('商家后台设计规范'), `Expected 商家后台设计规范, got: ${names}`);
  assert.ok(names.includes('POS 设计规范'), `Expected POS 设计规范, got: ${names}`);
  assert.ok(names.some((n) => n.includes('QR')), `Expected QR spec, got: ${names}`);

  const adminSpec = specs.find((s) => s.name === '商家后台设计规范');
  const posSpec = specs.find((s) => s.name === 'POS 设计规范');
  const qrSpec = specs.find((s) => s.name.includes('QR'));
  assert.deepEqual(
    adminSpec.viewports.map((v) => v.id),
    ['fit', 'pc-1440', 'pc-1280'],
    'PC admin spec must not include mobile 390x844 viewport',
  );
  assert.deepEqual(
    posSpec.viewports.map((v) => v.id),
    ['fit', 'pos-1280', 'pos-1024'],
  );
  assert.deepEqual(
    qrSpec.viewports.map((v) => v.id),
    ['fit', 'mobile-390', 'mobile-375'],
  );

  fs.rmSync(tmpWs, { recursive: true, force: true });
  console.log('✓ Spec discovery passed');
}

async function testTokenCheck(mockSpecRoot) {
  const specs = discoverSpecs({
    workspaceDir: null,
    globalSpecRoots: [mockSpecRoot],
  });
  const adminSpec = specs.find((s) => s.name === '商家后台设计规范');
  assert.ok(adminSpec && adminSpec.hasCheckTokens, 'Admin spec should have check-tokens.js');

  const listTpl = path.join(adminSpec.dir, 'templates', 'list.html');
  const passRes = await runTokenCheck(adminSpec, listTpl);
  assert.equal(passRes.supported, true);
  assert.equal(passRes.ok, true, `Expected template list.html to pass, got: ${passRes.rawOutput}`);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-tok-'));
  const badHtml = path.join(tmpDir, 'bad.html');
  fs.writeFileSync(badHtml, '<!doctype html><html><body style="color:#ff00ff;font-size:99px">bad</body></html>');
  const failRes = await runTokenCheck(adminSpec, badHtml);
  assert.equal(failRes.ok, false);
  assert.ok(failRes.issueCount >= 2, `Expected >=2 issues, got ${failRes.issueCount}`);
  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log('✓ Token check passed');
}

async function testPreviewHttp(mockSpecRoot) {
  const specs = discoverSpecs({
    workspaceDir: null,
    globalSpecRoots: [mockSpecRoot],
  });
  const adminSpec = specs.find((s) => s.name === '商家后台设计规范');

  const tmpProto = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-proto-'));
  const demoHtml = path.join(tmpProto, 'demo.html');
  fs.writeFileSync(
    demoHtml,
    '<!doctype html><html><head><link rel="stylesheet" href="../kit/admin.css"></head><body><h1>Hello</h1></body></html>',
  );

  const preview = await startPreviewServer({
    getContext: () => ({ workspaceDir: tmpProto, specs, activeSpec: adminSpec }),
  });

  try {
    const pageUrl = preview.buildPageUrl(demoHtml);
    const pageResp = await fetch(pageUrl);
    assert.equal(pageResp.status, 200);
    const pageBody = await pageResp.text();
    assert.ok(pageBody.includes('/__ds__/bridge.js'), 'Expected injected bridge script');

    const bridgeResp = await fetch(`${preview.origin}/__ds__/bridge.js`);
    assert.equal(bridgeResp.status, 200);
    const bridgeCode = await bridgeResp.text();
    assert.ok(bridgeCode.includes('resolveSemanticTarget'), 'Bridge should snap inline elements to semantic targets');
    assert.ok(bridgeCode.includes('friendlyTargetLabel'), 'Bridge should build friendly target labels');
    assert.ok(bridgeCode.includes('showPinTip'), 'Bridge should support hover preview tooltip on pins');
    assert.ok(bridgeCode.includes('design-studio:focus-pin'), 'Bridge should support scroll-to-pin focus highlight');

    const kitCssUrl = new URL('../kit/admin.css', pageUrl).toString();
    const cssResp = await fetch(kitCssUrl);
    assert.equal(cssResp.status, 200, 'Expected fallback resolution of ../kit/admin.css');

    // Cross-spec fallback: POS asset still resolves even when activeSpec is Admin
    const posCssUrl = new URL('../pos-tokens.css', pageUrl).toString();
    const posCssResp = await fetch(posCssUrl);
    assert.equal(posCssResp.status, 200, 'Expected cross-spec fallback resolution of ../pos-tokens.css');

    const specIdx = specs.indexOf(adminSpec);
    const specUrl = preview.buildSpecUrl(specIdx, 'index.html');
    const specResp = await fetch(specUrl);
    assert.equal(specResp.status, 200);

    // Verify traversal is rejected (HTTP client normalizes `..`, so check raw socket or non-existent root)
    const travUrl = `${preview.origin}/spec/${specIdx}/..%2f..%2fetc%2fpasswd`;
    const travResp = await fetch(travUrl);
    assert.equal(travResp.status, 403);
  } finally {
    await preview.close();
    fs.rmSync(tmpProto, { recursive: true, force: true });
  }
  console.log('✓ Preview HTTP server passed');
}

async function testMcpServerStdio(mockSpecRoot) {
  const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-data-'));
  fs.writeFileSync(path.join(tmpData, 'state.json'), JSON.stringify({ globalSpecRoots: [mockSpecRoot] }, null, 2));
  const tmpAppData = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-appdata-'));
  const tmpProtoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-mcp-proto-'));
  const demoPage = path.join(tmpProtoDir, 'sample.html');
  const convAPage = path.join(tmpProtoDir, 'convA.html');
  const convBPage = path.join(tmpProtoDir, 'convB.html');
  const convCSub = path.join(tmpProtoDir, 'with spaces');
  fs.mkdirSync(convCSub, { recursive: true });
  const convCPage = path.join(convCSub, 'convC.html');
  const convDPage = path.join(convCSub, 'convD.html');
  const excludedSpecPage = path.join(mockSpecRoot, '商家后台设计规范', 'index.html');
  fs.writeFileSync(
    demoPage,
    '<!doctype html><html><head><title>测试示例</title></head><body><button id="btn">新增</button></body></html>',
  );
  fs.writeFileSync(convAPage, '<!doctype html><html><head><title>对话A页面</title></head><body><div>A</div></body></html>');
  fs.writeFileSync(convBPage, '<!doctype html><html><head><title>对话B页面</title></head><body><div>B</div></body></html>');
  fs.writeFileSync(convCPage, '<!doctype html><html><head><title>对话C页面</title></head><body><div>C</div></body></html>');
  fs.writeFileSync(convDPage, '<!doctype html><html><head><title>对话D页面</title></head><body><div>D</div></body></html>');

  // Mock tempmediaStorage (non-conversation folder without transcript.jsonl)
  fs.mkdirSync(path.join(tmpAppData, 'brain', 'tempmediaStorage'), { recursive: true });

  // Mock conversations in tmpAppData/brain/
  const convAId = 'conv-aaaa-1111';
  const convBId = 'conv-bbbb-2222';
  const convCId = 'conv-cccc-3333';
  const convDId = 'conv-dddd-4444';
  const convReadOnlyId = 'conv-read-5555';
  const subChildId = 'sub-9999-8888';
  const subChildPage = path.join(tmpProtoDir, 'subchild.html');
  fs.writeFileSync(subChildPage, '<!doctype html><html><head><title>子Agent产物</title></head><body><div>Sub</div></body></html>');
  for (const [cid, prompt, targetFile, readRef] of [
    [convAId, '帮我做对话A的列表页', convAPage, convBPage],
    [convBId, '帮我做对话B的详情页', convBPage, null],
  ]) {
    const logsDir = path.join(tmpAppData, 'brain', cid, '.system_generated', 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    const toolCalls = [
      { name: 'write_file', args: { Path: targetFile } },
      { name: 'write_file', args: { Path: excludedSpecPage } },
    ];
    if (readRef) {
      toolCalls.push({ name: 'read_file', args: { Path: readRef } });
    }
    const lines = [
      JSON.stringify({ type: 'USER_INPUT', content: `<USER_REQUEST>\n${prompt}\n</USER_REQUEST>` }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', tool_calls: toolCalls }),
    ];
    const tPath = path.join(logsDir, 'transcript.jsonl');
    fs.writeFileSync(tPath, lines.join('\n') + '\n');
    const past = new Date(Date.now() - 20000);
    fs.utimesSync(tPath, past, past);
  }

  // Child subagent of convA (must never appear standalone, but rolls up subChildPage into convA)
  {
    const logsDir = path.join(tmpAppData, 'brain', subChildId, '.system_generated', 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    const lines = [
      JSON.stringify({ type: 'USER_INPUT', content: 'subagent task' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', tool_calls: [{ name: 'write_file', args: { Path: subChildPage } }] }),
    ];
    const tPath = path.join(logsDir, 'transcript.jsonl');
    fs.writeFileSync(tPath, lines.join('\n') + '\n');
    const past = new Date(Date.now() - 20000);
    fs.utimesSync(tPath, past, past);
  }

  // convC: only used read_file + call_mcp_tool(open_design_canvas) with space in path
  {
    const logsDir = path.join(tmpAppData, 'brain', convCId, '.system_generated', 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    const lines = [
      JSON.stringify({ type: 'USER_INPUT', content: '我们继续来做这个 服务费的项目吧' }),
      JSON.stringify({
        type: 'PLANNER_RESPONSE',
        tool_calls: [
          { name: 'read_file', args: { Path: JSON.stringify(convCPage) } },
          {
            name: 'call_mcp_tool',
            args: {
              ToolName: '"open_design_canvas"',
              Arguments: JSON.stringify({ pagePath: convCPage }),
            },
          },
        ],
      }),
    ];
    const tPath = path.join(logsDir, 'transcript.jsonl');
    fs.writeFileSync(tPath, lines.join('\n') + '\n');
    const past = new Date(Date.now() - 20000);
    fs.utimesSync(tPath, past, past);
  }

  // convD: mentioned file:///...%20...html in text, belongs to OTHER project & archived
  {
    const logsDir = path.join(tmpAppData, 'brain', convDId, '.system_generated', 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    const encodedUri = 'file://' + encodeURI(convDPage);
    const lines = [
      JSON.stringify({ type: 'USER_INPUT', content: '帮我看看这个页面' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', content: `请查看 [页面D](${encodedUri})` }),
    ];
    const tPath = path.join(logsDir, 'transcript.jsonl');
    fs.writeFileSync(tPath, lines.join('\n') + '\n');
  }

  // Mock AGY conversation_summaries.db and annotations/*.pbtxt
  {
    const db = new DatabaseSync(path.join(tmpAppData, 'conversation_summaries.db'));
    db.exec(`
      CREATE TABLE conversation_summaries (
        conversation_id text PRIMARY KEY,
        title text NOT NULL DEFAULT "",
        project_id text NOT NULL DEFAULT "",
        workspace_uris text NOT NULL,
        parent_conversation_id text NOT NULL DEFAULT "",
        nesting_depth integer NOT NULL DEFAULT 0
      );
    `);
    const ins = db.prepare(`
      INSERT INTO conversation_summaries (conversation_id, title, project_id, workspace_uris, parent_conversation_id, nesting_depth)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    const wsJson = JSON.stringify(['file://' + encodeURI(tmpProtoDir)]);
    const otherWsJson = JSON.stringify(['file:///tmp/other-project']);
    ins.run(convAId, '官方标题A', 'proj-1', wsJson, '', 0);
    ins.run(convBId, '官方标题B', 'proj-1', wsJson, '', 0);
    ins.run(convCId, '服务费重构', 'proj-1', wsJson, '', 0);
    ins.run(convDId, '其他项目已归档', 'proj-2', otherWsJson, '', 0);
    ins.run(convReadOnlyId, '只读参考', 'proj-1', wsJson, '', 0);
    ins.run(subChildId, '', 'proj-1', wsJson, convAId, 1);
    db.close();

    const annDir = path.join(tmpAppData, 'annotations');
    fs.mkdirSync(annDir, { recursive: true });
    const futureSec = Math.floor((Date.now() + 60000) / 1000);
    fs.writeFileSync(path.join(annDir, `${convCId}.pbtxt`), `title:"服务费重构" last_user_view_time:{seconds:${futureSec} nanos:0}`);
    fs.writeFileSync(path.join(annDir, `${convDId}.pbtxt`), `title:"其他项目已归档" archived:true last_user_view_time:{seconds:${futureSec + 100} nanos:0}`);
  }

  // convReadOnly: 0 writes, 1 read_file -> falls back to showing the read HTML
  {
    const logsDir = path.join(tmpAppData, 'brain', convReadOnlyId, '.system_generated', 'logs');
    fs.mkdirSync(logsDir, { recursive: true });
    const lines = [
      JSON.stringify({ type: 'USER_INPUT', content: '只读参考页面' }),
      JSON.stringify({ type: 'PLANNER_RESPONSE', tool_calls: [{ name: 'read_file', args: { Path: convBPage } }] }),
    ];
    const tPath = path.join(logsDir, 'transcript.jsonl');
    fs.writeFileSync(tPath, lines.join('\n') + '\n');
    const past = new Date(Date.now() - 20000);
    fs.utimesSync(tPath, past, past);
  }

  // Test conversation indexer directly
  const idx = indexConversations({
    appDataDir: tmpAppData,
    excludedRoots: [mockSpecRoot],
    workspaceDir: tmpProtoDir,
    scopeFilter: 'project',
    includeArchived: false,
  });
  assert.ok(!idx.allTopLevel.some((c) => c.conversationId === 'tempmediaStorage'), 'tempmediaStorage must be excluded');
  assert.ok(!idx.allTopLevel.some((c) => c.conversationId === subChildId), 'subagent must NEVER be listed standalone');
  assert.equal(idx.filteredConversations.length, 4, 'Project + non-archived filter should yield 4 conversations (incl convReadOnly fallback)');
  const recA = idx.filteredConversations.find((c) => c.conversationId === convAId);
  assert.equal(recA.title, '官方标题A');
  assert.equal(recA.artifactCount, 2, 'convA should include produced + rolled-up subagent HTML and omit read-only convBPage');
  assert.ok(!recA.artifacts.some((a) => a.path === path.resolve(convBPage)), 'convA must NOT include read-only reference convBPage');
  const recReadOnly = idx.filteredConversations.find((c) => c.conversationId === convReadOnlyId);
  assert.equal(recReadOnly.artifactCount, 1, 'convReadOnly with 0 writes should fall back to read_file HTML');
  assert.equal(recReadOnly.artifacts[0].path, path.resolve(convBPage));
  assert.equal(
    detectActiveConversationId({ appDataDir: tmpAppData, workspaceDir: tmpProtoDir }),
    convCId,
    'detectActiveConversationId should pick convC with newest last_user_view_time (ignoring archived convD)',
  );

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(PLUGIN_ROOT, 'server', 'index.mjs'), `--data-dir=${tmpData}`, `--app-data-dir=${tmpAppData}`],
  });

  const client = new Client({ name: 'selftest', version: '1.0.0' }, { capabilities: {} });
  await client.connect(transport);

  try {
    const toolsList = await client.listTools();
    const openTool = toolsList.tools.find((t) => t.name === 'open_design_canvas');
    const homeTool = toolsList.tools.find((t) => t.name === 'open_design_studio_home');
    const pinsTool = toolsList.tools.find((t) => t.name === 'get_design_pins');
    const tabsTool = toolsList.tools.find((t) => t.name === 'manage_design_tabs');
    assert.ok(openTool, 'open_design_canvas tool missing');
    assert.ok(homeTool, 'open_design_studio_home tool missing');
    assert.ok(pinsTool, 'get_design_pins tool missing');
    assert.ok(tabsTool, 'manage_design_tabs tool missing');
    assert.equal(openTool._meta?.ui?.resourceUri, 'ui://design-studio/canvas.html');
    assert.equal(homeTool._meta?.ui?.resourceUri, 'ui://design-studio/home.html');
    assert.deepEqual(
      openTool._meta?.['com.google.antigravity/ui']?.entrypoints?.map((e) => e.type),
      ['aux_pane'],
    );
    assert.deepEqual(
      homeTool._meta?.['com.google.antigravity/ui']?.entrypoints?.map((e) => e.type),
      ['global'],
    );

    const resRead = await client.readResource({ uri: 'ui://design-studio/canvas.html' });
    const item = resRead.contents[0];
    assert.equal(item.mimeType, 'text/html;profile=mcp-app');
    assert.ok(item.text.includes('<div id="app">'), 'Expected built UI HTML');
    assert.ok(item.text.includes('window.__DS_SURFACE__="conversation"'), 'Canvas resource must declare conversation surface');
    assert.ok(
      Array.isArray(item._meta?.ui?.csp?.frameDomains) && item._meta.ui.csp.frameDomains[0].startsWith('http://127.0.0.1:'),
      'Expected preview origin in frameDomains CSP',
    );

    const homeResRead = await client.readResource({ uri: 'ui://design-studio/home.html' });
    assert.ok(homeResRead.contents[0].text.includes('window.__DS_SURFACE__="global"'), 'Home resource must declare global surface');

    const homeCallRes = await client.callTool({ name: 'open_design_studio_home', arguments: { workspaceDir: tmpProtoDir } });
    assert.equal(homeCallRes.structuredContent.surfaceMode, 'global');

    // Draft brand-new unsent conversation returns clean empty briefing state without leaking old conversations
    const draftState = await client.callTool({
      name: 'app_get_state',
      arguments: { surfaceMode: 'conversation', draft: true, workspaceDir: tmpProtoDir },
    });
    assert.equal(draftState.structuredContent.previewKind, 'empty');
    assert.equal(draftState.structuredContent.pages.length, 0);
    assert.equal(draftState.structuredContent.activeConversationTitle, '新建对话');
    assert.ok(draftState.structuredContent.specs.length >= 3);

    const draftSpecView = await client.callTool({
      name: 'app_select_page',
      arguments: { surfaceMode: 'conversation', draft: true, specPreviewRelPath: 'index.html', specId: 'global:POS 设计规范' },
    });
    assert.equal(draftSpecView.structuredContent.previewKind, 'spec');
    assert.equal(draftSpecView.structuredContent.activeSpec.name, 'POS 设计规范');

    const draftBack = await client.callTool({
      name: 'app_select_page',
      arguments: { surfaceMode: 'conversation', draft: true, specPreviewRelPath: null },
    });
    assert.equal(draftBack.structuredContent.previewKind, 'empty');

    const specsRes = await client.callTool({ name: 'list_design_specs', arguments: {} });
    assert.ok(specsRes.structuredContent.specs.length >= 3);

    const activeRes = await client.callTool({
      name: 'get_active_spec',
      arguments: { specId: '商家后台设计规范' },
    });
    assert.ok(activeRes.content[0].text.includes('01-AI入口'));

    // Test strict isolation in conversation mode
    const convAState = await client.callTool({
      name: 'app_get_state',
      arguments: { surfaceMode: 'conversation', conversationId: convAId, workspaceDir: tmpProtoDir },
    });
    assert.ok(convAState.structuredContent, `Expected structuredContent, got: ${JSON.stringify(convAState)}`);
    assert.equal(convAState.structuredContent.surfaceMode, 'conversation');
    assert.equal(convAState.structuredContent.activeConversationTitle, '官方标题A');
    assert.equal(convAState.structuredContent.conversationOptions.length, 0, 'Conversation mode should not expose switcher options');
    assert.equal(convAState.structuredContent.pages.length, 2);
    assert.ok(
      !convAState.structuredContent.pages.some((p) => p.path === path.resolve(convBPage)),
      'Conversation A must NOT leak Conversation B artifacts',
    );

    // Test global mode defaults to current project + non-archived (4 conversations)
    const globalState = await client.callTool({
      name: 'app_get_state',
      arguments: { surfaceMode: 'global', workspaceDir: tmpProtoDir },
    });
    assert.equal(globalState.structuredContent.surfaceMode, 'global');
    assert.equal(globalState.structuredContent.conversations.length, 4);
    const currentPkgVersion = JSON.parse(fs.readFileSync(path.join(PLUGIN_ROOT, 'plugin.json'), 'utf8')).version;
    assert.equal(globalState.structuredContent.pluginMeta?.version, currentPkgVersion);
    assert.ok(
      Array.isArray(globalState.structuredContent.pluginMeta?.releases)
      && globalState.structuredContent.pluginMeta.releases.length >= 10,
      'Global snapshot should include full pluginMeta release history',
    );
    assert.equal(globalState.structuredContent.pluginUpdate?.autoUpdateEnabled, true);
    assert.equal(convAState.structuredContent.pluginMeta?.version, currentPkgVersion);
    assert.equal(convAState.structuredContent.pluginMeta?.releases, undefined, 'Conversation snapshot should omit verbose releases array');

    // Toggle global filters to all projects + includeArchived -> 5 conversations
    const globalAll = await client.callTool({
      name: 'app_set_global_filters',
      arguments: { scopeFilter: 'all', includeArchived: true },
    });
    assert.equal(globalAll.structuredContent.conversations.length, 5);

    // app_get_state without conversationId or _meta in conversation mode picks convC & marks source=detected
    const autoResolvedState = await client.callTool({
      name: 'app_get_state',
      arguments: { surfaceMode: 'conversation' },
    });
    assert.equal(
      autoResolvedState.structuredContent.activeConversationId,
      convCId,
      'app_get_state without conversationId should follow detectActiveConversationId()',
    );
    assert.equal(autoResolvedState.structuredContent.conversationSource, 'detected');
    assert.ok(autoResolvedState.structuredContent.calibrationCandidates.length >= 2);

    // _meta["antigravity.google/root_conversation_id"] overrides heuristic even for empty {} launch
    const metaOpenRes = await client.callTool({
      name: 'open_design_canvas',
      arguments: {},
      _meta: { 'antigravity.google/root_conversation_id': convBId },
    });
    assert.equal(metaOpenRes.structuredContent.activeConversationId, convBId);
    assert.equal(metaOpenRes.structuredContent.conversationSource, 'exact');
    assert.equal(metaOpenRes.structuredContent.calibrationCandidates.length, 0);

    // app_get_state with _meta resolves exact owning conversation even if heuristic prefers convC
    const metaAppState = await client.callTool({
      name: 'app_get_state',
      arguments: { surfaceMode: 'conversation' },
      _meta: { 'antigravity.google/root_conversation_id': convAId },
    });
    assert.equal(metaAppState.structuredContent.activeConversationId, convAId);
    assert.equal(metaAppState.structuredContent.conversationSource, 'exact');

    // open_design_canvas({ pagePath }) without conversationId/_meta resolves owner conversation by HTML path
    const byFileOwnerRes = await client.callTool({
      name: 'open_design_canvas',
      arguments: { pagePath: convBPage },
    });
    assert.equal(byFileOwnerRes.structuredContent.activeConversationId, convBId);
    assert.equal(byFileOwnerRes.structuredContent.conversationSource, 'exact');

    // Calibration choice marks conversationSource='manual'
    const calibratedState = await client.callTool({
      name: 'app_get_state',
      arguments: { surfaceMode: 'conversation', conversationId: convAId, calibration: true },
    });
    assert.equal(calibratedState.structuredContent.activeConversationId, convAId);
    assert.equal(calibratedState.structuredContent.conversationSource, 'manual');

    // app_select_conversation in conversation mode must NOT switch away
    const blockedSwitch = await client.callTool({
      name: 'app_select_conversation',
      arguments: { surfaceMode: 'conversation', conversationId: convBId },
    });
    assert.equal(blockedSwitch.structuredContent.activeConversationId, convCId);

    // Test app_select_conversation in global & conversation modes
    const switchGlobal = await client.callTool({
      name: 'app_select_conversation',
      arguments: { surfaceMode: 'global', conversationId: convBId, pagePath: convBPage },
    });
    assert.equal(switchGlobal.structuredContent.activeConversationId, convBId);
    assert.equal(switchGlobal.structuredContent.activePagePath, path.resolve(convBPage));
    assert.ok(switchGlobal.structuredContent.activeConversationMeta, 'Expected activeConversationMeta in global preview');
    assert.equal(switchGlobal.structuredContent.activeConversationMeta.conversationId, convBId);
    assert.equal(switchGlobal.structuredContent.activeConversationMeta.title, '官方标题B');
    assert.equal(switchGlobal.structuredContent.activeConversationMeta.archived, false);
    assert.ok(switchGlobal.structuredContent.activeConversationMeta.projectName.length > 0);

    const openRes = await client.callTool({
      name: 'open_design_canvas',
      arguments: {
        workspaceDir: tmpProtoDir,
        pagePath: demoPage,
        pages: [{ path: demoPage, title: '测试示例' }],
        specId: '商家后台设计规范',
        conversationId: convAId,
      },
    });
    assert.equal(openRes.structuredContent.activePagePath, path.resolve(demoPage));
    assert.equal(openRes.structuredContent.activeConversationId, convAId);

    const pinRes = await client.callTool({
      name: 'app_save_pins',
      arguments: {
        surfaceMode: 'conversation',
        conversationId: convAId,
        pagePath: demoPage,
        pins: [{
          id: 'p1',
          number: 1,
          text: '把按钮文案改成保存',
          selector: '#btn',
          tag: 'button',
          elementText: '新增',
        }],
      },
    });
    assert.equal(pinRes.structuredContent.pins.length, 1);

    // Test app_browse_dir & app_open_local_path with a folder inside os.homedir()
    const homeTmp = fs.mkdtempSync(path.join(os.homedir(), '.ds-selftest-'));
    try {
      const otherSub = path.join(homeTmp, 'other-chat-pages');
      fs.mkdirSync(otherSub, { recursive: true });
      const pageA = path.join(otherSub, 'a.html');
      const pageB = path.join(otherSub, 'b.html');
      fs.writeFileSync(pageA, '<!doctype html><html><head><title>其他对话页面A</title></head><body><div>A</div></body></html>');
      fs.writeFileSync(pageB, '<!doctype html><html><head><title>其他对话页面B</title></head><body><div>B</div></body></html>');

      const browseRes = await client.callTool({
        name: 'app_browse_dir',
        arguments: { dirPath: otherSub },
      });
      assert.equal(browseRes.structuredContent.currentDir, path.resolve(otherSub));
      assert.equal(browseRes.structuredContent.htmlFiles.length, 2);

      const outsideRes = await client.callTool({
        name: 'app_browse_dir',
        arguments: { dirPath: '/etc' },
      });
      assert.equal(outsideRes.isError, true, 'Should reject browsing outside home directory');

      const openLocalRes = await client.callTool({
        name: 'app_open_local_path',
        arguments: { surfaceMode: 'conversation', conversationId: convAId, targetPath: pageA },
      });
      assert.equal(openLocalRes.structuredContent.activePagePath, path.resolve(pageA));
      assert.ok(openLocalRes.structuredContent.pages.length >= 2);
      assert.ok(
        openLocalRes.structuredContent.recentItems.some((r) => r.path === path.resolve(pageA)),
        'Opened file should be recorded in recentItems',
      );
      const previewFetch = await fetch(openLocalRes.structuredContent.previewUrl);
      assert.equal(previewFetch.status, 200);
      assert.ok((await previewFetch.text()).includes('其他对话页面A'));

      // Test app_add_spec_root & app_remove_spec_root
      const specRootDir = path.join(homeTmp, 'my-specs');
      const customSpecDir = path.join(specRootDir, '团队测试规范');
      fs.mkdirSync(customSpecDir, { recursive: true });
      fs.writeFileSync(path.join(customSpecDir, 'manifest.json'), JSON.stringify({ name: '团队测试规范', manifestVersion: 3 }));
      fs.writeFileSync(path.join(customSpecDir, '00-先看这里.md'), '# 390×844 H5');

      const addRootRes = await client.callTool({
        name: 'app_add_spec_root',
        arguments: { surfaceMode: 'global', dirPath: specRootDir },
      });
      assert.equal(addRootRes.structuredContent.lastAddedSpecRoot?.specCount, 1);
      assert.ok(addRootRes.structuredContent.lastAddedSpecRoot?.specNames?.includes('团队测试规范'));
      assert.ok(
        addRootRes.structuredContent.specs.some((s) => s.name === '团队测试规范' && s.platformKind === 'mobile'),
        'Added spec root should immediately discover 团队测试规范 with mobile platformKind',
      );

      // Verify detectSpecs in app_browse_dir surfaces spec folder at top with count & names
      const detectBrowse = await client.callTool({
        name: 'app_browse_dir',
        arguments: { dirPath: homeTmp, dirsOnly: true, detectSpecs: true },
      });
      assert.equal(detectBrowse.structuredContent.dirs[0]?.name, 'my-specs', 'Folder containing specs should sort first');
      assert.equal(detectBrowse.structuredContent.dirs[0]?.specCount, 1);
      const insideSpecRoot = await client.callTool({
        name: 'app_browse_dir',
        arguments: { dirPath: specRootDir, dirsOnly: true, detectSpecs: true },
      });
      assert.equal(insideSpecRoot.structuredContent.currentSpecInfo?.specCount, 1);
      assert.equal(insideSpecRoot.structuredContent.dirs[0]?.isSelfSpec, true);
      assert.ok(
        addRootRes.structuredContent.globalSpecRoots.some((r) => r.path === path.resolve(specRootDir)),
        'globalSpecRoots should include added directory',
      );

      const rmRootRes = await client.callTool({
        name: 'app_remove_spec_root',
        arguments: { surfaceMode: 'global', dirPath: specRootDir },
      });
      assert.ok(
        !rmRootRes.structuredContent.globalSpecRoots.some((r) => r.path === path.resolve(specRootDir)),
        'globalSpecRoots should exclude removed directory',
      );

      // Test app_reveal_in_finder error handling
      const badReveal1 = await client.callTool({
        name: 'app_reveal_in_finder',
        arguments: { filePath: '/etc/passwd' },
      });
      assert.equal(badReveal1.isError, true, 'Should reject reveal outside home directory');

      const badReveal2 = await client.callTool({
        name: 'app_reveal_in_finder',
        arguments: { filePath: path.join(homeTmp, 'non-existent-file.html') },
      });
      assert.equal(badReveal2.isError, true, 'Should reject non-existent file');

      // Opening standalone local HTML in global mode must not misattribute to previous conversation
      const globalLocalRes = await client.callTool({
        name: 'app_open_local_path',
        arguments: { surfaceMode: 'global', targetPath: pageA },
      });
      assert.equal(globalLocalRes.structuredContent.activePagePath, path.resolve(pageA));
      assert.equal(globalLocalRes.structuredContent.activeConversationId, null);
      assert.equal(globalLocalRes.structuredContent.activeConversationMeta, null);

      // Multi-platform conversation test (Admin + POS + H5/QR in one conversation)
      const multiDir = path.join(homeTmp, 'qr-multi-platform');
      fs.mkdirSync(multiDir, { recursive: true });
      const adminPage = path.join(multiDir, 'admin-menu.html');
      const posPage = path.join(multiDir, 'pos-order.html');
      const h5Page = path.join(multiDir, 'h5-qr-menu.html');
      fs.writeFileSync(
        adminPage,
        '<!doctype html><html><head><title>菜单配置 · 商家后台</title><link rel="stylesheet" href="../kit/admin.css"></head><body>Admin</body></html>',
      );
      fs.writeFileSync(
        posPage,
        '<!doctype html><html><head><title>桌台接单 · POS</title><link rel="stylesheet" href="../pos-tokens.css"></head><body>POS</body></html>',
      );
      fs.writeFileSync(
        h5Page,
        '<!doctype html><html><head><title>扫码点餐 · QR 点餐</title><style>.shell{max-width:390px}</style></head><body>H5</body></html>',
      );

      const allSpecs = discoverSpecs({ workspaceDir: null, globalSpecRoots: [mockSpecRoot] });
      assert.equal(detectSpecForPage(adminPage, allSpecs)?.platformKind, 'pc');
      assert.equal(detectSpecForPage(posPage, allSpecs)?.platformKind, 'pos');
      assert.equal(detectSpecForPage(h5Page, allSpecs)?.platformKind, 'mobile');
      assert.equal(resolvePageSpec(h5Page, { specs: allSpecs }).source, 'auto');

      const convMultiId = 'conv-multi-7777';
      const multiOpen = await client.callTool({
        name: 'open_design_canvas',
        arguments: {
          workspaceDir: multiDir,
          pagePath: adminPage,
          pages: [
            { path: adminPage, title: '菜单配置' },
            { path: posPage, title: '桌台接单' },
            { path: h5Page, title: '扫码点餐' },
          ],
          conversationId: convMultiId,
        },
      });
      assert.equal(multiOpen.structuredContent.activeSpec.platformKind, 'pc');
      assert.equal(multiOpen.structuredContent.viewport, 'fit');
      assert.deepEqual(
        multiOpen.structuredContent.pages.map((p) => p.platformKind).sort(),
        ['mobile', 'pc', 'pos'],
        'Each page in multi-platform conversation should carry its own auto-detected platformKind',
      );

      // Switching to POS tab auto-switches spec + POS viewports
      const selPos = await client.callTool({
        name: 'app_select_page',
        arguments: { surfaceMode: 'conversation', conversationId: convMultiId, pagePath: posPage },
      });
      assert.equal(selPos.structuredContent.activeSpec.platformKind, 'pos');
      assert.equal(selPos.structuredContent.activeSpecSource, 'auto');
      assert.deepEqual(selPos.structuredContent.viewports.map((v) => v.id), ['fit', 'pos-1280', 'pos-1024']);

      // Switching to H5 tab auto-switches to QR spec + defaults to mobile-390 frame!
      const selH5 = await client.callTool({
        name: 'app_select_page',
        arguments: { surfaceMode: 'conversation', conversationId: convMultiId, pagePath: h5Page },
      });
      assert.equal(selH5.structuredContent.activeSpec.platformKind, 'mobile');
      assert.equal(selH5.structuredContent.activeSpecSource, 'auto');
      assert.equal(selH5.structuredContent.viewport, 'mobile-390', 'H5 page should auto-default to 390x844 mobile frame');

      // Per-page viewport persistence: set H5 to mobile-375, switch to Admin (stays fit), switch back to H5 (remembers mobile-375)
      const vpH5 = await client.callTool({
        name: 'app_set_viewport',
        arguments: { surfaceMode: 'conversation', conversationId: convMultiId, pagePath: h5Page, viewport: 'mobile-375' },
      });
      assert.equal(vpH5.structuredContent.viewport, 'mobile-375');

      const backAdmin = await client.callTool({
        name: 'app_select_page',
        arguments: { surfaceMode: 'conversation', conversationId: convMultiId, pagePath: adminPage },
      });
      assert.equal(backAdmin.structuredContent.activeSpec.platformKind, 'pc');
      assert.equal(backAdmin.structuredContent.viewport, 'fit');

      const backH5 = await client.callTool({
        name: 'app_select_page',
        arguments: { surfaceMode: 'conversation', conversationId: convMultiId, pagePath: h5Page },
      });
      assert.equal(backH5.structuredContent.viewport, 'mobile-375');

      // Per-page spec override changes ONLY h5Page, leaving adminPage untouched, and __auto__ restores auto-detect
      const overrideH5 = await client.callTool({
        name: 'app_select_spec',
        arguments: {
          surfaceMode: 'conversation',
          conversationId: convMultiId,
          pagePath: h5Page,
          specId: 'global:POS 设计规范',
          applyTo: 'page',
        },
      });
      assert.equal(overrideH5.structuredContent.activeSpec.platformKind, 'pos');
      assert.equal(overrideH5.structuredContent.activeSpecSource, 'bound');
      assert.equal(overrideH5.structuredContent.viewport, 'fit');
      assert.equal(
        overrideH5.structuredContent.pages.find((p) => p.path === path.resolve(adminPage))?.platformKind,
        'pc',
        'Overriding one page spec must not affect sibling pages',
      );

      const resetH5 = await client.callTool({
        name: 'app_select_spec',
        arguments: {
          surfaceMode: 'conversation',
          conversationId: convMultiId,
          pagePath: h5Page,
          specId: '__auto__',
          applyTo: 'page',
        },
      });
      assert.equal(resetH5.structuredContent.activeSpec.platformKind, 'mobile');
      assert.equal(resetH5.structuredContent.activeSpecSource, 'auto');
      assert.equal(resetH5.structuredContent.viewport, 'mobile-390');

      // Cross-page pin aggregation, get_design_pins, and open -> sent -> reopen -> resolve lifecycle
      const saveAdminPin = await client.callTool({
        name: 'app_save_pins',
        arguments: {
          surfaceMode: 'conversation',
          conversationId: convMultiId,
          pagePath: adminPage,
          pins: [{
            id: 'mp-1',
            number: 1,
            text: '把保存按钮改为主绿色',
            selector: '#save-btn',
            tag: 'button',
            targetLabel: '按钮「保存」',
            elementText: '保存',
            status: 'open',
          }],
        },
      });
      assert.equal(saveAdminPin.structuredContent.conversationPins.length, 1);

      const savePosPin = await client.callTool({
        name: 'app_save_pins',
        arguments: {
          surfaceMode: 'conversation',
          conversationId: convMultiId,
          pagePath: posPage,
          pins: [{
            id: 'mp-2',
            number: 1,
            text: '加大桌号字体',
            selector: '.table-no',
            tag: 'div',
            targetLabel: '区块「A08」',
            elementText: 'A08',
            status: 'open',
          }],
        },
      });
      assert.equal(
        savePosPin.structuredContent.conversationPins.length,
        2,
        'conversationPins should aggregate pins across multiple pages in the same conversation',
      );
      const adminPageEntry = savePosPin.structuredContent.pages.find((p) => p.path === path.resolve(adminPage));
      const posPageEntry = savePosPin.structuredContent.pages.find((p) => p.path === path.resolve(posPage));
      assert.equal(adminPageEntry.pinCount, 1);
      assert.equal(posPageEntry.pinCount, 1);

      const fetchedPins = await client.callTool({
        name: 'get_design_pins',
        arguments: { conversationId: convMultiId },
      });
      assert.equal(fetchedPins.structuredContent.pins.length, 2);
      assert.equal(fetchedPins.structuredContent.pages.length, 2);
      const pinsText = fetchedPins.content[0].text;
      assert.ok(pinsText.includes('把保存按钮改为主绿色'), 'get_design_pins text should include admin pin');
      assert.ok(pinsText.includes('加大桌号字体'), 'get_design_pins text should include pos pin');
      assert.ok(pinsText.includes('#save-btn') && pinsText.includes('.table-no'), 'get_design_pins text should include selectors');

      // Mark open pins as sent (待验收) without deleting them
      const sentState = await client.callTool({
        name: 'app_update_conversation_pins',
        arguments: {
          surfaceMode: 'conversation',
          conversationId: convMultiId,
          action: 'mark_all_open_sent',
          pagePaths: [adminPage, posPage, h5Page],
        },
      });
      assert.equal(sentState.structuredContent.conversationPins.length, 2);
      assert.ok(
        sentState.structuredContent.conversationPins.every((p) => p.status === 'sent'),
        'mark_all_open_sent should transition all open pins to sent',
      );
      assert.equal(
        sentState.structuredContent.pages.find((p) => p.path === path.resolve(adminPage))?.sentPinCount,
        1,
      );

      // Reopen one sent pin with edited text
      const reopenedState = await client.callTool({
        name: 'app_update_conversation_pins',
        arguments: {
          surfaceMode: 'conversation',
          conversationId: convMultiId,
          action: 'reopen_one',
          pagePath: adminPage,
          pinId: 'mp-1',
          text: '把保存按钮改为主绿色并加宽',
        },
      });
      const mp1 = reopenedState.structuredContent.conversationPins.find((p) => p.id === 'mp-1');
      const mp2 = reopenedState.structuredContent.conversationPins.find((p) => p.id === 'mp-2');
      assert.equal(mp1.status, 'open');
      assert.equal(mp1.text, '把保存按钮改为主绿色并加宽');
      assert.equal(mp2.status, 'sent');

      // Resolve sent pins: removes mp-2 (sent) while keeping mp-1 (open)
      const resolvedSent = await client.callTool({
        name: 'app_update_conversation_pins',
        arguments: {
          surfaceMode: 'conversation',
          conversationId: convMultiId,
          action: 'resolve_sent',
          pagePaths: [adminPage, posPage, h5Page],
        },
      });
      assert.equal(resolvedSent.structuredContent.conversationPins.length, 1);
      assert.equal(resolvedSent.structuredContent.conversationPins[0].id, 'mp-1');

      // Delete remaining pin
      const afterDelete = await client.callTool({
        name: 'app_update_conversation_pins',
        arguments: {
          surfaceMode: 'conversation',
          conversationId: convMultiId,
          action: 'delete_one',
          pagePath: adminPage,
          pinId: 'mp-1',
        },
      });
      assert.equal(afterDelete.structuredContent.conversationPins.length, 0);

      const emptyPins = await client.callTool({
        name: 'get_design_pins',
        arguments: { conversationId: convMultiId },
      });
      assert.equal(emptyPins.structuredContent.pins.length, 0);

      // Tab close (hide) & restore lifecycle + pin safety + smart auto-unhide
      await client.callTool({
        name: 'app_save_pins',
        arguments: {
          surfaceMode: 'conversation',
          conversationId: convMultiId,
          pagePath: posPage,
          pins: [{
            id: 'hid-pin-1',
            number: 1,
            text: '隐藏页的待发批注',
            selector: '.table-no',
            status: 'open',
          }],
        },
      });
      // Switch active to posPage, then hide posPage -> should focus neighbor and exclude hidden page's pin from active pins
      await client.callTool({
        name: 'app_select_page',
        arguments: { surfaceMode: 'conversation', conversationId: convMultiId, pagePath: posPage },
      });
      const hidPos = await client.callTool({
        name: 'app_manage_tabs',
        arguments: { surfaceMode: 'conversation', conversationId: convMultiId, action: 'hide_one', pagePath: posPage },
      });
      assert.equal(hidPos.structuredContent.pages.length, 2, 'Hiding 1 of 3 pages should leave 2 visible tabs');
      assert.equal(hidPos.structuredContent.hiddenPages.length, 1);
      assert.equal(hidPos.structuredContent.hiddenPages[0].path, path.resolve(posPage));
      assert.notEqual(hidPos.structuredContent.activePagePath, path.resolve(posPage), 'Closing active tab should shift focus to neighbor');
      assert.equal(hidPos.structuredContent.conversationPins.length, 0, 'Hidden page pins must not enter active conversationPins');

      // Calling open_design_canvas on adminPage must NOT resurrect hidden posPage
      const reopenAdmin = await client.callTool({
        name: 'open_design_canvas',
        arguments: { workspaceDir: multiDir, pagePath: adminPage, conversationId: convMultiId },
      });
      assert.equal(reopenAdmin.structuredContent.hiddenPages.length, 1, 'Updating sibling page must keep hidden tab hidden');
      assert.ok(!reopenAdmin.structuredContent.pages.some((p) => p.path === path.resolve(posPage)));

      // Calling hide_others on adminPage hides h5Page too (only adminPage visible)
      const hidOthers = await client.callTool({
        name: 'app_manage_tabs',
        arguments: { surfaceMode: 'conversation', conversationId: convMultiId, action: 'hide_others', pagePath: adminPage },
      });
      assert.equal(hidOthers.structuredContent.pages.length, 1);
      assert.equal(hidOthers.structuredContent.pages[0].path, path.resolve(adminPage));
      assert.equal(hidOthers.structuredContent.hiddenPages.length, 2);

      // Explicitly calling open_design_canvas on hidden posPage auto-unhides posPage (while keeping h5Page hidden!)
      const autoUnhidePos = await client.callTool({
        name: 'open_design_canvas',
        arguments: { workspaceDir: multiDir, pagePath: posPage, conversationId: convMultiId },
      });
      assert.equal(autoUnhidePos.structuredContent.activePagePath, path.resolve(posPage));
      assert.equal(autoUnhidePos.structuredContent.pages.length, 2);
      assert.equal(autoUnhidePos.structuredContent.hiddenPages.length, 1);
      assert.equal(autoUnhidePos.structuredContent.hiddenPages[0].path, path.resolve(h5Page));
      assert.equal(autoUnhidePos.structuredContent.conversationPins.length, 1, 'Restoring posPage should preserve its saved pin');

      // restore_all restores all hidden tabs cleanly
      const restoredAll = await client.callTool({
        name: 'app_manage_tabs',
        arguments: { surfaceMode: 'conversation', conversationId: convMultiId, action: 'restore_all' },
      });
      assert.equal(restoredAll.structuredContent.pages.length, 3);
      assert.equal(restoredAll.structuredContent.hiddenPages.length, 0);

      // Hiding ALL tabs results in clean empty preview with all 3 in hiddenPages
      await client.callTool({
        name: 'app_manage_tabs',
        arguments: { surfaceMode: 'conversation', conversationId: convMultiId, action: 'hide_others', pagePath: adminPage },
      });
      const allHidden = await client.callTool({
        name: 'app_manage_tabs',
        arguments: { surfaceMode: 'conversation', conversationId: convMultiId, action: 'hide_one', pagePath: adminPage },
      });
      assert.equal(allHidden.structuredContent.pages.length, 0);
      assert.equal(allHidden.structuredContent.hiddenPages.length, 3);
      assert.equal(allHidden.structuredContent.previewKind, 'empty');

      // restore_one brings back h5Page and focuses it
      const restoredOne = await client.callTool({
        name: 'app_manage_tabs',
        arguments: { surfaceMode: 'conversation', conversationId: convMultiId, action: 'restore_one', pagePath: h5Page },
      });
      assert.equal(restoredOne.structuredContent.pages.length, 1);
      assert.equal(restoredOne.structuredContent.activePagePath, path.resolve(h5Page));
      assert.equal(restoredOne.structuredContent.hiddenPages.length, 2);

      // Model-facing open_design_canvas({ replacePages: true }) & manage_design_tabs on transcript-backed convAId
      // convAId has transcript artifacts: convAPage + subChildPage (rolled up), plus demoPage added earlier
      const listBefore = await client.callTool({
        name: 'manage_design_tabs',
        arguments: { conversationId: convAId, action: 'list' },
      });
      assert.ok(listBefore.structuredContent.visibleCount >= 2, 'convAId should initially have >=2 visible pages');

      // replacePages: true keeps ONLY convAPage, auto-hiding transcript-discovered subChildPage and extra pages
      const replacedA = await client.callTool({
        name: 'open_design_canvas',
        arguments: {
          workspaceDir: tmpProtoDir,
          pagePath: convAPage,
          pages: [{ path: convAPage, title: '对话A定稿' }],
          replacePages: true,
          conversationId: convAId,
        },
      });
      assert.equal(replacedA.structuredContent.pages.length, 1, 'replacePages: true should keep only specified page');
      assert.equal(replacedA.structuredContent.pages[0].path, path.resolve(convAPage));
      assert.ok(
        replacedA.structuredContent.hiddenPages.some((p) => p.path === path.resolve(subChildPage)),
        'Transcript-discovered subChildPage should be moved into hiddenPages',
      );

      // Subsequent normal open_design_canvas on convAPage must NOT resurrect hidden transcript pages
      const normalReopenA = await client.callTool({
        name: 'open_design_canvas',
        arguments: {
          workspaceDir: tmpProtoDir,
          pagePath: convAPage,
          conversationId: convAId,
        },
      });
      assert.equal(normalReopenA.structuredContent.pages.length, 1, 'Normal open must not resurrect previously hidden pages');
      assert.ok(normalReopenA.structuredContent.hiddenPages.some((p) => p.path === path.resolve(subChildPage)));

      // manage_design_tabs: restore_all -> keep_only -> hide
      const modelRestored = await client.callTool({
        name: 'manage_design_tabs',
        arguments: { conversationId: convAId, action: 'restore_all' },
      });
      assert.equal(modelRestored.structuredContent.hiddenCount, 0);
      assert.ok(modelRestored.structuredContent.visibleCount >= 2);

      const modelKeepOnly = await client.callTool({
        name: 'manage_design_tabs',
        arguments: { conversationId: convAId, action: 'keep_only', pagePaths: [subChildPage] },
      });
      assert.equal(modelKeepOnly.structuredContent.visibleCount, 1);
      assert.equal(modelKeepOnly.structuredContent.visiblePages[0].path, path.resolve(subChildPage));
      assert.equal(modelKeepOnly.structuredContent.activePagePath, path.resolve(subChildPage));
      assert.ok(
        modelKeepOnly.structuredContent.hiddenPages.some((p) => p.path === path.resolve(convAPage)),
        'keep_only should hide transcript-discovered convAPage',
      );

      const modelHide = await client.callTool({
        name: 'manage_design_tabs',
        arguments: { conversationId: convAId, action: 'hide', pagePaths: [subChildPage] },
      });
      assert.equal(modelHide.structuredContent.visibleCount, 0);
      assert.ok(modelHide.structuredContent.hiddenCount >= 2);

      // Remote spec URL parser & full local git-mirror sync / update detection / changelog / duplicate suppression test
      const p1 = parseGithubRepoInput('https://github.com/example-org/team-design-specs/tree/main/%E8%A7%84%E8%8C%83');
      assert.equal(p1.owner, 'example-org');
      assert.equal(p1.repo, 'team-design-specs');
      assert.equal(p1.branch, 'main');
      assert.equal(p1.subpath, '规范');

      const mockGitRepo = path.join(homeTmp, 'mock-remote-design-repo');
      fs.mkdirSync(path.join(mockGitRepo, '规范', '商家后台', 'kit'), { recursive: true });
      fs.mkdirSync(path.join(mockGitRepo, '规范', '扫码点餐', 'tools'), { recursive: true });
      fs.mkdirSync(path.join(mockGitRepo, '页面', '商品中心'), { recursive: true });
      fs.writeFileSync(
        path.join(mockGitRepo, '规范', '商家后台', '01-AI入口.md'),
        '# 商家后台设计规范\n设计尺寸：1440×900 出稿，1920×1080 和 1366×768 检查。\n',
      );
      fs.writeFileSync(
        path.join(mockGitRepo, '规范', '商家后台', '更新记录.md'),
        '# 更新记录\n\n- **2026-12-23 · v2.14 · 设计尺寸和商品中心**\n  - 1440×900 出稿，1920×1080 和 1366×768 检查\n- **2026-12-09 · v2.13 · 设备状态图**\n  - 新增设备状态图规范\n',
      );
      fs.writeFileSync(path.join(mockGitRepo, '规范', '商家后台', 'kit', 'check-tokens.js'), 'process.exit(0);\n');
      fs.writeFileSync(
        path.join(mockGitRepo, '规范', '扫码点餐', '01-AI入口.md'),
        '# 扫码点餐（H5）设计规范\n390×844 手机端\n',
      );
      fs.writeFileSync(
        path.join(mockGitRepo, '规范', '扫码点餐', '更新记录.md'),
        '# 更新记录\n\n- **2026-11-24 · v1.4 · 会员用券定稿**\n  - 购物车会员用券\n',
      );
      fs.writeFileSync(path.join(mockGitRepo, '规范', '扫码点餐', 'tools', 'check-tokens.js'), 'process.exit(0);\n');
      fs.writeFileSync(path.join(mockGitRepo, '页面', '商品中心', 'huge.html'), '<html><body>mock page</body></html>');

      execFileSync('git', ['-C', mockGitRepo, 'init', '-b', 'main'], { stdio: 'ignore' });
      execFileSync('git', ['-C', mockGitRepo, 'config', 'user.email', 'test@example.com'], { stdio: 'ignore' });
      execFileSync('git', ['-C', mockGitRepo, 'config', 'user.name', 'Tester'], { stdio: 'ignore' });
      execFileSync('git', ['-C', mockGitRepo, 'add', '.'], { stdio: 'ignore' });
      execFileSync('git', ['-C', mockGitRepo, 'commit', '-m', '商家后台规范更新到 v2.14'], { stdio: 'ignore' });

      const addRemoteRes = await client.callTool({
        name: 'app_add_remote_spec_source',
        arguments: { surfaceMode: 'global', repoUrl: mockGitRepo },
      });
      assert.ok(!addRemoteRes.isError, `Expected remote add success, got: ${JSON.stringify(addRemoteRes)}`);
      const scAfterAdd = addRemoteRes.structuredContent;
      assert.equal(scAfterAdd.remoteSpecSources.length, 1);
      assert.equal(scAfterAdd.remoteSpecSources[0].subpath, '规范', 'Should auto-detect 规范 subpath');
      assert.equal(scAfterAdd.remoteSpecSources[0].hasUpdate, false);
      assert.ok(
        !fs.existsSync(path.join(scAfterAdd.remoteSpecSources[0].cacheDir, '页面')),
        'Sparse checkout must NOT download 页面/ folder',
      );
      const remoteAdmin = scAfterAdd.specs.find((s) => s.sourceType === 'remote' && s.platformKind === 'pc');
      const remoteQr = scAfterAdd.specs.find((s) => s.sourceType === 'remote' && s.platformKind === 'mobile');
      assert.ok(remoteAdmin && remoteQr, 'Should discover remote PC and Mobile specs');
      assert.equal(remoteAdmin.specVersion, 'v2.14');
      assert.deepEqual(
        remoteAdmin.viewports.map((v) => v.id),
        ['fit', 'pc-1440', 'pc-1920', 'pc-1366'],
        'v2.14 admin spec should expose 1440/1920/1366 viewports automatically',
      );
      assert.equal(remoteQr.specVersion, 'v1.4');
      assert.equal(remoteQr.hasCheckTokens, true, 'tools/check-tokens.js should be detected for H5 spec');
      assert.ok(
        scAfterAdd.suppressedLocalSpecs.length >= 2,
        'Duplicate local admin & QR specs should be auto-suppressed when remote specs are active',
      );

      // Changelog modal tool returns structured versions
      const clRes = await client.callTool({
        name: 'app_get_spec_changelog',
        arguments: { specId: remoteAdmin.id },
      });
      assert.equal(clRes.structuredContent.specVersion, 'v2.14');
      assert.equal(clRes.structuredContent.changelog.length, 2);

      // Commit touching ONLY 页面/ must NOT trigger spec update banner
      fs.writeFileSync(path.join(mockGitRepo, '页面', '商品中心', 'huge.html'), '<html><body>v2 page</body></html>');
      execFileSync('git', ['-C', mockGitRepo, 'add', '.'], { stdio: 'ignore' });
      execFileSync('git', ['-C', mockGitRepo, 'commit', '-m', '仅更新页面设计稿'], { stdio: 'ignore' });
      const checkNoChange = await client.callTool({
        name: 'app_check_remote_specs',
        arguments: { surfaceMode: 'global' },
      });
      assert.equal(checkNoChange.structuredContent.hasRemoteSpecUpdates, false, 'Non-spec commit must not trigger update alert');

      // Commit touching 规范/ MUST trigger Figma-style update notification
      fs.writeFileSync(
        path.join(mockGitRepo, '规范', '商家后台', '更新记录.md'),
        '# 更新记录\n\n- **2026-12-24 · v2.15 · 筛选栏规范**\n  - 统一高级筛选抽屉\n- **2026-12-23 · v2.14 · 设计尺寸和商品中心**\n  - 1440×900 出稿\n',
      );
      execFileSync('git', ['-C', mockGitRepo, 'add', '.'], { stdio: 'ignore' });
      execFileSync('git', ['-C', mockGitRepo, 'commit', '-m', '商家后台规范更新到 v2.15：筛选栏规范'], { stdio: 'ignore' });
      const checkHasChange = await client.callTool({
        name: 'app_check_remote_specs',
        arguments: { surfaceMode: 'global' },
      });
      assert.equal(checkHasChange.structuredContent.hasRemoteSpecUpdates, true, 'Spec commit should set hasRemoteSpecUpdates=true');
      assert.ok(checkHasChange.structuredContent.remoteSpecSources[0].latestRemoteMessage.includes('v2.15'));

      // One-click sync pulls v2.15 and reports upgrade diff
      const syncedRes = await client.callTool({
        name: 'app_sync_remote_spec',
        arguments: { surfaceMode: 'global', sourceId: scAfterAdd.remoteSpecSources[0].id },
      });
      assert.equal(syncedRes.structuredContent.hasRemoteSpecUpdates, false);
      const upgradedAdmin = syncedRes.structuredContent.specs.find((s) => s.id === remoteAdmin.id);
      assert.equal(upgradedAdmin.specVersion, 'v2.15');
      assert.ok(
        syncedRes.structuredContent.syncSummary.upgraded.some((u) => u.from === 'v2.14' && u.to === 'v2.15'),
        'Sync summary should report v2.14 -> v2.15 upgrade',
      );

      // Toggle suppressDuplicateLocal off -> local duplicates reappear cleanly
      const prefRes = await client.callTool({
        name: 'app_set_spec_preferences',
        arguments: { surfaceMode: 'global', suppressDuplicateLocal: false },
      });
      assert.equal(prefRes.structuredContent.suppressedLocalSpecs.length, 0);

      // Remove remote subscription -> cleans up cache
      const cachedDirPath = scAfterAdd.remoteSpecSources[0].cacheDir;
      const rmRemoteRes = await client.callTool({
        name: 'app_remove_remote_spec_source',
        arguments: { surfaceMode: 'global', sourceId: scAfterAdd.remoteSpecSources[0].id },
      });
      assert.equal(rmRemoteRes.structuredContent.remoteSpecSources.length, 0);
      assert.equal(fs.existsSync(cachedDirPath), false, 'Removing remote source should delete its cache folder');
    } finally {
      fs.rmSync(homeTmp, { recursive: true, force: true });
    }
  } finally {
    await client.close();
    fs.rmSync(tmpData, { recursive: true, force: true });
    fs.rmSync(tmpAppData, { recursive: true, force: true });
    fs.rmSync(tmpProtoDir, { recursive: true, force: true });
  }
  console.log('✓ MCP stdio server integration test passed');
}

async function testPluginAutoUpdate() {
  assert.ok(compareSemver('1.4.1', '1.4.0') > 0);
  assert.ok(compareSemver('2.0.0', '1.9.9') > 0);
  assert.equal(compareSemver('v1.4.0', '1.4.0'), 0);

  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-selfupd-'));
  const fakePluginRoot = path.join(sandbox, 'plugins', 'design-studio');
  const fakeDataDir = path.join(sandbox, 'data');
  const releaseDir = path.join(sandbox, 'releases');
  fs.mkdirSync(path.join(fakePluginRoot, 'server'), { recursive: true });
  fs.mkdirSync(path.join(fakePluginRoot, 'ui', 'dist'), { recursive: true });
  fs.mkdirSync(fakeDataDir, { recursive: true });
  fs.mkdirSync(releaseDir, { recursive: true });

  // Seed v1.4.0 fake installed plugin
  fs.writeFileSync(path.join(fakePluginRoot, 'plugin.json'), JSON.stringify({ name: 'design-studio', version: '1.4.0' }));
  fs.writeFileSync(path.join(fakePluginRoot, 'mcp_config.json'), '{}');
  fs.writeFileSync(path.join(fakePluginRoot, 'releases.json'), JSON.stringify({ version: '1.4.0', releases: [] }));
  fs.writeFileSync(path.join(fakePluginRoot, 'server', 'index.mjs'), 'console.log("v1.4.0");\n');
  fs.writeFileSync(path.join(fakePluginRoot, 'ui', 'dist', 'app.html'), '<html>v1.4.0</html>');

  // Build v1.4.1 update zip (padding to > 1024 bytes to satisfy size check)
  const pkgStage = path.join(sandbox, 'pkg-stage', 'design-studio');
  fs.mkdirSync(path.join(pkgStage, 'server'), { recursive: true });
  fs.mkdirSync(path.join(pkgStage, 'ui', 'dist'), { recursive: true });
  fs.writeFileSync(path.join(pkgStage, 'plugin.json'), JSON.stringify({ name: 'design-studio', version: '1.4.1' }));
  fs.writeFileSync(path.join(pkgStage, 'mcp_config.json'), '{}');
  fs.writeFileSync(path.join(pkgStage, 'releases.json'), JSON.stringify({ version: '1.4.1', releases: [] }));
  fs.writeFileSync(path.join(pkgStage, 'server', 'index.mjs'), `// ${'x'.repeat(2048)}\nconsole.log("v1.4.1");\n`);
  fs.writeFileSync(path.join(pkgStage, 'ui', 'dist', 'app.html'), `<html>${'y'.repeat(2048)}v1.4.1</html>`);

  const zipPath = path.join(releaseDir, 'design-studio-v1.4.1.zip');
  execFileSync('zip', ['-rq', zipPath, 'design-studio'], { cwd: path.join(sandbox, 'pkg-stage') });
  const goodSha = crypto.createHash('sha256').update(fs.readFileSync(zipPath)).digest('hex');

  const feedPath = path.join(releaseDir, 'latest.json');
  const writeFeed = (sha) => {
    fs.writeFileSync(feedPath, JSON.stringify({
      version: '1.4.1',
      releaseDate: '2026-12-24',
      title: 'v1.4.1 体验优化',
      notes: '修复若干小问题',
      downloadUrl: `file://${zipPath}`,
      sha256: sha,
    }));
  };

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      path.join(PLUGIN_ROOT, 'server', 'index.mjs'),
      `--data-dir=${fakeDataDir}`,
      `--plugin-root=${fakePluginRoot}`,
      `--update-feed-url=file://${feedPath}`,
    ],
  });
  const client = new Client({ name: 'selftest-updater', version: '1.0.0' }, { capabilities: {} });
  await client.connect(transport);
  try {
    // 1. Corrupted SHA-256 MUST be rejected and keep v1.4.0 intact
    writeFeed('0'.repeat(64));
    const badCheck = await client.callTool({
      name: 'app_check_plugin_update',
      arguments: { surfaceMode: 'global', silent: false, autoInstall: true },
    });
    assert.equal(badCheck.structuredContent.pluginUpdateCheck.autoInstalled, false);
    assert.ok(badCheck.structuredContent.pluginUpdateCheck.error.includes('完整性校验'));
    assert.equal(JSON.parse(fs.readFileSync(path.join(fakePluginRoot, 'plugin.json'), 'utf8')).version, '1.4.0');

    // 2. With autoUpdateEnabled=false, valid v1.4.1 is detected as 'available' without auto-installing
    writeFeed(goodSha);
    await client.callTool({
      name: 'app_set_auto_update',
      arguments: { surfaceMode: 'global', enabled: false },
    });
    const manualCheck = await client.callTool({
      name: 'app_check_plugin_update',
      arguments: { surfaceMode: 'global', silent: false, autoInstall: true },
    });
    assert.equal(manualCheck.structuredContent.pluginUpdateCheck.autoInstalled, false);
    assert.equal(manualCheck.structuredContent.pluginUpdate.status, 'available');
    assert.equal(manualCheck.structuredContent.pluginUpdate.latestVersion, '1.4.1');
    assert.equal(JSON.parse(fs.readFileSync(path.join(fakePluginRoot, 'plugin.json'), 'utf8')).version, '1.4.0');

    // 3. Re-enable default silent auto-update -> silently downloads, verifies SHA-256, and swaps to v1.4.1
    await client.callTool({
      name: 'app_set_auto_update',
      arguments: { surfaceMode: 'global', enabled: true },
    });
    const autoRes = await client.callTool({
      name: 'app_check_plugin_update',
      arguments: { surfaceMode: 'global', silent: true, autoInstall: true },
    });
    assert.equal(autoRes.structuredContent.pluginUpdateCheck.autoInstalled, true);
    assert.equal(autoRes.structuredContent.pluginUpdate.status, 'applied');
    assert.equal(autoRes.structuredContent.pluginUpdate.appliedVersion, '1.4.1');
    assert.equal(JSON.parse(fs.readFileSync(path.join(fakePluginRoot, 'plugin.json'), 'utf8')).version, '1.4.1');
    assert.ok(fs.readFileSync(path.join(fakePluginRoot, 'ui', 'dist', 'app.html'), 'utf8').includes('v1.4.1'));

    // 4. Dismiss notice clears applied banner cleanly
    const dismissed = await client.callTool({
      name: 'app_dismiss_plugin_update_notice',
      arguments: { surfaceMode: 'global' },
    });
    assert.equal(dismissed.structuredContent.pluginUpdate.status, 'idle');
  } finally {
    await client.close();
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
  console.log('✓ Plugin silent auto-update & SHA-256 protection test passed');
}

async function testCodexStandaloneHost(mockSpecRoot) {
  const { installForCodex } = await import('../scripts/install-codex.mjs');
  const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'ds-codex-host-'));
  const fakeDataDir = path.join(sandbox, 'data');
  const projectDir = path.join(sandbox, 'my-codex-proto');
  fs.mkdirSync(projectDir, { recursive: true });
  const pageA = path.join(projectDir, 'admin-home.html');
  const pageB = path.join(projectDir, 'mobile-order.html');
  fs.writeFileSync(pageA, '<!doctype html><html><head><title>后台首页</title></head><body><button id="save">保存</button></body></html>');
  fs.writeFileSync(pageB, '<!doctype html><html><head><title>手机点单</title></head><body><h1>扫码点餐</h1></body></html>');

  // Seed mock global spec root in fakeDataDir so Codex server sees specs cleanly
  fs.mkdirSync(fakeDataDir, { recursive: true });
  fs.writeFileSync(path.join(fakeDataDir, 'state.json'), JSON.stringify({
    globalSpecRoots: [mockSpecRoot],
    remoteSpecSources: [],
    suppressDuplicateLocal: true,
    autoUpdateEnabled: true,
  }));

  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [
      path.join(PLUGIN_ROOT, 'server', 'index.mjs'),
      `--data-dir=${fakeDataDir}`,
      '--host=codex',
      '--no-open-browser',
    ],
  });
  const client = new Client({ name: 'selftest-codex', version: '1.0.0' }, { capabilities: {} });
  await client.connect(transport);

  try {
    // 1. open_design_canvas creates isolated codex:* project scope & exposes standalone browser URL
    const opened = await client.callTool({
      name: 'open_design_canvas',
      arguments: {
        workspaceDir: projectDir,
        pagePath: pageA,
        pages: [
          { path: pageA, title: '后台首页' },
          { path: pageB, title: '手机点单' },
        ],
      },
    });
    const snap = opened.structuredContent;
    assert.equal(snap.hostMode, 'codex');
    assert.ok(snap.activeConversationId.startsWith('codex:'), 'Codex scope must be isolated with codex: prefix');
    assert.equal(snap.pages.length, 2);
    assert.ok(snap.canvasUrl && snap.canvasUrl.endsWith('/__ds__/app'), 'Must return standalone canvasUrl');
    assert.ok(opened.content[0].text.includes(snap.canvasUrl), 'Tool text response should surface canvasUrl');

    // 2. Fetch standalone HTML at /__ds__/app and extract per-process CSRF token
    const appResp = await fetch(snap.canvasUrl);
    assert.equal(appResp.status, 200);
    const appHtml = await appResp.text();
    assert.ok(appHtml.includes('window.__DS_STANDALONE__'), 'Standalone HTML must inject boot payload');
    const tokenMatch = appHtml.match(/"token":"([a-f0-9]+)"/);
    assert.ok(tokenMatch && tokenMatch[1].length >= 16, 'Must inject session token');
    const token = tokenMatch[1];

    // 3. POST /__ds__/tool rejects missing or invalid token with 403
    const toolEndpoint = `${snap.previewOrigin}/__ds__/tool`;
    const noTokenResp = await fetch(toolEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'app_get_state', arguments: {} }),
    });
    assert.equal(noTokenResp.status, 403, 'Must reject missing X-DS-Token');

    // 4. Rejects non-app_* tool calls over HTTP bridge
    const forbiddenToolResp = await fetch(toolEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-DS-Token': token },
      body: JSON.stringify({ name: 'open_design_canvas', arguments: {} }),
    });
    const forbiddenToolJson = await forbiddenToolResp.json();
    assert.equal(forbiddenToolJson.isError, true, 'HTTP bridge must restrict to app_* tools only');

    // 5. Valid standalone browser tool calls: save pin -> mark sent -> Codex reads via get_design_pins!
    const savePinResp = await fetch(toolEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-DS-Token': token },
      body: JSON.stringify({
        name: 'app_save_pins',
        arguments: {
          surfaceMode: 'conversation',
          pagePath: pageA,
          pins: [{
            id: 'codex-pin-1',
            number: 1,
            selector: '#save',
            tag: 'button',
            targetLabel: '按钮「保存」',
            elementText: '保存',
            outerHtmlSnippet: '<button id="save">保存</button>',
            text: '改成「保存并发布」',
            relX: 0.5,
            relY: 0.5,
            elRatioX: 0.5,
            elRatioY: 0.5,
            status: 'open',
          }],
        },
      }),
    });
    const savePinJson = await savePinResp.json();
    assert.equal(savePinJson.structuredContent.pins.length, 1);

    const markSentResp = await fetch(toolEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-DS-Token': token },
      body: JSON.stringify({
        name: 'app_update_conversation_pins',
        arguments: {
          surfaceMode: 'conversation',
          action: 'mark_all_open_sent',
          pagePaths: [pageA, pageB],
        },
      }),
    });
    const markSentJson = await markSentResp.json();
    assert.equal(markSentJson.structuredContent.pins[0].status, 'sent');

    // Model calls get_design_pins -> gets the exact pin saved from browser canvas
    const modelPins = await client.callTool({
      name: 'get_design_pins',
      arguments: {},
    });
    assert.equal(modelPins.structuredContent.pins.length, 1);
    assert.equal(modelPins.structuredContent.pins[0].text, '改成「保存并发布」');
    assert.ok(modelPins.content[0].text.includes('#save'));

    // 6. Global lobby lists Codex project cleanly
    const lobbyResp = await fetch(toolEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-DS-Token': token },
      body: JSON.stringify({
        name: 'app_get_state',
        arguments: { surfaceMode: 'global' },
      }),
    });
    const lobbyJson = await lobbyResp.json();
    assert.equal(lobbyJson.structuredContent.conversations.length, 1);
    assert.equal(lobbyJson.structuredContent.conversations[0].title, 'my-codex-proto');

    // 7. Test Codex installer script against an isolated temp codexHome
    const fakeCodexHome = path.join(sandbox, 'codex-home');
    fs.mkdirSync(fakeCodexHome, { recursive: true });
    const sampleToml = 'model = "test-model"\n\n[features]\nmemories = true\n\n[mcp_servers.other]\ncommand = "/bin/echo"\n';
    fs.writeFileSync(path.join(fakeCodexHome, 'config.toml'), sampleToml, 'utf8');

    const inst1 = installForCodex({
      sourceRoot: PLUGIN_ROOT,
      codexHome: fakeCodexHome,
      targetDir: path.join(sandbox, 'fake-target'),
    });
    assert.equal(inst1.ok, true);
    const tomlAfter = fs.readFileSync(path.join(fakeCodexHome, 'config.toml'), 'utf8');
    assert.ok(tomlAfter.includes('model = "test-model"'), 'Must preserve existing top-level keys');
    assert.ok(tomlAfter.includes('[mcp_servers.other]'), 'Must preserve other MCP servers');
    assert.ok(tomlAfter.includes('[mcp_servers.design_studio]'), 'Must register design_studio MCP');
    assert.ok(tomlAfter.includes('--host=codex'), 'Must pass --host=codex flag');
    assert.ok(fs.existsSync(path.join(fakeCodexHome, 'config.toml.bak-design-studio')), 'Must write backup before modifying');
    assert.ok(fs.existsSync(path.join(fakeCodexHome, 'skills', 'design-studio', 'SKILL.md')), 'Must install Codex SKILL.md');

    // Idempotent uninstall restores clean config without touching other sections
    installForCodex({ codexHome: fakeCodexHome, uninstall: true });
    const tomlAfterUninstall = fs.readFileSync(path.join(fakeCodexHome, 'config.toml'), 'utf8');
    assert.ok(!tomlAfterUninstall.includes('[mcp_servers.design_studio]'));
    assert.ok(tomlAfterUninstall.includes('[mcp_servers.other]'));
  } finally {
    await client.close();
    fs.rmSync(sandbox, { recursive: true, force: true });
  }
  console.log('✓ Codex standalone browser host, CSRF guard, pin loop & installer test passed');
}

async function main() {
  const mockSpecRoot = createMockGlobalSpecRoot();
  try {
    await testSpecDiscovery(mockSpecRoot);
    await testTokenCheck(mockSpecRoot);
    await testPreviewHttp(mockSpecRoot);
    await testMcpServerStdio(mockSpecRoot);
    await testPluginAutoUpdate();
    await testCodexStandaloneHost(mockSpecRoot);
    console.log('ALL SELFTESTS PASSED');
  } finally {
    fs.rmSync(mockSpecRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
