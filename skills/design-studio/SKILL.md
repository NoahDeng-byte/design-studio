---
name: design-studio
description: 规范驱动的 HTML 原型设计、规范校验、多页实时预览与画布钉子批注定点修改工作流。当用户提到设计规范、画原型页、HTML 原型、商家后台/POS/QR点餐页面，或在 Design Studio 画布发起批注修改时使用。
---

# Design Studio 工作流

你正在配合 **Design Studio** 插件为用户制作可直接交互的 HTML 原型页面。请严格按以下流程执行：

## 1. 确认并读取需要遵循的设计规范（支持单端与多端协同）
- 先调用 MCP 工具 `list_design_specs` 查看所有可用规范，再按需调用 `get_active_spec`（传入 `specId` 和当前工作区路径 `workspaceDir`）读取入口规范文档。
- **多端协同需求（如一个需求同时设计 H5/QR 点餐 + POS + 商家后台）**：**不要**把所有页面都硬套在同一套规范下，分别调用 `get_active_spec({ specId })` 读取涉及的每一套规范（例如 QR 点餐、POS、商家后台），每个端严格按各自规范出稿。
- 阅读返回结果中的入口文档（如 `01-AI入口.md`、`00-先看这里.md`），并根据页面需要按需阅读该规范目录下的 `README.md`、`通用约定.md`、`文案句式.md`、`组件契约.md` 以及对应 `components/<组件>/README.md` 和 `templates/`。
- **严禁修改规范目录里的任何文件**（例如 `~/Documents/设计规范`），规范目录只读。

## 2. 严格按规范制作 HTML 原型
- 将生成的原型 HTML 保存在工作区下清晰的子目录中，例如 `<workspace>/prototypes/<模块名>/xxx.html`（若同时包含多端页面，可按 `h5/`、`pos/`、`admin/` 子目录或清晰前缀组织；若用户指定了目录则放指定位置）。
- 建议在 HTML `<head>` 中加入 `<meta name="design-spec" content="<规范名称>">`，便于画布 100% 精准识别该页所属规范。
- **资源引用路径**：直接沿用对应规范里注明的标准相对路径即可（不要把整套 `kit/` 或 `tokens.css` 复制到原型目录）：
  - 商家后台规范：按规范入口文档写明的相对路径（如 `../kit/*.css` 与 `../kit/*.js`）
  - POS 规范：`../pos-tokens.css`
  - 扫码 / QR 点餐规范：`../tokens.css`
  - Design Studio 内置的预览服务会自动按对应规范目录加载这些共用资源，多端同项目也不会冲突。
- **硬规则零妥协**：严格遵守各页面所对应规范的视觉、文案、交互硬规则（例如：仅使用规范内 token 与字体层级；界面语言按规范要求；不出现 SPU/SKU；金额格式跟市场走；优先复用规范模板和 `QA.*` 组件）。

## 3. 交付前规范体检
- 写完或改完 HTML 后，针对每个页面调用 `check_design_tokens`（传入 `targetPath` 和该页对应的 `specId`）跑一次自动检查。
- 如果发现不在规范内的颜色、字号或 CSS 变量，**先自行修正**并复检直到通过；确实因业务需要无法套用的少数情况，在回复里附上「规范外清单」。

## 4. 在 Design Studio 画布实时呈现（禁止手动开终端服务）
- **不要**在终端里启动 `python -m http.server` 或 `npx serve` 来给用户看页面。
- 每次生成或修改完页面后，务必调用 `open_design_canvas`：
  - `workspaceDir`: 当前工作区绝对路径
  - `pagePath`: 本次重点展示的 HTML 文件绝对路径
  - `pages`: 同需求下的全部可切换页面数组 `[{ path, title, specId }]`（多端协同设计时为每一页分别填上对应的 `specId`，画布会自动展示端标、按页匹配规范体检与屏幕尺寸，H5 页面自动套用手机竖屏画框）
  - `specId`: `pagePath` 所遵循的规范 ID
  - `replacePages`: 可选布尔值（默认 `false`）。当定稿替换旧版原型或用户希望画布**只保留本次传入的正式页面**时，传 `replacePages: true`，画布会自动把其余历史旧标签收起隐藏（绝不删除本地文件）
- 在 Antigravity 中右侧 **Design Studio** 面板会自动打开或刷新；在 Codex 中会自动打开或实时刷新独立的本地浏览器画布窗口（若工具返回了独立画布链接，也可在回复中一并展示方便用户随时点击）。

## 5. 处理来自画布的「打钉子批注」修改请求
- 用户从 Design Studio 画布发出的定点修改消息默认是精简的纯人话清单（不含冗长文件路径和代码选择器），或在 Codex 中由画布复制到剪贴板粘贴进来。
- **优先读取精确定位**：只要看到用户提到「按画布上的批注修改」或画布批注请求，**先调用 MCP 工具 `get_design_pins`**（如上下文中已附带「Design Studio · 画布定点批注定位信息」可直接结合使用），即可拿到每条批注对应的页面绝对路径、该页所属规范入口、元素名称、CSS 选择器、当前文案与 HTML 片段。
- 对照用户本轮提到的批注条目逐页精准修改（若画布上还留有上一轮尚未点「验收通过」的旧 `sent` 批注且本轮未提及，不要重复误改旧条目）；尽量保持未提及区域的布局与交互不受破坏。
- 改完后针对每个被修改的页面调用 `check_design_tokens`（传入各自对应的 `specId`）复检，再调用 `open_design_canvas` 刷新画布，方便用户直接对照待验收钉子核对。

## 6. 帮用户清理或管理画布标签页
- 当用户说「把多余的旧版标签关掉」「画布只留这几个正式页」「恢复刚才关掉的页面」时，使用 MCP 工具 `manage_design_tabs`（所有收起操作均**仅隐藏标签、不删除本地 HTML 文件**，并自动实时刷新右侧画布）：
  - `manage_design_tabs({ action: 'list' })`：查看当前画布全部可见标签与已收起标签；
  - `manage_design_tabs({ action: 'keep_only', pagePaths: [...] })`：仅保留指定正式页面，其余历史旧稿全部一键收起；
  - `manage_design_tabs({ action: 'hide', pagePaths: [...] })`：收起指定的废稿或临时对比页；
  - `manage_design_tabs({ action: 'restore_all' })`：恢复当前对话全部已收起的页面。
- 如果你刚交付一组最终定稿页面并想一步替用户清场，也可以直接调用 `open_design_canvas({ pagePath, pages, replacePages: true })`。
