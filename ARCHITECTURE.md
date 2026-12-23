# 架构、实现与下一步

Windows 桌面端使用 WinForms 和 WebView2，仅显示 127.0.0.1 的 Relay 界面。Relay.exe 通过命名事件唤起现有窗口，后台服务使用独立 Node 进程。关闭窗口收至托盘，退出操作只在任务、队列与审批均为空时执行。便携包采用明确的文件清单，包含 Node、WebView2 加载器和文本差异组件。智能体 CLI 独立安装。

src/Changes.tsx 分离 Git 工作区、同项目的待写回副本和所选任务。workspace 操作仅返回状态、旧副本冲突标识和符合提交条件的任务 ID。projectDiff 按需预览。提交要求当前 HEAD 与写回时一致，状态清单和文件内容严格匹配，暂存区没有其他修改。以明确的路径清单提交到本地 Git。没有自动推送。

## 运行路径

React 19、TypeScript、Vite 及原生 CSS 负责界面。单进程 Node.js 26 通过 HTTP 接收动作，通过 SSE 通知浏览器刷新状态。使用 Node 内置 SQLite，避免在 Windows 上编译数据库扩展。服务端只绑定 IPv4 回环地址，限制 Host 和浏览器来源，动作要求自定义请求头。没有用户身份认证，不能用于多人共享。

