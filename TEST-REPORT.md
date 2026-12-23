# Relay Desktop 1.1.0 验收记录

Windows x64，Node.js 26.13.1，Git for Windows。测试使用独立数据目录。请勿对个人工作区运行自动化写入测试。

| 检查 | 方式和范围 |
| --- | --- |
| 生产构建 | npm run build，TypeScript 和 Vite 通过 |
| 单元与集成 | npm test，32 项通过。覆盖会话、协作调度、超时、审批范围、任务切换、Git 拦截、写回与本地提交 |
| 审批界面 | node tests/approval-ui.mjs，真实页面、服务、审批接口及模拟智能体。一次点击放行，未触发二次浏览器确认。同任务后续请求留在右侧，批量处理和本任务全权限切换通过，下一任务恢复审批 |
| 文件变更 | node tests/workspace-ui.mjs，临时仓库、预置待验收文件。覆盖跨对话写回、差异查看、草稿保留和本地提交 |
| Windows 主窗口 | Relay.exe --smoke，独立端口启动服务及 WebView2，检查五个模式和消息输入框。此命令关闭测试窗口后保留后台，测试结束时需退出独立服务 |

以上测试不代表第三方 CLI 允许所有操作。已经运行的 CLI 仍受它启动时的沙箱限制。真实 CLI 的额度、审核和权限取决于当前登录、订阅和版本。浏览器测试需要安装 Playwright Chromium。

## 复测

在新的 Windows 项目目录运行 npm ci 和 npm run build，再运行 npm test、node tests/approval-ui.mjs 和 node tests/workspace-ui.mjs。桌面构建见 README。tests/browser.mjs、tests/harness.mjs 包含真实模型请求，需提前确认服务、账户和用量。
