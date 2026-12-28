# 架构、实现与下一步

[English](ARCHITECTURE.md) | 简体中文

macOS 由 `Start.command` 启动本机服务，系统浏览器显示 UI，`Stop.command` 只在空闲时退出。`platform.mjs` 统一处理 CLI 搜索、数据目录、Git 和取消。macOS 用独立进程组接收 SIGTERM 和后续 SIGKILL。

Windows 桌面端使用 WinForms 和 WebView2，仅显示 `127.0.0.1` 的 Relay 界面。`Relay.exe` 通过命名事件唤起现有窗口，后台服务使用独立 Node 进程。关闭窗口收至托盘，退出操作只在任务、队列与审批均为空时执行。便携包采用明确的文件清单，包含 Node、WebView2 加载器和文本差异组件。智能体 CLI 独立安装。`desktop/Relay.cs` 读取 `lang.txt` 使托盘与原生提示跟随中英文设置。

`src/Changes.tsx` 分离 Git 工作区、同项目的待写回副本和所选任务。`workspace` 操作仅返回状态、旧副本冲突标识和符合提交条件的任务 ID。`projectDiff` 按需预览。提交要求当前 HEAD 与写回时一致，状态清单和文件内容严格匹配，暂存区没有其他修改。以明确的路径清单提交到本地 Git。没有自动推送。

## 运行路径

React 19、TypeScript、Vite 及原生 CSS 负责界面（`src/i18n.ts` 与 `src/Connections.tsx` 负责双语文案与智能体管理）。单进程 Node.js 26 通过 HTTP 接收动作，通过 SSE 通知浏览器刷新状态。使用 Node 内置 SQLite，避免在 Windows 上编译数据库扩展。服务端只绑定 IPv4 回环地址，限制 Host 和浏览器来源，动作要求自定义请求头。没有用户身份认证，不能用于多人共享。

- `i18n.mjs` 负责后端中英文动态本地化（默认英文，可切换 `zh-CN`），持久化至 `settings.lang` 与 `lang.txt`。
- `catalog.mjs` 定义预置通道、能力与连接校验。`connections` 记录已添加的通道及网页，`agentOrder` 只保留可执行通道。API 密钥只留在 `ChatAPI` 私有字段（`#key`）中，动作响应和数据库均不包含密钥。网页链接不注册执行器。
- `adapters.mjs` 实现 `detect`、`get_status`、`create_session`、`resume_session`、`send_message`、`stream_events`、`cancel_task`、`get_usage`、`get_capabilities`。新增 `ExternalACP`（Claude Code、Cursor CLI、Gemini CLI、OpenCode、GitHub Copilot CLI，启动前经 `acpFlags` 确认参数）和 `ChatAPI`（OpenAI 兼容接口，`redirect: "error"`，仅单模型手动问答）。
- `protocol.mjs` 使用 Codex App Server（`ephemeral=true`）、Antigravity ACP、DeepSeek Harness ACP 及外部 ACP。外部 ACP 强制只读守卫并仅对 `agy` 开放 `session/set_mode`。敏感目录（`.claude`、`.cursor`、`.copilot`、`.opencode`、`.aws`）禁止预览和隐式访问。
- `src/Board.tsx` 与 `src/quota.ts` 摘要只显示五小时剩余额度（排除周额度显示，`schedule.mjs` 保留线仍检查全部窗口）及支持的推理档位。
- `approvals.mjs` 只在内存中维护待答请求。批量处理先检查全部请求 ID 与任务 ID，再同步提交。`canUpgrade` 使用 `capabilities(step.agent).full`。
- `activity.mjs` 为每一分支设置独立静默计时器（初始化 2 分钟、执行 1 小时），等待审批期间暂停。
- `planner.mjs` 选择只读规划者，校验 JSON 结论和工作项。调度时检查执行池、额度、所需工具和输入预算。调度器不执行模型返回的命令，文件草稿只生成待验收差异。服务端在预留执行资源前释放规划通道，按调用记录用量。
- `stages.mjs` 根据任务图的前置关系派发任务。每完成一项就检查下一批可运行的工作。每个通道最多一项在执行，其他任务占用的通道由服务端统一排队。拓扑层级用于稳定合并和展示。工具分支从初始快照与上游文件差异重建副本，拒绝无依赖的同路径写入。原始文件内容保留至人工验收。
- 规划通过后，SQLite 同一条状态记录保存计划、通道及能力、基线版本、初始快照树、附件文本、返工意见和已完成项。每一项的成功状态、消息引用与文件差异一起保存。浏览器仅接收断点摘要。续作先检查用户确认、通道、额度、版本和快照，重新创建目录和授权上下文。有效终审通过后清除运行断点，保留历史。
- 只读终审返回结论和可选的返工项。只接受计划内编号和短说明，不允许指定命令、权限或新执行者。返工重新检查受影响的下游。输入摘要覆盖直接上游的输出、警告和文件名，工具任务另计整条依赖链的文件内容。命中相同输入才可复用。每次自动返工都会消耗唯一的自动机会，手动续作不会重置。
- `src/TaskGraph.tsx` 展示依赖图和断点操作。`src/Stages.tsx` 使用所有已记录执行区间的并集计算执行占用和并发峰值。总历时包括等待与离线间隔，异常退出且缺少结束时间的调用不纳入执行占用。
- `routing.mjs` 识别清单与依赖，估计任务难度，优先安排可选通道较少的工作，并合并超出空闲通道数的子任务。`parallel.mjs` 在启动任何分支前准备全部副本，收集结果并拒绝冲突提案。写回仍由服务端单独检查。
- `schedule.mjs` 支持五种模式（单模型、多模型、交叉复核、群聊、自动调度），兼容中英文 `@` 提及、`@all`/`@全部` 与代码关键词。`normalizeAgentOrder` 与 `extend` 仅匹配已添加可执行通道。
- `context.mjs` 保存摘要、覆盖位置与计量快照（本机 2,800 B、默认 28,000 B，大窗口最高 240,000 B），不裁剪当前用户需求。
- `workspace.mjs` 使用 Git 状态和临时索引生成文件差异，并在 Windows `EPERM` 时自动换目录。

## 功能边界

1. 多模型和自动调度按空闲智能体并发处理任务，每个并行任务独占开发副本。副本隔离不能替代操作系统虚拟机或 CLI 权限。只允许本人可信项目，不得执行真实交易。
2. 副本上限 150 MB。Diff 最多 100 个常规 UTF-8 文本变更（每个约 500 KB）。排除链接、部分配置和忽略项。写回及回滚非原子，默认不推送或提交。
3. CLI 可执行文件存在时标为在线，不等同于已登录。图片每张最多 3 MB（总请求 8 MB）且第一执行者需为 Codex，文本附件上限 24 KB。
4. 即时调度暂停新分派并等待已启动的调用完成。串行任务在阶段之间暂停。终端为事件与日志视图（最多 28,000 字符），非交互式 Shell。
5. 设置、对话及日志以 SQLite 单条 JSON 状态存储，不自动清理。

## 后续开发顺序

继续验证多小时真实开发任务、网络抖动和磁盘占用，完善单分支取消和经确认的换模型续作，补充多文件原子写回、可选 Worktree、结构化测试结果、大项目增量快照、按消息分页和主动清理。

## 图标来源

Relay 图形为本项目原创。公开版本使用文字标识第三方智能体，不分发品牌图标。产品名称及商标归原权利人所有，无官方隶属关系。