- Relay.vbs 通过 Windows Script Host 隐藏启动 node start.mjs，后者在同一进程加载服务。CLI 沿用隐藏控制台，消除分离进程下缺少控制台的常见闪窗。手动命令启动仍有自己的窗口。定时检测仅在有客户端且空闲时运行。
- src/Board.tsx 显示官方快照及推理档位。codex-info.mjs 读取 supportedReasoningEfforts，protocol.mjs 在 turn/start 中传 effort。两个 ACP 适配器按 thought_level 类别核对真实选项和 session/set_config_option 的返回值，思考强度参与会话隔离。schedule.mjs 处理额度保留线和可选并行分工。approvals.mjs 批量处理时先检查全部请求 ID 与任务 ID，再同步提交同一批选择。
- src/main.tsx、style.css 负责三栏、主题、搜索、项目管理、消息、附件、额度、记忆、面板和差异预览。Markdown 禁用原始 HTML 及远程图片。高亮使用 rehype-highlight。
- server.mjs 保存项目、聊天、设置、调用历史和任务状态，按智能体占用情况调度。多模型和自动调度使用任务独立目录，待发布队列只保留在内存中。activity.mjs 为每一分支设置独立的静默计时器，初始化 2 分钟、执行 1 小时，工具进度和流式事件续期，等待全部审批结束后重新计时。刷新恢复视图，服务重启时未结束任务标记中断，不自动重放收费请求。
- adapters.mjs 实现 detect、get_status、create_session、resume_session、send_message、stream_events、cancel_task、get_usage、get_capabilities。启动和定时检测版本，不把安装状态等同于成功登录。UTF-8 标准输入发送提示，分别读取 stdout 和 stderr，检查协议终态、错误、拒绝信息与正文，意外断开时记录退出码。CLI 取消调用 Windows taskkill 结束该任务进程树，本地推理通过 AbortController 断开请求。远端取消效果仍依赖供应商。
- protocol.mjs 使用 [Codex App Server](https://developers.openai.com/blog/codex-as-a-platform) 的 stdio 和 [Antigravity ACP](https://antigravity.google/docs/ide/extensions/acp/) 以及 DeepSeek Harness ACP。Codex 只使用 [临时线程](https://developers.openai.com/codex/app-server/) thread/start (ephemeral=true) 与 turn/start，未收到临时线程确认就拒发，区分命令、文件修改、当轮扩展权限和简单 MCP 确认。模型和额度使用 model/list 与 account/rateLimits/read。独立 CLI 不继承桌面程序的专用运行服务与 IPC 连接。
- Antigravity 与 DeepSeek 使用 session/new、session/resume、session/prompt 和 session/request_permission。仅向 CLI 返回一次性选项。Antigravity 常规任务传 --sandbox，使用 default 模式。agy models 和 agy usage --json 提供官方模型与用量。DeepSeek 使用 dsh-acp.yml 选择 deepseek-account 账号通道及 deepseek-flash。权限按任务设置 DSH_PERMISSION_MODE。首选官方已有登录，未读取登录令牌。
- approvals.mjs 只在内存中维护待答请求。重复授权匹配当前任务、智能体、读写标记、目录、请求种类、详情和原因。当前不处理额外表单、外部授权网址和无法获得一次性授权的请求。结构化副本编辑可按任务、执行者和目录授权。全权限仅用于当前任务的开发步骤，启动前选择会使用独立新会话，运行中开启只改变现有进程的 Relay 审批处理，不会重放已执行命令。仅可信的本机用户可使用，本机进程可访问本地接口。
- 群聊多对象通过 Promise.allSettled 同时运行。任务开始时为不同执行者建立相同基线的单独目录，首位可开发，其他人按只读运行。只读阶段拒绝显式编辑请求并检查最终差异，无法防止所有已获授权的终端命令产生副作用。阶段间有依赖的交接与复核继续按序处理。并行群聊不会自动追加交接。
- [Ollama 对话接口](https://docs.ollama.com/api/chat)通过回环地址使用 /api/tags、/api/chat。4096 上下文配置，关闭思考输出。仅带少量最近问答、项目摘要和当前输入，没有 CLI 原生会话。不要用自动调度处理只能本地使用的材料。
- schedule.mjs 实现单模型、多模型、交叉复核、群聊和自动调度。群聊默认按顺位并行发送给可用成员，显式提及时仅发送给指定对象。副本开发需要先由用户开启。交叉复核以首行 PASS 控制返修，没有固定修复轮数。若副本内容重复，停止返修并显示审查意见。文件交接含阶段、执行者、截断的回复和有限长度的 Diff。测试是否通过需对照真实终端，测试阶段状态描述调用情况。
- context.mjs 按对话保存摘要、已覆盖的消息位置、触发原因、时间和计量快照。优先取 Codex thread/tokenUsage/updated 的 last 与 modelContextWindow、ACP usage_update 的 used 与 size、本地模型的实际输入和输出。未知窗口采用本地 16,384 的 75% 作为换新保护线，属于调度参数。对话历史约 32,000 tokens 或节省模式 12,000 时以本地节选折叠，保留前期摘要、首条与最近消息，清理原生会话引用。Relay 自组文本按 UTF-8 字节预算裁剪背景，本机 2,800 字节、首次或小窗口 28,000 字节。相同模型回报至少 100,000 的窗口时，后续背景总预算随窗口扩大，最多 240,000 字节。不裁剪本次用户需求。图片和 CLI 隐藏的系统提示及单次执行中新增的工具结果无法提前精确计算。遇到窗口错误后保留已有输出，压缩并断开旧会话，避免重复执行有副作用的操作。
- workspace.mjs 使用 Git 状态和临时索引生成文件差异。通过项目 ID、对话 ID 与角色分开管理原生线程，尽量复用当前对话路径，目录被占用或中断时自动切换新路径并清空原生会话映射，每个任务重新复制已跟踪文件，归档旧副本。每个项目提供 11 个可编辑记忆栏目，自动摘要为近期消息节选，没有额外模型调用。extensions.mjs 包含失败报告和默认关闭的远程、Drive 扩展接口。

## 功能边界

1. 多模型和自动调度可按空闲智能体并发处理任务。每个并行任务的主执行者独占开发副本。取受信任仓库的工作文件副本，不保留提交历史、子模块、依赖或未跟踪文件。跳过常见凭据路径，无法自动识别任意文件中嵌入的秘密。副本隔离不能替代操作系统虚拟机或 CLI 权限。只允许本人可信项目。不得在该工具中执行真实交易。
2. 副本上限 150 MB。Diff 为 Git 临时索引与当前未暂存文件的差异，最多 100 个常规 UTF-8 文本变更，每个约 500 KB。排除链接、部分配置和忽略项，不支持二进制、权限位、子模块或在副本内自行暂存和提交。写回及回滚会预检内容，但跨文件操作非原子，执行中不要并行编辑。默认不推送或提交。
3. CLI 可执行文件存在时标为在线。令牌统计以每次成功读取的官方字段为准。模型输入的完整历史、实际上下文用量、订阅总余额无法统一获取。失败调用可能无 Token 统计。单次附件支持 24 KB 内文本，PNG、JPEG、WebP 每张最多 3 MB 且第一执行者需为 Codex，整个请求不超过 8 MB。文本、记忆及交接合计有长度限制。文件非自动重发。
4. 暂停等待阶段结束，未实现 CLI 内部原地暂停。终端是事件与日志视图，最多保留近期 28000 字符，不提供可输入的 Shell。主栏和侧栏可折叠、调宽，工作区面板支持最大化、隐藏、折叠和通过设置上移，未做跨区域自由停靠。手机尺寸只测试响应式页面，远程未开放。
5. 设置、对话及日志当前以 SQLite 单条 JSON 状态存储，适合个人小规模项目。服务端事件通知触发全量状态刷新，较大历史会增加本机开销。原始历史和副本不自动清理。删除对话不会抹除 CLI 记录。

## 后续开发顺序

继续完善 CLI 权限表单和单分支取消，补充多文件原子写回、可选 Worktree、结构化测试结果和大项目增量快照。再增加可视化停靠、按消息分页、主动清理与仅本地项目开关。最后评估 Tailscale 身份认证和用户明确选择的脱敏摘要同步。

## 图标来源

Relay 图形为本项目原创。公开版本使用文字标识第三方智能体，不分发品牌图标。产品名称及商标归原权利人所有，无官方隶属关系。
