# Relay Desktop 1.5.0 长任务与并行调度实测

2026-12-28，Windows x64，Node.js 26.13.1。使用独立数据目录、临时 Git 仓库、已有 CLI 账号和本机 Ollama。测试期间没有写回个人项目，也没有新增付费 API。真实调用和模拟故障分开记录。

## 真实开发任务

在空仓库开发零依赖 Node.js 工单统计程序。Codex 使用 CLI 默认模型，负责规划、指派和只读审核。需求给定六项分工和最少依赖，检查的是依赖执行、交接、纠错和成果质量。自由拆分能力需要另测。

| 工作项 | 执行者 | 依赖 | 交付 |
| --- | --- | --- | --- |
| A | DeepSeek Harness · deepseek-flash，low | 无 | tracker.mjs 工单校验、去重和汇总 |
| B | 本地 qwen3.5:4b | 无 | 排序后的三个中文标签 |
| C | 本地 qwen3.5:4b | B | labels.json |
| D | 本地 qwen3.5:4b | C | states.md |
| E | DeepSeek Harness | A、C | report.mjs 渲染器 |
| F | DeepSeek Harness | E | check.mjs 六组断言 |

两组使用相同需求，各自独立规划，本地模型预热。分层对照运行在 1.5 的测试开关下，每层全部完成才进入下一层。即时调度使用默认配置，前置依赖满足、通道空闲就启动。对照后收紧了给小模型的提示，避免照抄示例。每种方式只跑了一组，提示、返回内容、云端延迟和返工范围均有差异。

| 实际记录 | 分层对照 | 即时调度 |
| --- | ---: | ---: |
| 首轮 B 完成到 C 启动 | 7.147 秒 | 0.125 秒 |
| 首轮 C 相对 A 完成的时间 | 晚 0.008 秒 | 早 4.825 秒 |
| 首轮从首个执行节点启动到 F 完成 | 46.331 秒 | 30.390 秒 |
| 从规划到一次自动返工和复审结束 | 210.502 秒 | 133.808 秒 |
| 此时结果 | 仍有问题，禁止写回 | 通过，等待验收 |
| 到此累计调用 | 14 | 15 |
| Codex 输入（其中缓存） / 输出 | 56,857（34,944） / 5,940 | 57,548（34,944） / 2,995 |
| 本地输入 / 输出 | 1,265 / 118 | 1,153 / 129 |
| DeepSeek Token | 暂不可获取 | 暂不可获取 |
| Codex 五小时窗口剩余 | 93% → 79% | 77% → 70% |
| Codex 周窗口剩余 | 99% → 97% | 96% → 95% |

- 即时调度的 B、C、D 在 A 结束前已完成，E 等到 A 和 C 都完成后才启动。实际并发峰值为 2。首审发现 A 未按去空白后的 ID 判重、B 标签顺序错误，返工这两个源头后，C 到 F 的输入均改变，共重做六项。最终 3 次 Codex、6 次 DeepSeek、6 次本地调用。9 次有 Token 回执，已知合计 61,825，含 Codex 60,543 和本地 1,282。规划和两次审核合计 77.092 秒。
- 分层对照的 B 误用了示例数据，自动返工 B 至 F 后，复审仍发现 A 会误拒合法的不可枚举属性。服务重启后通过原断点只重做 A、E、F 和终审，保留 B、C、D 和原计划。续作从 A 启动到结束用时 46.629 秒，排除人工等待和重新建立副本。该组最终 18 次调用，Codex 输入 76,750（缓存 41,344）、输出 6,931。本地用量不变。表内额度快照不含此次手动续作。
- 两组都通过最终审核，各产生五个待验收文件。人工核对源码后，把提案放进独立验证目录，用 Node 权限模式执行两份 check.mjs，再验证不可枚举字段、冻结对象、非法类型、整数边界和 10,000 行输入，两组都通过。模型只做了静态审核，程序测试由独立验证步骤执行。原项目仍只有 .git。
- 这组数据直接验证了等待减少和断点复用。不能据此预测端到端固定提速或成本降幅。账号窗口含同期其他活动及取整影响，缓存包含在输入中，本地 Token 不消耗云端订阅。DeepSeek 未返回 Token，无法计算完整总量或费用。

### 额外调试消耗

早期逗号分隔版本中，本地模型先混淆全角半角，纠正后又输出了空标签。两次明确续作分别从 B 和 C 开始，最终通过，规划和 A 都只调用一次。此组有 25 次调用，其中 Codex 5 次，输入 96,671、输出 3,147，本地 11 次，输入 2,582、输出 229，DeepSeek 9 次未返回 Token。没有计入上表。以上三个测试任务含全部返工共 58 次调用，Codex 12 次共 244,042 Token，其中缓存输入 134,528，本地 23 次共 5,476 Token，DeepSeek 23 次用量未知。未计其他开发对话和本地预热。

## 故障、长任务及界面验证

