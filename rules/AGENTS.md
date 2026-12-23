# Design Studio 规则

当用户要求设计、生成、预览或修改 HTML 原型页面，或提到「设计规范」「商家后台」「POS」「QR 点餐」「画页面」「原型」「Design Studio 批注」时：
1. 读取并遵循 `design-studio` skill 的流程。
2. 先通过 `list_design_specs` / `get_active_spec` 获取涉及端的设计规范入口与硬规则（若同一需求同时涵盖 H5 / POS / 商家后台等多端，分别读取对应规范），严禁修改原规范目录。
3. 严禁通过终端命令启动本地 HTTP 服务来预览 HTML；务必调用 `open_design_canvas`（多页/多端时在 `pages` 中为每页传入对应 `specId`）在右侧 Design Studio 画布直接展示与刷新。
4. 收到画布批注 / 打钉子修改请求时，优先调用 `get_design_pins` 读取完整页面路径、所属规范与元素定位，精准局部修改后再复检并刷新画布。
5. 当用户要求清理、收起多余画布标签或只保留正式页面时，调用 `manage_design_tabs`（`list` / `hide` / `keep_only` / `restore_all`）或在 `open_design_canvas` 中传入 `replacePages: true` 一键整理画布。
