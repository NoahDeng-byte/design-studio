# Design Studio · Agent 自动安装与升级指南

本文件专供 **Antigravity (AGY) Agent** 或 **OpenAI Codex Agent** 阅读，用于帮用户安全、无痛地安装或升级 **Design Studio**（支持从公开 GitHub Releases 安装或从本地压缩包安装）。

---

## 先判断当前宿主环境

- 如果你正在 **Antigravity** 中运行 → 按下方 **「A. Antigravity 安装步骤」** 执行；
- 如果你正在 **Codex（桌面端或命令行）** 中运行 → 按下方 **「B. Codex 安装步骤」** 执行。

---

## 安装前必读原则

1. **无需 `npm install` 或重新构建**：GitHub Release 附件 `design-studio-v*.zip` 已预置全部纯 JS 运行依赖（`node_modules`）和已构建的前端界面（`ui/dist/app.html`），解压即可直接运行。
   - 若直接克隆源码仓库而非下载 Release ZIP，才需要先执行 `npm ci --omit=dev`（若缺少 `ui/dist/app.html`，则先 `npm install && npm run build:ui`）。
2. **保护用户已有数据**：
   - **Antigravity**：严禁修改 `~/.gemini/config/config.json`，严禁删除 `~/.gemini/config/plugin-data/design-studio/`；
   - **Codex**：仅通过内置的 `scripts/install-codex.mjs` 安全备份并写入 `[mcp_servers.design_studio]` 与 `~/.codex/skills/design-studio/SKILL.md`，绝不覆盖用户其他 Codex 配置或登录凭据；
   - 严禁删除用户的其他插件、聊天记录或账号设置；不要强制退出客户端。
3. **只读规范原则**：设计规范文件夹安装后仅作为只读资料库使用，严禁修改规范目录里的内容。

---

## A. Antigravity 安装步骤

### 第 1 步：检查基础环境
- 运行 `node -v` 确认本机已安装 Node.js（建议 `>= 20.0`，`>= 22.13` 可获得最完整体验）。
- 若本机未安装 `node`，友好提示用户先安装 Node.js（LTS 版）后再继续。

### 第 2 步：获取发行包并安装到全局插件目录
- 目标目录：
  - macOS / Linux：`~/.gemini/config/plugins/design-studio`
  - Windows：`%USERPROFILE%\.gemini\config\plugins\design-studio`
- **从 GitHub Releases 安装（推荐）**：
  - 查询 `https://api.github.com/repos/NoahDeng-byte/design-studio/releases/latest`，下载其中的 `design-studio-v*.zip`（以及可选的 `checksums.json` 校验 SHA-256），解压到临时目录得到 `design-studio/`。
- **从本地压缩包安装**：
  - 将用户提供的 `design-studio-v*.zip` 解压到临时目录得到 `design-studio/`。
- 将解压后的 `design-studio/` 完整安装（或覆盖替换）到目标目录，绝不触碰 `~/.gemini/config/plugin-data/design-studio/`。
- 核对目标目录内关键文件存在：`plugin.json`、`mcp_config.json`、`server/index.mjs`、`ui/dist/app.html`、`skills/design-studio/SKILL.md`、`rules/AGENTS.md`、`node_modules/`。

### 第 3 步：可选——配置设计规范
- 如果用户同时提供了本地设计规范压缩包或文件夹，复制到 `~/Documents/设计规范`（不清空原有其他规范子目录）。
- 否则安装完成后，可引导用户在 Design Studio 左侧 **「设计规范 → + 添加规范源」** 中粘贴团队的 GitHub 设计规范仓库链接即可在线订阅并保持自动保鲜。

### 第 4 步：刷新插件并验证
- 如果当前处于 Antigravity 终端环境且 `ANTIGRAVITY_CSRF_TOKEN` 可用，执行一次刷新：
  ```bash
  curl -sf -H "Content-Type: application/json" \
    -H "x-codeium-csrf-token: ${ANTIGRAVITY_CSRF_TOKEN}" \
    -d '{"serverName": "design-studio_canvas"}' \
    "http://${ANTIGRAVITY_LS_ADDRESS:-localhost:5387}/exa.language_server_pb.LanguageServerService/RefreshMcpServers"
  ```
- 后续版本升级不需要再手动操作：插件默认已开启后台静默自动更新，打开 Design Studio 即可自动检测并平滑更新到最新正式版。

---

## B. Codex（桌面端 / 命令行）安装步骤

### 第 1 步：检查 Node.js
- 运行 `node -v` 确认已安装 Node.js（建议 `>= 20.0`）。

### 第 2 步：下载并解压最新正式版
- 从 `https://api.github.com/repos/NoahDeng-byte/design-studio/releases/latest` 下载 `design-studio-v*.zip` 并解压到临时目录得到 `design-studio/`（若本机已安装 Antigravity 版 `~/.gemini/config/plugins/design-studio`，也可直接复用该目录）。

### 第 3 步：运行内置 Codex 一键安装器
在解压后的 `design-studio/` 目录中执行：
```bash
node scripts/install-codex.mjs
```
该脚本会自动完成以下全部工作（安全幂等，且会先自动备份 `~/.codex/config.toml`）：
1. 将插件运行文件安装到 `~/.codex/design-studio`（若在已有 Antigravity 安装目录内运行，则自动共享同一套目录与自动更新）；
2. 在 `~/.codex/config.toml` 中写入 `[mcp_servers.design_studio]`（自动填入本机绝对 `node` 路径与 `--host=codex` 参数）；
3. 将 Design Studio 规范工作流安装到 `~/.codex/skills/design-studio/SKILL.md`。

### 第 4 步：提示用户重开一次对话即可生效
- 告知用户：重启 Codex（或新开一条对话）后，Design Studio 就会自动生效；
- 以后在 Codex 里让 AI 按设计规范画原型，画完会自动弹出独立的本地浏览器画布（可切多端画幅、做自动体检、点「工作台」订阅团队在线规范库、直接在画面上打钉子并一键复制修改指令回 Codex）。

---

## 最后一步：用大白话向用户汇报结果
请用简洁、非技术化的中文告诉用户：
1. **安装/升级成功**，以及当前版本号（从 `plugin.json` 读取）；
2. **后续已自动开启静默更新**，团队发布新版时打开画布即可自动升级；
3. **如何开始使用**（针对当前宿主 Antigravity 或 Codex 给出清晰的两步上手提示）。