- `npm test` 68/68 通过。涵盖依赖和排队、分支失败隔离、暂停释放等待通道、停止、输入未变复用、跨节点文件传播、冲突、停止重复返工、全权限禁止自动返工及终审单独重试。
- `tests/restart-ui.mjs` 使用模拟 CLI 和真实子进程、SQLite、Git、浏览器。完成 A 后在 B 获得全权限并写入半成品时异常退出。重启后拒绝脏工作区、无效节点与未确认续作。用户点击续作后 B 在干净副本重新申请权限。再模拟终审前额度用尽，拦截调用和写回，刷新恢复后只重试终审。未消耗真实额度。
- 固定工时的虚拟时钟测试驱动同一调度器，A 至 F 分别设为 20、4、10、5、10、5 分钟。串行 54 分钟，分层 45 分钟，即时调度 35 分钟。这是算法测试。真实开发样本为分钟级，尚未验证连续 30 至 60 分钟的实际负载、真实断电或长期磁盘增长。
- TypeScript、Vite、Windows 桌面编译和 WebView2 启动通过。Playwright 隔离测试涵盖依赖图跳转、用量覆盖、单击审批、权限复位、工作区、语言切换和写回保护。本轮未在 macOS 真机验证。

## 复现

完成依赖安装和前端构建后，运行 `npm test`、`node tests/restart-ui.mjs`、`node tests/approval-ui.mjs`、`node tests/workspace-ui.mjs`。浏览器测试需要 Playwright Chromium。

以下命令会使用真实额度。先确认 Codex 和 DeepSeek Harness 已登录、Ollama 已有 qwen3.5:4b，并按需设置 RELAY_OLLAMA_PORT。运行 `node tests/long-live.mjs barrier` 和 `node tests/long-live.mjs ready`，从输出目录查看 long.json。脚本只同意受控的隔离副本编辑，遇到其他审批或终审拒绝会报错。验证程序前应先审阅源码。可用 `node tests/continue-live.mjs <测试目录UUID> <任务UUID>` 对只有一个建议返工项的测试记录手动续作，会增加调用。使用 `node tests/long-ui.mjs <即时调度测试目录UUID>` 重看成功结果并保存 dag.png，不发起新任务。

---

## 历史版本 1.4.0 多阶段并行调度实测

Windows x64，Node.js 26.13.1。使用隔离的测试数据库、临时 Git 仓库和已有 CLI 登录。没有写回个人项目，没有新增付费 API。下列数据来自同一条请求的串行和并行各一次成功运行。先串行后并行，均预热本地模型。两次由 Codex 独立规划，得到相同的任务图和执行者，提示文字与云端响应时间有差异。

## 真实任务与结果

Codex 默认模型（运行日志为 gpt-6.3-astra）负责规划、指派和只读终审。阶段一由本地 qwen3.5:4b 提取产品代号 A，DeepSeek Harness 的 deepseek-flash（low）提取版本号 B。阶段二同一对执行者都读取 A 和 B 实际输出，分别生成 release.txt 和 versions.txt，要求两行顺序相反。

| 指标 | 串行对照 | 分阶段并行 |
| --- | ---: | ---: |
| 端到端耗时 | 38.372 秒 | 38.547 秒 |
| 规划 | 19.153 秒 | 20.605 秒 |
| 从首个执行者开始到最后一个执行者结束 | 6.952 秒 | 5.890 秒 |
| 阶段一两路重叠 | 0 | 0.401 秒 |
| 阶段二两路重叠 | 0 | 0.852 秒 |
| 终审 | 11.776 秒 | 11.481 秒 |
| 调用数 | 6 | 6 |
| Codex 输入（其中缓存） | 32,549（23,552） | 31,909（23,552） |
| Codex 输出 | 771 | 766 |
| Codex 合计 | 33,320 | 32,675 |
| 本地输入 / 输出 | 577 / 72 | 577 / 72 |
| DeepSeek 输入 / 输出 | 暂不可获取 | 暂不可获取 |
| Codex 五小时剩余额度 | 85% → 83% | 83% → 81% |
| Codex 周剩余额度 | 32% → 31% | 31% → 31% |

两个阶段共有 1.253 秒实际重叠。执行阶段少用 1.062 秒（15.3%），端到端多用 0.175 秒（0.46%）。两次文件均逐行校验通过，原项目只有 .git，终审通过后停在等待验收。终审和规划合计占并行运行耗时的 83.2%。这组短任务未测出整体加速。并行本身没有减少调用数。没有强模型全程独立完成的对照，不能据此声称节省了固定比例的成本。

Codex 百分比来自 CLI 返回的账户窗口快照，包含同期其他活动和取整影响，无法精确归因于单次 Relay 任务。缓存已包含在输入中。每组仅 4 次调用有完整 Token 数，本地消耗不计入云端额度。DeepSeek 未返回对应数据。

### 调试期间的额外消耗

改进提示前另跑过一次串行试验，本地模型错误地把版本号也列入产品代号。错误传递到第二阶段，Codex 终审拒绝，Relay 阻止写回。该次 45.859 秒，6 次调用，Codex 输入 31,798、输出 647，本地输入 513、输出 136，DeepSeek 暂不可获取。Codex 五小时窗口 89% → 87%，周窗口 32% → 32%。三次共发出 18 次任务调用，其中 Codex 6 次，共 98,440 个输入与输出 Token，另有本地预热与状态检测。未把调试轮混入对照。

### 回归与复现

- 58 项自动化测试通过，覆盖依赖顺序、非法分派、暂停、同通道排队、取消、终审失败、文件冲突、跨阶段累计差异和回滚。
- TypeScript、Vite 和 Windows WebView2 启动验证通过。独立界面测试验证审批、工作区、重启后的真实任务、阶段并发数、依赖展示与用量覆盖。Windows 快捷方式仍指向更新后的 Relay.exe。没有测试 macOS 真机。
- 运行 `npm test` 做离线回归。真实对照需先启用本地 Ollama 并安装 qwen3.5:4b，确保可使用 Codex 和 DeepSeek Harness。按实际情况设置 `RELAY_OLLAMA_PORT`，再运行 `node tests/stages-live.mjs`。该脚本会消耗真实额度，用 `RELAY_SERIAL_STAGES=1` 作为对照，生产默认并行。输出目录含 benchmark.json。运行 `node tests/stages-ui.mjs <测试目录的 UUID>` 可重新检查界面，不会发出新的模型任务。

---

## 历史版本 1.3.0 验证记录


Windows x64, Node.js 26.13.1, Git for Windows. Automated tests always run against isolated temporary data directories and dedicated ports — never against personal workspaces or the live database.

| Check | Scope & Method |
| --- | --- |
| Production Build | `npm run build` — TypeScript check (`tsc --noEmit`) and Vite production bundle pass (0 errors) |
| Unit & Integration | `npm test` — 54/54 passed (`tests/*.test.mjs`). Covers bilingual runtime (`en` default / `zh-CN` switch / `lang.txt`), empty initial agent list & legacy migration, add/remove/reorder agents, Web Link URL validation, API in-memory key isolation / single-model limit / redirect refusal, 5h quota summary (excluding weekly display while reserve limits check all windows), external ACP help-flag confirmation & offline stdio handshake / read-only guard, scheduling, timeouts, approval scopes, task switching, Git guards, writeback, and local commits |
| Plan and delegate | Live Windows UI with one unstructured request. Codex made the idempotency decision in 15.16 s. Ollama generated a Chinese status message and Antigravity produced an English checklist. Their Relay step intervals overlapped by 367 ms. The timing measures branch overlap only. No savings benchmark was run. |
| Data-only drafts | Codex planned, then Ollama and DeepSeek Flash (low effort) generated notice.txt and cases.md in parallel with 208 ms overlap. Both changes awaited review and the source project stayed empty. |
| Scheduling review | A focused Antigravity review of the algorithm raised conflict, quota and waiting risks. Tests cover conflicting paths, hard reserve rejection, one-hour slot expiration, planner cancellation, invalid plans, worker allowlists and isolated prompts. |
| Approval UI | `node tests/approval-ui.mjs` — real UI, server, approval API, and mocked agent transport on isolated port `32757` (explicitly adds `codex` first on empty fresh DB); verifies one-click approval, no native prompts, right-panel follow-up requests, batch approvals, task full-access escalation, and next-task reset |
| Workspace, i18n & Agents UI | `node tests/workspace-ui.mjs` — temporary Git repo and pending review task on isolated port `32751`; verifies no-parens work modes, cross-chat writeback, diff preview, dirty-repo draft protection, local scoped commit, live `English` / `简体中文` switching in Settings, and **Manage Agents** modal (`Account / Local`, `API`, `Web Link` tabs) |
| Portable Packages | `npm run package:win` -> `Relay-1.3.0-win-x64.zip` (extracted smoke test via `Relay.exe --smoke` on port `32761`, verifying `/state`, `addAgent`, `lang`, and clean `quitIdle`), `npm run package:mac` -> `Relay-1.3.0-macos.zip` (verified `Start.command` / `Stop.command` LF endings, `0o100755` mode, and bundled modules/docs), clean `Relay-1.3.0-source.zip`, and `SHA256SUMS.txt` |

Live third-party CLI logins/versions for the five newly added ACP channels (`claude-agent-acp`, `cursor-agent`, `gemini`, `opencode`, `copilot`), browser-opened web assistants, and macOS native hardware compatibility have not yet been tested on real accounts/hardware. Passing automated tests does not grant third-party CLIs permissions beyond their active login, subscription, and launch sandbox. Browser UI checks require Playwright Chromium.

## Re-running Verification

In a fresh writable directory on Windows, run `npm ci` and `npm run build`, then execute `npm test`, `node tests/approval-ui.mjs`, and `node tests/workspace-ui.mjs`. See [README.md](README.md) for macOS/Windows startup and packaging steps. The opt-in `node tests/dispatch-live.mjs` check uses Codex, Antigravity and Ollama. The opt-in `node tests/drafts-live.mjs` uses Codex, DeepSeek Harness and Ollama. Both use real quotas. `tests/browser.mjs` and `tests/harness.mjs` invoke real local/cloud models and require active services and accounts.
