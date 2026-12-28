export type Lang = "en" | "zh-CN";

export function normalizeLang(value: unknown): Lang {
  return value === "zh-CN" ? "zh-CN" : "en";
}

export function localeOf(lang: Lang): string {
  return lang === "zh-CN" ? "zh-CN" : "en-US";
}

export type DialogId =
  | ""
  | "settings"
  | "models"
  | "layout"
  | "context"
  | "memory"
  | "newProject"
  | "permissions"
  | "approvals"
  | "writeback"
  | "commit"
  | "diff"
  | "connections";

const dict = {
  en: {
    appTitle: "Relay · Agent Workbench",
    connecting: "Connecting to Relay...",
    cannotConnect: "Cannot connect to Relay. Start the server.",
    reconnecting: "Local connection lost. Reconnecting...",
    copyCode: "Copy code",
    copied: "Copied",
    collapseSidebar: "Collapse sidebar",
    expandSidebar: "Expand sidebar",
    newChatBtn: "New Chat",
    newChatDefault: "New Chat",
    searchHistoryPlaceholder: "Search chat history",
    projectsCap: "Projects",
    viewArchived: "Show archived",
    newProjectTitle: "New Project",
    archivedSuffix: " · Archived",
    renamePrompt: "Project name",
    rename: "Rename",
    restore: "Restore",
    archive: "Archive",
    historyCap: "Chats",
    ctxBadgeTitle:
      "Estimated context {used} tokens · auto-compacts at {threshold}",
    unpin: "Unpin",
    pin: "Pin",
    deleteChatConfirm: "Delete this chat and its task history from the UI?",
    deleteChat: "Delete chat",
    agentsCap: "Agents",
    redetect: "Re-detect",
    statusRunning: "Running",
    statusOnline: "Online",
    statusOffline: "Offline",
    moveUpAgent: "Move {name} up",
    moveDownAgent: "Move {name} down",
    geminiWebTitle: "Open in browser; does not send Relay messages",
    geminiWeb: "Gemini Web",
    userLabel: "User",
    themeTitle: "Theme",
    settingsTitle: "Settings",
    projectFallback: "Project",
    pendingApprovalsTag: "Approvals {count}",
    sharedMemoryTitle: "Shared Memory",
    toggleWorkspaceTitle: "Show or hide workspace",
    welcomeTitle: "What shall we build today?",
    welcomeSub: "Pick an agent or use @ to collaborate together",
    startNewChat: "Start New Chat",
    copyMessageTitle: "Copy message",
    resendMessageTitle: "Resend in current mode (without attachments)",
    resendMessageConfirm:
      "Resend this message in the current mode? Attachments must be added again.",
    waitingReply: "Waiting for reply...",
    noReplyBody: "No response text",
    execLog: "Execution Log",
    relayLocalSummary: "Relay · Local Summary",
    latestMessages: "Latest",
    repoUncommitted: "Repo has {count} uncommitted · View",
    switchReadOnly: "Read-only",
    dangerNextFull:
      "Next message uses Full Access · coding agent may access the network and edit outside the copy",
    dangerActiveFull:
      "Full-access task running · files outside the copy may be modified",
    turnOff: "Off",
    parallelPrefix: "Parallel · ",
    startBtn: "Start",
    handoffNextTo: "Next: {name}",
    pauseAfterStage: "Pause after stage",
    fullAllowedBadge: "⚠ Full access",
    stopGeneratingTitle: "Stop",
    stopBtn: "Stop",
    pendingQueueCount: "Pending Queue · {count}",
    pauseQueue: "Pause queue",
    fullAccessTag: "Full access",
    moveUpMsgTitle: "Move up",
    moveDownMsgTitle: "Move down",
    cancelQueueTitle: "Remove from queue",
    composerPlaceholder: "Type a message, use @ to target agents...",
    attachLimitError: "Single attachment cannot exceed 3 MB",
    attachTitle: "Attach files · text <= 24 KB, images <= 3 MB (Codex only)",
    mentionTitle: "Mention agent",
    workModeAria: "Work Mode",
    autoParallelTooltip:
      "Smart splits independent tasks. Parallel adds reviewers for a single task. Each agent uses quota.",
    smartRoute: "Smart split",
    plannedRoute: "Plan & delegate",
    rulesRoute: "Rule-based",
    planner: "Planner",
    defaultPlanner: "Auto · Codex first",
    workerPool: "Execution pool",
    workerHelp:
      "Choose lightweight models in the model list. Local handles short text and new file drafts. The planner solves hard problems and can cover missing tools in automatic mode. Each call uses its own quota.",
    allWorkers: "Automatic",
    planHint:
      "The planner assigns and reviews. Ready tasks start as soon as their inputs and agents are available. Completed results are saved.",
    rulesHint:
      "Rules split lists and semicolon-separated tasks locally. Each agent uses quota.",
    bypassHint:
      "Full access or images use direct routing without a planning call.",
    parallelSplit: "Force parallel",
    singleRoute: "Single Route",
    selectModelTitle: "Select Model",
    contextMgmtTitle: "Context Management",
    addToQueueTitle: "Add to pending queue",
    sendTitle: "Send",
    permBtnTitle: "View & switch file permissions",
    permFullOnce: "⚠ Full access · Next run",
    permWrite: "Copy-on-write · Review first",
    permReadOnly: "Read-only mode",
    restoreApproval: "Restore approval",
    nextFullAccess: "Full access next",
    enableFullAccess: "Enable full access",
    composerHint: "Enter to send · Shift + Enter for new line",
    workspaceHeader: "Workspace",
    layoutTitle: "Layout Settings",
    maximizeOrRestoreTitle: "Maximize or restore",
    hidePanelTitle: "Hide panel",
    viewModalBtn: "Open modal",
    gitCheckFailed: "Git check failed",
    gitUncommittedCount: "{count} uncommitted",
    gitClean: "Git clean",
    gitChecking: "Checking",
    pendingBatches: " · {count} pending",
    staleBatches: " · {count} stale",
    backToLatestTask: "Back to latest task",
    taskHistoryAria: "Task history",
    taskUpgradeHint:
      "All dev branches in this task · existing CLI sandboxes still apply",
    toolAuditSummary:
      "Relay received {requests} tool request(s) · {actions} manual approval(s)",
    lastActivity: "Last activity",
    connectingStatus: "Connecting",
    timeAgoSuffix: " ago",
    idleStopWarning: "Stops in {time} if idle",
    extendWait: "Extend wait",
    confirmAccept: "Confirm accepted",
    noNewChangesStopped: "No new changes in copy; stopped retry loop · {msg}",
    historicalBlockClean:
      "Previously blocked by uncommitted changes · Workspace is now clean",
    historicalBlockBanner:
      "Previous task stopped due to uncommitted changes. Git working tree is now clean; you can resend.",
    historyTasksSummary: "Previous Tasks · {count}",
    emptyTasksTitle: "No tasks yet",
    emptyTasksSub: "Send a message to track progress here",
    undoConfirmPrefix:
      "Revert these changes? Newly created files will be deleted.",
    waitingCliOutput: "Waiting for CLI output...",
    savedWritebackToast:
      "Written back to original project. Inspect and commit in Changes -> Repo.",
    committedToast: "Committed to local Git · {hash}",
    moreTitle: "More",
    codexModelIdAria: "Codex Model ID",
    loadingOfficialModels: "Loading official models...",
    codexModelPlaceholder: "CLI default · or enter official model ID",
    agentModelAria: "{name} model",
    serviceUnavailable: "Service unavailable",
    defaultPrefix: "Default · ",
    cliDefault: "CLI default",
    unlistedSuffix: " (unlisted)",
    codexQuotaTitle: "Codex {plan} · Official Quota Snapshot",
    checking: "Checking",
    refreshAll: "Refresh All",
    windowFallback: "Window {n}",
    hoursUnit: "{n}h",
    minutesUnit: "{n}m",
    periodLeft: "{period} · {pct}% left",
    resetsPrefix: "Resets ",
    resetUnavailable: "Reset time unavailable",
    readingQuota: "Reading quotas...",
    unavailable: "Unavailable",
    updatedQuotaAt: "Updated {time} · Actual usage varies by model and task",
    agyQuotaTitle: "Antigravity · Official Quota",
    claudeAndGpt: "Claude & GPT",
    agyQuotaLine: "{group} · {period} {pct} left",
    allowAllCount: "Allow all {count}",
    denyAll: "Deny all",
    noPendingApprovals: "No pending tool approvals",
    writebackFilesBtn: "Write back {files}",
    awaitingApprovalAgent: "Awaiting approval · {name}",
    modeCopyDev: "Copy-on-write dev",
    modeReadOnlyTask: "Read-only task",
    workingDirPrefix: "Working dir · {cwd}",
    approvalEditHint:
      "Approve routine edits by this agent inside this task's copy at once.",
    approvalGeneralHint:
      "Check the command, path, and network target. Elevated permissions apply to this turn only.",
    allowTurn: "Allow for this turn",
    allowOnce: "Allow once",
    deny: "Deny",
    allowSameForTask: "Allow same for task",
    allowCopyEditsForTask: "Allow copy edits for task",
    fullForTaskTooltip:
      "Dev steps in this task only. Immediately approves pending and future requests and may edit files outside the copy. Existing CLI processes keep their launch sandbox.",
    fullForTask: "Full access for task",
    fullWarningText:
      "Full access allows current and future dev-step requests without Relay prompts and may edit outside the copy.",
    localNoFileTools:
      "Local Model has no file tools; select a coding agent instead",
    permReadTitle: "Read-only · Great for Q&A and code review",
    permReadDesc:
      "Tool-capable agents can inspect a copy of the project. Relay never writes edits back to the original directory. Read-only does not mean offline; cloud models still receive what you send.",
    permWriteTitle: "Copy-on-write dev · Safe code editing",
    permWriteDesc:
      "When the repo is clean, agents edit and test inside an isolated copy. Review diffs and click Confirm Writeback before modifying original files.",
    permFullTitle: "Full access · High risk, next task only",
    permFullDesc:
      "For coding agents only. The CLI skips Relay confirmations and may access external files, run commands, and connect to the network, risking data loss or exposure. Approval resets after one send.",
    projectDefaultPerm: "Project default permission",
    permNote1:
      "In standard mode, the first approval per task pops up a dialog; subsequent requests appear on the right. Routine copy edits can be approved once per task. Upgrading a running task skips Relay approvals while keeping the CLI's launch sandbox.",
    permNote2:
      "Local Model supports text Q&A only. Group chat runs in parallel with only the lead agent allowed to write. Cross-Review requires Copy-on-write dev; switching to Read-only returns to Single Model.",
    projectNameLabel: "Project Name",
    projectNamePlaceholder: "My Project",
    localDirLabel: "Local Directory",
    localDirPlaceholder: "Leave blank to create an isolated Git repo",
    chooseGitRoot: "Select Local Git Root",
    createProjectBtn: "Create Project",
    modelDialogHint:
      "Group chat runs in parallel by default, or use @ to target specific agents. Cross-Review uses the selected CLI to plan and review while the next agent implements. Images require Codex first.",
    lightThemeBtn: "Light Theme",
    darkThemeBtn: "Dark Theme",
    layoutSettingsBtn: "Layout",
    language: "Language",
    connectionsAndModels: "Connections & Models",
    autoDispatchPrefer: "Preferred CLI for routine work",
    quotaAndContext: "Quotas & Context",
    autoCompactTokens: "Auto-compact threshold · tokens",
    defaultThresholdLabel: "Default · {val}",
    settingsCompactNote:
      "Compacts local history above threshold. Outbound prompts remain bounded by model context and input budgets. Connected branches stop only after 1 hour of inactivity (pauses during approvals).",
    deepseekQuotaNote:
      "Expand quota rows on the Model Board to configure reserve limits for supported channels.",
    summaryCharLimit: "Summary character limit (300–8000)",
    saveQuotaMode: "Quota-saver · Prefer Local Model for short Q&A",
    settingsPrivacyNote:
      "Localhost only · Remote access and Drive sync are off. Online means the binary or model was detected; actual calls depend on CLI login and quota.",
    saveSettings: "Save Settings",
    manageAgentsTitle: "Manage Agents",
    addManageBtn: "Add / Manage",
    addAgentBtn: "Add Agent",
    statusConfigured: "Configured",
    statusDetected: "Detected",
    openWebOnlyTitle: "Open link only · {url}",
    welcomeEmptySub:
      "Add an account CLI, local model, or API endpoint to start chatting, or bookmark web assistants.",
    subtitleApiSingle: "API · Single Model",
    subtitleAcpUnverified: "ACP · Unverified",
    channelNoFull: "This channel does not support full access",
    apiSingleModelBadge: "{model} · Single Model",
    noSchedulableMembers: "No schedulable agents",
    boardEmptyHint:
      "Add agents in the left sidebar to inspect models and quotas here.",
    fiveHourLeft: "5h · {pct}% left",
    fiveHourUnknown: "5h quota unknown",
    quotaUnknownShort: "Quota unknown",
    apiBoardNote: "API · Single Model text Q&A only; may incur provider costs.",
    externalAcpBoardNote: "{version} · Uses CLI default model",
    connTabAccount: "Account / Local",
    connTabApi: "API",
    connTabWeb: "Web Link",
    connAddedHeading: "Added",
    connSetKey: "Set Key",
    connRemoveTitle: "Remove {name}",
    connRemoveConfirm:
      'Remove "{name}" from the list? Past chats are preserved.',
    connSetRunKeyTitle: "Set runtime key for {name}",
    connVerifyKeyUrl: "Verify the destination URL · {url}",
    connApiKeyLabel: "API Key",
    connConfirmBtn: "Confirm",
    connCancelBtn: "Cancel",
    connAddHeading: "Add Agent",
    connAccountHint:
      "Install the CLI and sign in from a terminal first, or start local Ollama. Relay checks only added channels.",
    connAcpWarn:
      "Additional ACP channels are pending live-device verification. Add trusted tools only; sandboxing and approval capabilities vary.",
    connAddItemAria: "Add {name}",
    connAddBtn: "Add",
    connAllAdded: "All built-in channels have been added.",
    connDisplayName: "Display Name",
    connModelPlaceholder: "My Model",
    connWebPlaceholder: "Web Assistant",
    connApiBaseUrl: "API Base URL",
    connWebUrl: "Web URL",
    connModelId: "Model ID",
    connKeyOptionalLocal: "Optional for local servers",
    connApiHint1:
      "Supports OpenAI-compatible Chat Completions (including LM Studio). Keys stay in server memory only and clear on restart.",
    connApiHint2:
      "Single Model text Q&A only. Sending shares your prompt, text attachments, and relevant context with this endpoint and may incur fees. Verify the base URL.",
    connWebHint:
      "Opens in your browser only — never sends chats or joins dispatch. Do not enter URLs containing login tokens.",
    connAddTypedBtn: "Add {type}",
    moveUp: "Move up",
    show: "Show",
    hide: "Hide",
    resetDefaultLayout: "Reset Default Layout",
    autoCompactEnabled: "Auto-compaction enabled",
    ctxProgressNote: "Estimated chat history · compacts at {threshold}",
    ctxScopeNote:
      "Counts only the summary and recent messages kept by Relay. Project memory, attachments, tool outputs, and hidden model prompts take extra space. Compaction keeps original messages and makes no model calls.",
    agentRecentUsage: "Recent Usage by Agent",
    noUsageYet: "No usage yet",
    unknownWindowLimit: "Window limit unknown",
    switchedToSummary: "Switched to summary",
    ctxRotationNote:
      "Codex always uses ephemeral threads. Native sessions rotate at 75% of known context windows; sessions without a reported window use a conservative local guard.",
    compactedStats: "Compacted {count} time(s) · {reason}",
    compactedSummaryThrough: "{time} · Organized first {through} message(s)",
    viewChatSummary: "View chat summary",
    projectMemoryBtn: "Project Memory",
    compactedToast: "Compacted current chat; next run continues from summary",
    compactNowBtn: "Compact Now",
    stageSummaryLocal: "Stage Summary · Local Excerpt",
    viewAndCompactCtx: "View & compact context",
    clearMemoryConfirm:
      "Clear project memory and summary? Original messages are kept.",
    clearBtn: "Clear",
    disconnectedNativeToast: "Next message will start a fresh CLI session",
    disconnectNativeBtn: "Disconnect Native Sessions",
    saveMemoryBtn: "Save Project Memory",
    mentionAll: "all",
    noChangesReviewMsg:
      "This batch has already been processed or its state changed. Refresh to inspect.",
    commitExplain:
      "Commits only the written-back files above to local Git without pushing. Task revert will no longer be available after committing.",
    applyExplain:
      "Confirming writes the changes above (including deletions) to the original project. Writeback and Git commit are separate steps.",
    selfUpdateNote:
      "Updating Relay itself requires stopping the server and restarting; frontend changes rebuild on cold start.",
    staleConflictWarning:
      "This copy conflicts with the current repo files. Re-run development on the latest version.",
    dirtyRepoWarning:
      "Review and resolve uncommitted changes in the repo first.",
    confirmLocalCommit: "Confirm local commit",
    confirmWriteback: "Confirm writeback",
    tabRepo: "Repo",
    tabPending: "Pending",
    tabTask: "Task",
    refreshGitTitle: "Refresh Git status",
    checkingGit: "Checking Git...",
    writtenBackCommitNote:
      "Written back. Commit locally before continuing development.",
    dirtyGitHelp:
      "Review and commit existing repo changes in Git, or switch to Read-only.",
    reviewAndCommitWriteback: "Review & commit writeback",
    protectedNoPreview: "Protected file; preview disabled",
    stagedPrefix: "Staged · ",
    repoCleanReady: "Repo clean — ready for copy-on-write dev",
    staleConflictBadge: "Stale conflict",
    pendingBadge: "Pending",
    noPendingInProject: "No pending writebacks in this project",
    reviewWritebackDetails: "Review writeback details",
    revertChanges: "Revert this writeback",
    committedPrefix: "Committed · ",
    noTaskFilesMsg:
      "This task produced no file changes. Check Repo or Pending for other changes.",
    weekly: "Weekly",
    fiveHours: "5h",
    boardHeader: "Effort · Next task",
    refreshQuotasTitle: "Refresh official quotas",
    localTag: "Local",
    disconnected: "Disconnected",
    noCloudQuota: "No cloud quota",
    quotaUnavailable: "Quota unavailable",
    minLeftPrefix: "Min ",
    leftPrefix: "",
    leftSuffix: "% left",
    reserveOfficialQuota: "Reserve official quota",
    off: "Off",
    reserveHint:
      "Pauses new calls once at or below reserve; auto-dispatch skips it. Checked against snapshots; a single call may still dip below.",
    agyReserveSuffix: " CLI default checks the lowest across all groups.",
    deepseekBoardNote:
      "This Harness account channel does not report official remaining quota.",
    localBoardNote: "Supports text Q&A only; reasoning is off.",
    effortDefault: "Default",
    effortNotAdjustable: "N/A",
    switchModelTitle: "Switch model · {name}",
  },
  "zh-CN": {
    appTitle: "Relay · 智能体工作台",
    connecting: "正在连接 Relay…",
    cannotConnect: "无法连接 Relay，请启动服务",
    reconnecting: "本地连接已断开，正在重连…",
    copyCode: "复制代码",
    copied: "已复制",
    collapseSidebar: "折叠侧栏",
    expandSidebar: "展开侧栏",
    newChatBtn: "新建对话",
    newChatDefault: "新对话",
    searchHistoryPlaceholder: "搜索历史记录",
    projectsCap: "项目",
    viewArchived: "查看归档",
    newProjectTitle: "新建项目",
    archivedSuffix: " · 已归档",
    renamePrompt: "项目名称",
    rename: "重命名",
    restore: "恢复",
    archive: "归档",
    historyCap: "历史对话",
    ctxBadgeTitle: "估算上下文 {used} tokens · {threshold} 自动压缩",
    unpin: "取消置顶",
    pin: "置顶",
    deleteChatConfirm: "确认删除此对话和界面中的任务记录？",
    deleteChat: "删除对话",
    agentsCap: "智能体",
    redetect: "重新检测",
    statusRunning: "运行中",
    statusOnline: "在线",
    statusOffline: "离线",
    moveUpAgent: "上移{name}",
    moveDownAgent: "下移{name}",
    geminiWebTitle: "在浏览器中打开，不发送 Relay 消息",
    geminiWeb: "Gemini 网页版",
    userLabel: "用户",
    themeTitle: "主题",
    settingsTitle: "设置",
    projectFallback: "项目",
    pendingApprovalsTag: "待审批 {count}",
    sharedMemoryTitle: "共享记忆",
    toggleWorkspaceTitle: "显示或隐藏工作区",
    welcomeTitle: "今天，一起完成什么？",
    welcomeSub: "选择智能体，或用 @ 邀请它们一起协作",
    startNewChat: "开始新对话",
    copyMessageTitle: "复制消息",
    resendMessageTitle: "按当前模式重新发送（不含附件）",
    resendMessageConfirm: "按当前模式重新发送这条消息？附件需重新添加。",
    waitingReply: "正在等待回复…",
    noReplyBody: "未收到正文",
    execLog: "执行日志",
    relayLocalSummary: "Relay · 本地汇总",
    latestMessages: "最新消息",
    repoUncommitted: "原项目有 {count} 项未提交 · 查看",
    switchReadOnly: "切换只读",
    dangerNextFull: "下次发送使用全权限 · 开发执行者可联网并修改副本外文件",
    dangerActiveFull: "全权限任务运行中 · 可能修改副本外的文件",
    turnOff: "关闭",
    parallelPrefix: "并行 · ",
    startBtn: "开始",
    handoffNextTo: "下一步交给 {name}",
    pauseAfterStage: "阶段后暂停",
    fullAllowedBadge: "⚠ 已放行",
    stopGeneratingTitle: "停止生成",
    stopBtn: "停止",
    pendingQueueCount: "待发布排队 · {count}",
    pauseQueue: "暂停队列",
    fullAccessTag: "全权限",
    moveUpMsgTitle: "上移消息",
    moveDownMsgTitle: "下移消息",
    cancelQueueTitle: "取消排队",
    composerPlaceholder: "输入消息，使用 @ 指定智能体…",
    attachLimitError: "单个附件不能超过 3 MB",
    attachTitle: "添加附件 · 文本 24 KB 内，图片 3 MB 内仅 Codex",
    mentionTitle: "提及智能体",
    workModeAria: "工作模式",
    autoParallelTooltip:
      "智能分工会拆分独立任务。强制并行可为单项任务增加复核。每位成员分别消耗额度。",
    smartRoute: "智能分工",
    plannedRoute: "规划并分派",
    rulesRoute: "规则分工",
    planner: "规划模型",
    defaultPlanner: "自动 · 优先 Codex",
    workerPool: "执行模型池",
    workerHelp:
      "可在模型列表中为执行者选轻量型号。本地优先处理短文本与新文件草稿。规划者负责难题，默认不参与常规执行。每次调用单独计入用量。",
    allWorkers: "自动选择",
    planHint:
      "强模型规划与终审。前置结果齐全、执行者空闲即可开工，完成一项保存一项。",
    rulesHint: "按清单或分号拆分独立任务，使用本地规则分配。各路分别消耗额度。",
    bypassHint: "图片或全权限任务采用直接调度，跳过规划调用。",
    parallelSplit: "强制并行",
    singleRoute: "单路调度",
    selectModelTitle: "选择模型",
    contextMgmtTitle: "上下文管理",
    addToQueueTitle: "加入待发布队列",
    sendTitle: "发送",
    permBtnTitle: "查看与切换文件权限",
    permFullOnce: "⚠ 全权限 · 仅本次",
    permWrite: "副本开发 · 确认后写回",
    permReadOnly: "只读模式",
    restoreApproval: "恢复审批",
    nextFullAccess: "下一条开启全权限",
    enableFullAccess: "开启全权限",
    composerHint: "Enter 发送 · Shift + Enter 换行",
    workspaceHeader: "工作区",
    layoutTitle: "布局设置",
    maximizeOrRestoreTitle: "最大化或还原",
    hidePanelTitle: "隐藏面板",
    viewModalBtn: "窗口查看",
    gitCheckFailed: "Git 检查失败",
    gitUncommittedCount: "{count} 项未提交",
    gitClean: "Git 干净",
    gitChecking: "检查中",
    pendingBatches: " · {count} 批待写回",
    staleBatches: " · {count} 批旧副本",
    backToLatestTask: "返回最新任务",
    taskHistoryAria: "任务记录",
    taskUpgradeHint: "影响本任务所有开发分支 · 原 CLI 沙箱仍生效",
    toolAuditSummary:
      "Relay 收到 {requests} 项工具请求 · 人工审批 {actions} 次",
    lastActivity: "上次活动",
    connectingStatus: "正在连接",
    timeAgoSuffix: "前",
    idleStopWarning: "若无进展，{time}后停止",
    extendWait: "延长等待",
    confirmAccept: "确认验收",
    noNewChangesStopped: "副本没有新变化，已停止重复修复 · {msg}",
    historicalBlockClean: "历史拦截 · 当前工作区已干净",
    historicalBlockBanner:
      "上次任务因未提交变更停止。当前 Git 工作区干净，可重新发送。",
    historyTasksSummary: "历史任务 · {count}",
    emptyTasksTitle: "还没有任务",
    emptyTasksSub: "发送消息后，在这里跟踪进度",
    undoConfirmPrefix: "回滚以下变更？新增文件将被删除。",
    waitingCliOutput: "等待 CLI 输出…",
    savedWritebackToast: "已写回原项目，可在「文件变更 → 原项目」检查并提交",
    committedToast: "已提交到本地 Git · {hash}",
    moreTitle: "更多",
    codexModelIdAria: "Codex 模型 ID",
    loadingOfficialModels: "正在读取官方模型…",
    codexModelPlaceholder: "CLI 默认 · 可填官方模型 ID",
    agentModelAria: "{name} 模型",
    serviceUnavailable: "服务不可用",
    defaultPrefix: "默认 · ",
    cliDefault: "CLI 默认",
    unlistedSuffix: "（未列出）",
    codexQuotaTitle: "Codex {plan} · 官方额度快照",
    checking: "检测中",
    refreshAll: "刷新全部",
    windowFallback: "窗口 {n}",
    hoursUnit: "{n} 小时",
    minutesUnit: "{n} 分钟",
    periodLeft: "{period} · 剩余 {pct}%",
    resetsPrefix: "重置 ",
    resetUnavailable: "重置时间暂不可获取",
    readingQuota: "正在读取额度…",
    unavailable: "暂不可获取",
    updatedQuotaAt: "更新于 {time} · 实际消耗随模型与任务而变",
    agyQuotaTitle: "Antigravity · 官方额度",
    claudeAndGpt: "Claude 与 GPT",
    agyQuotaLine: "{group} · {period}剩余 {pct}",
    allowAllCount: "一键允许当前 {count} 项",
    denyAll: "全部拒绝",
    noPendingApprovals: "当前无待审批工具操作",
    writebackFilesBtn: "写回 {files}",
    awaitingApprovalAgent: "等待审批 · {name}",
    modeCopyDev: "副本开发",
    modeReadOnlyTask: "只读任务",
    workingDirPrefix: "工作目录 · {cwd}",
    approvalEditHint: "可一次允许此执行者在本任务副本内的常规编辑。",
    approvalGeneralHint: "请核对命令、路径和网络目标。扩展权限仅限本轮。",
    allowTurn: "一键允许本轮",
    allowOnce: "一键允许本次",
    deny: "拒绝",
    allowSameForTask: "本任务允许相同操作",
    allowCopyEditsForTask: "本任务允许副本编辑",
    fullForTaskTooltip:
      "仅此任务的开发步骤。立即批准待处理及后续请求，可能改动副本外文件。现有进程仍保留 CLI 沙箱。",
    fullForTask: "本任务全权限",
    fullWarningText:
      "全权限将放行本任务所有开发分支的当前和后续请求，可能修改副本外文件。",
    localNoFileTools: "本地模型没有文件工具，请选择开发智能体",
    permReadTitle: "只读模式 · 适合咨询和审查",
    permReadDesc:
      "支持文件工具的智能体可以查看项目副本。Relay 不会将修改写回原目录。只读不代表离线，云端智能体仍需处理你发送的内容。",
    permWriteTitle: "副本开发 · 适合修改代码",
    permWriteDesc:
      "工作区干净时，允许执行者在独立副本里编辑和测试。核对差异后，在写回窗口点击「确认写回项目」才会修改原文件。",
    permFullTitle: "全权限 · 高风险，仅限下一次任务",
    permFullDesc:
      "仅开发执行者使用。CLI 可以跳过工具确认并访问副本之外的文件、执行命令和联网，可能造成数据泄露或丢失。不能保证原项目只在写回时变化。发送一次后恢复审批。",
    projectDefaultPerm: "当前项目默认权限",
    permNote1:
      "常规模式下，CLI 发起的审批每个任务首次弹窗提醒，后续可在右侧待审批查看。可一次批准本任务的常规副本编辑。已启动的 CLI 切到全权限后免 Relay 审批，原沙箱仍生效。",
    permNote2:
      "本地模型只支持文本问答。群聊并行回复，只有首位执行者可开发。交叉复核需使用副本开发，切换到只读会返回单模型。实际可用工具受各 CLI 权限控制。",
    projectNameLabel: "项目名称",
    projectNamePlaceholder: "我的项目",
    localDirLabel: "本地目录",
    localDirPlaceholder: "留空创建独立 Git 仓库",
    chooseGitRoot: "选择本地 Git 根目录",
    createProjectBtn: "创建项目",
    modelDialogHint:
      "群聊默认并行，也可用 @ 指定成员。交叉复核时所选 CLI 规划并审查，另一位按左侧顺位执行。图片仅支持首位为 Codex。",
    lightThemeBtn: "浅色主题",
    darkThemeBtn: "深色主题",
    layoutSettingsBtn: "布局设置",
    language: "界面语言",
    connectionsAndModels: "连接与模型",
    autoDispatchPrefer: "常规任务偏好",
    quotaAndContext: "额度与上下文",
    autoCompactTokens: "自动压缩阈值 · tokens",
    defaultThresholdLabel: "默认 · {val}",
    settingsCompactNote:
      "达到阈值后压缩本地历史。实际发送量仍受模型窗口和输入预算保护。连接完成后连续 1 小时没有进展才停止，审批不计时。",
    deepseekQuotaNote: "在右侧模型看板展开支持官方额度的通道，可设置保留线。",
    summaryCharLimit: "摘要字符上限（300–8000）",
    saveQuotaMode: "节省额度 · 短问答优先本地",
    settingsPrivacyNote:
      "仅限本机 · 远程访问及 Drive 同步关闭。在线表示可执行文件或模型已检测到，授权以调用结果为准。",
    saveSettings: "保存设置",
    manageAgentsTitle: "管理智能体",
    addManageBtn: "添加 / 管理",
    addAgentBtn: "添加智能体",
    statusConfigured: "已配置",
    statusDetected: "已发现",
    openWebOnlyTitle: "仅打开网页 · {url}",
    welcomeEmptySub:
      "添加账号、本机模型或 API 开始对话，也可以收藏网页版助手。",
    subtitleApiSingle: "API · 单模型",
    subtitleAcpUnverified: "ACP · 待验证",
    channelNoFull: "此通道不支持全权限",
    apiSingleModelBadge: "{model} · 仅单模型",
    noSchedulableMembers: "暂无可调度成员",
    boardEmptyHint: "在左侧添加智能体后，可在这里查看模型和额度。",
    fiveHourLeft: "五小时剩余 {pct}%",
    fiveHourUnknown: "五小时额度未知",
    quotaUnknownShort: "额度未知",
    apiBoardNote: "API · 仅单模型文本问答，可能产生费用。",
    externalAcpBoardNote: "{version} · 使用 CLI 默认模型",
    connTabAccount: "账号 / 本机",
    connTabApi: "API",
    connTabWeb: "网页链接",
    connAddedHeading: "已添加",
    connSetKey: "设置密钥",
    connRemoveTitle: "移除{name}",
    connRemoveConfirm: "从列表中移除「{name}」？历史对话会保留。",
    connSetRunKeyTitle: "设置 {name} 的本次运行密钥",
    connVerifyKeyUrl: "请核对接收密钥的地址 · {url}",
    connApiKeyLabel: "API 密钥",
    connConfirmBtn: "确认",
    connCancelBtn: "取消",
    connAddHeading: "添加智能体",
    connAccountHint:
      "先安装对应 CLI 并在终端完成官方登录，或启动本机 Ollama。Relay 只检测已添加的通道。",
    connAcpWarn:
      "新增 ACP 通道待真机验证。仅添加可信工具，工具自身的沙箱和审批能力可能不同。",
    connAddItemAria: "添加{name}",
    connAddBtn: "添加",
    connAllAdded: "全部内置通道已添加。",
    connDisplayName: "显示名称",
    connModelPlaceholder: "我的模型",
    connWebPlaceholder: "网页版助手",
    connApiBaseUrl: "API 基址",
    connWebUrl: "网页地址",
    connModelId: "模型 ID",
    connKeyOptionalLocal: "本机服务可留空",
    connApiHint1:
      "支持 OpenAI 兼容的 Chat Completions，包括 LM Studio。密钥只在服务内存中保存，重启后需重新设置。",
    connApiHint2:
      "仅限单模型文本问答。发送时会把消息、文本附件和相关上下文交给该服务，可能产生费用。请核对基址。",
    connWebHint:
      "只在浏览器中打开链接，不发送对话、不参与调度。请勿填写带登录信息的地址。",
    connAddTypedBtn: "添加{type}",
    moveUp: "上移",
    show: "显示",
    hide: "隐藏",
    resetDefaultLayout: "恢复默认布局",
    autoCompactEnabled: "自动压缩已开启",
    ctxProgressNote: "本对话历史估算 · 达到 {threshold} 时压缩",
    ctxScopeNote:
      "仅统计 Relay 保留的摘要与近期消息。项目记忆、附件、工具输出及模型内部提示会另占空间。压缩保留原文，不额外调用模型。",
    agentRecentUsage: "各智能体最近用量",
    noUsageYet: "暂无记录",
    unknownWindowLimit: "窗口上限未知",
    switchedToSummary: "已切换为摘要",
    ctxRotationNote:
      "Codex 每次使用临时线程。原生会话达到已知窗口的 75% 时换新。未报告窗口的会话使用本地估算保护，不代表官方额度。",
    compactedStats: "已压缩 {count} 次 · {reason}",
    compactedSummaryThrough: "{time} · 已整理前 {through} 条消息",
    viewChatSummary: "查看本对话摘要",
    projectMemoryBtn: "项目记忆",
    compactedToast: "已压缩当前对话，下次从摘要继续",
    compactNowBtn: "立即压缩",
    stageSummaryLocal: "阶段摘要 · 本地截取",
    viewAndCompactCtx: "查看与压缩上下文",
    clearMemoryConfirm: "清空项目记忆及摘要？原始对话保留。",
    clearBtn: "清空",
    disconnectedNativeToast: "下次将新建 CLI 会话",
    disconnectNativeBtn: "断开当前对话原生会话",
    saveMemoryBtn: "保存项目记忆",
    mentionAll: "全部",
    noChangesReviewMsg: "这批文件已处理或状态已变化，请刷新查看。",
    commitExplain:
      "仅提交以上原样写回的文件到本地 Git，不推送。提交后不能使用任务回滚。",
    applyExplain:
      "确认后会将以上变更写入原项目，包含标记为删除的文件。写回与 Git 提交分开进行。",
    selfUpdateNote:
      "Relay 自身的源码更新需停止服务并重新启动，前端改动会在冷启动时重新构建。",
    staleConflictWarning: "旧副本与原项目内容冲突，请基于最新版重新开发。",
    dirtyRepoWarning: "请先检查原项目的未提交变更。",
    confirmLocalCommit: "确认本地提交",
    confirmWriteback: "确认写回项目",
    tabRepo: "原项目",
    tabPending: "待写回",
    tabTask: "本次任务",
    refreshGitTitle: "刷新 Git 状态",
    checkingGit: "正在检查 Git…",
    writtenBackCommitNote: "已写回，提交后可继续开发。",
    dirtyGitHelp: "请在 Git 中检查并提交已有修改，或切换只读。",
    reviewAndCommitWriteback: "检查并提交本次写回",
    protectedNoPreview: "受保护文件，不预览",
    stagedPrefix: "已暂存 · ",
    repoCleanReady: "原项目干净，可以开始副本开发",
    staleConflictBadge: "旧版冲突",
    pendingBadge: "待写回",
    noPendingInProject: "当前项目没有待写回的文件",
    reviewWritebackDetails: "查看写回详情",
    revertChanges: "回滚本次变更",
    committedPrefix: "已提交 · ",
    noTaskFilesMsg:
      "本次任务没有生成文件。已有修改请查看「原项目」和「待写回」。",
    weekly: "每周",
    fiveHours: "5 小时",
    boardHeader: "思考强度 · 下次任务生效",
    refreshQuotasTitle: "刷新官方额度",
    localTag: "本地运行",
    disconnected: "未连接",
    noCloudQuota: "无云端额度",
    quotaUnavailable: "额度暂不可获取",
    minLeftPrefix: "最低剩余 ",
    leftPrefix: "剩余 ",
    leftSuffix: "%",
    reserveOfficialQuota: "保留官方额度",
    off: "关闭",
    reserveHint:
      "达到保留线后暂停新调用，自动调度会跳过。按官方快照判断，单次调用仍可能超过保留线。",
    agyReserveSuffix: "CLI 默认模型按全部组最低值判断。",
    deepseekBoardNote: "当前 Harness 账号通道没有返回官方剩余额度。",
    localBoardNote: "当前仅支持文字问答，思考关闭。",
    effortDefault: "默认",
    effortNotAdjustable: "不可调节",
    switchModelTitle: "切换模型 · {name}",
  },
} as const;

export type I18nKey = keyof (typeof dict)["en"];

export function t(
  lang: Lang,
  key: I18nKey,
  params: Record<string, string | number> = {},
): string {
  const table = dict[lang] || dict.en;
  let text: string = table[key] ?? dict.en[key] ?? key;
  for (const [k, v] of Object.entries(params))
    text = text.replaceAll(`{${k}}`, String(v ?? ""));
  return text;
}

export function agentLabel(
  lang: Lang,
  key: string,
  namesMap?: Record<string, string>,
): string {
  if (key === "codex") return "Codex";
  if (key === "agy") return "Antigravity";
  if (key === "deepseek") return "DeepSeek Harness";
  if (key === "claude") return "Claude Code";
  if (key === "cursor") return "Cursor CLI";
  if (key === "gemini") return "Gemini CLI";
  if (key === "opencode") return "OpenCode";
  if (key === "copilot") return "GitHub Copilot";
  if (key === "local") return lang === "zh-CN" ? "本地模型" : "Local Model";
  return namesMap?.[key] || key;
}

export function agentShortLabel(
  lang: Lang,
  key: string,
  namesMap?: Record<string, string>,
): string {
  return key === "deepseek" ? "DeepSeek" : agentLabel(lang, key, namesMap);
}

export function agentSubtitle(lang: Lang, key: string, info?: any): string {
  if (lang === "zh-CN") {
    return key === "codex"
      ? "编程与审查"
      : key === "agy"
        ? "开发与协作"
        : key === "deepseek"
          ? "Harness"
          : key === "local"
            ? "本机推理"
            : info?.capabilities?.manual
              ? "API · 单模型"
              : "ACP · 待验证";
  }
  return key === "codex"
    ? "Code & Review"
    : key === "agy"
      ? "Dev & Collab"
      : key === "deepseek"
        ? "Harness"
        : key === "local"
          ? "Local Inference"
          : info?.capabilities?.manual
            ? "API · Single Model"
            : "ACP · Unverified";
}

export function isUserAuthor(author?: string): boolean {
  return author === "用户" || author === "User";
}

export function authorAgentKey(author?: string): string {
  if (author === "Codex") return "codex";
  if (author === "Antigravity") return "agy";
  if (author === "DeepSeek Harness") return "deepseek";
  if (author === "本地模型" || author === "Local Model") return "local";
  return "user";
}

export function authorLabel(lang: Lang, author?: string): string {
  if (isUserAuthor(author)) return lang === "zh-CN" ? "用户" : "User";
  if (author === "本地模型" || author === "Local Model")
    return lang === "zh-CN" ? "本地模型" : "Local Model";
  return author || "";
}

const modeLabelsMap: Record<Lang, Record<string, string>> = {
  en: {
    单模型: "Single Model",
    多模型: "Multi-Model",
    交叉复核: "Cross-Review",
    群聊: "Group Chat",
    自动调度: "Auto-Dispatch",
  },
  "zh-CN": {
    单模型: "单模型",
    多模型: "多模型",
    交叉复核: "交叉复核",
    群聊: "群聊",
    自动调度: "自动调度",
  },
};

const modeShortEn: Record<string, string> = {
  单模型: "Single",
  多模型: "Multi-Model",
  交叉复核: "Cross-Review",
  群聊: "Group Chat",
  自动调度: "Auto-Dispatch",
};

export function modeLabel(lang: Lang, mode: string): string {
  return modeLabelsMap[lang][mode] || mode;
}

export function modeShortLabel(lang: Lang, mode: string): string {
  if (lang === "zh-CN") return mode;
  return modeShortEn[mode] || mode;
}

export function routeLabel(lang: Lang, kind: string, write: boolean) {
  const label: Record<string, string[]> = {
    planner: ["Plan & assign", "规划与分配"],
    finalReview:["Final review","最终审核"],
    light: ["Local execution", "本地执行"],
    draft: ["File draft", "文件草稿"],
    execution: ["Execution", "分工执行"],
    implementation: ["Implementation", "开发执行"],
    complex: ["Complex", "复杂任务"],
    text: ["Short text", "轻量文本"],
    ui: ["Interface", "界面"],
    checks: ["Tests / docs", "测试与文档"],
    code: ["Code", "开发"],
    general: ["General", "常规"],
    review: ["Review", "独立复核"],
  };
  const zh = lang === "zh-CN";
  return (
    (label[kind] || label.general)[zh ? 1 : 0] +
    " · " +
    (write ? (zh ? "副本开发" : "Edit") : zh ? "只读" : "Read-only")
  );
}
export function modeHint(lang: Lang, mode: string): string {
  if (lang === "zh-CN") {
    if (mode === "交叉复核")
      return "单一任务接力复核 · 所选模型规划和审查，另一位执行开发和测试。";
    if (mode === "自动调度") return t(lang, "planHint");
    if (mode === "群聊")
      return "不指定 @ 将并行发送给所有可用成员，各自计费或消耗额度。仅主执行可编辑。";
    if (mode === "多模型")
      return "按顺位分配独立子任务，每位成员使用独立副本。全部忙碌时排队。";
    return "";
  }
  if (mode === "交叉复核")
    return "Single-task relay · selected model plans and reviews; the next implements and tests.";
  if (mode === "自动调度") return t(lang, "planHint");
  if (mode === "群聊")
    return "Without @ mentions, sends in parallel to all eligible members (each uses its own quota). Only the lead can edit.";
  if (mode === "多模型")
    return "Splits independent tasks across idle agents in sidebar order. Each works in its own copy.";
  return "";
}

export function panelTitle(lang: Lang, index: number): string {
  const list =
    lang === "zh-CN"
      ? ["任务进度", "文件变更", "实时终端", "待审批", "模型看板"]
      : [
          "Task Progress",
          "Changes",
          "Live Terminal",
          "Approvals",
          "Model Board",
        ];
  return list[index] || "";
}

export function dialogTitle(lang: Lang, id: DialogId): string {
  const map: Record<Exclude<DialogId, "">, [string, string]> = {
    settings: ["Workbench Settings", "工作台设置"],
    models: ["Select Model", "选择模型"],
    layout: ["Layout Settings", "布局设置"],
    context: ["Chat Context", "对话上下文"],
    memory: ["Shared Memory", "共享记忆"],
    newProject: ["New Project", "新建项目"],
    permissions: ["File Permissions", "文件权限"],
    approvals: ["Pending Approvals", "待审批窗口"],
    writeback: ["Write Back to Repo", "写回项目"],
    commit: ["Commit to Local Git", "提交到本地 Git"],
    diff: ["File Diff", "文件差异"],
    connections: ["Manage Agents", "管理智能体"],
  };
  if (!id) return "";
  return lang === "zh-CN" ? map[id][1] : map[id][0];
}

const stateEn: Record<string, string> = {
  待执行: "Pending",
  执行中: "Running",
  等待审批: "Awaiting Approval",
  已完成: "Completed",
  未验证: "Unverified",
  未执行: "Not Run",
  已停止: "Stopped",
  已中断: "Interrupted",
  权限受阻: "Permission Blocked",
  失败: "Failed",
  部分完成: "Partial",
  已暂停: "Paused",
  暂停中: "Pausing",
  等待验收: "Ready for Review",
  已验收: "Accepted",
  已应用: "Written Back",
  已提交: "Committed",
  已回滚: "Reverted",
  修复未推进: "No Progress",
};

export function stateLabel(lang: Lang, state: string): string {
  if (lang === "zh-CN") return state;
  return stateEn[state] || state;
}

const stepEn: Record<string, string> = {
  独立执行: "Single Run",
  制定方案: "Plan",
  执行开发: "Implement",
  审查修改: "Review Changes",
  自动化测试: "Automated Tests",
  最终报告: "Final Report",
  修复问题: "Fix Issues",
  群聊并行: "Group Parallel",
  自动调度: "Auto-Dispatch",
  顺位执行: "Ordered Run",
  主执行: "Lead Execution",
  方案复核: "Plan Review",
  边界检查: "Edge Case Check",
  验收清单: "Acceptance Checklist",
  独立复核: "Independent Review",
  请求交接: "Handoff Request",
};

export function stepLabel(lang: Lang, title: string): string {
  if (lang === "zh-CN") return title;
  return stepEn[title] || title;
}

const fileKindEn: Record<string, string> = {
  新增: "Added",
  修改: "Modified",
  删除: "Deleted",
  未跟踪: "Untracked",
  冲突: "Conflict",
};

export function fileKindLabel(lang: Lang, kind: string): string {
  if (lang === "zh-CN") return kind;
  return fileKindEn[kind] || kind;
}

const approvalKindMap: Record<string, [string, string]> = {
  command: ["Run command", "执行命令"],
  fileChange: ["File change", "文件变更"],
  permissions: ["Turn permissions", "本轮扩展权限"],
};

const approvalKindTextEn: Record<string, string> = {
  执行命令: "Run command",
  文件变更: "File change",
  本轮扩展权限: "Turn permissions",
  工具调用: "Tool call",
};

const approvalKindTextZh: Record<string, string> = {
  "Run command": "执行命令",
  "File change": "文件变更",
  "Turn permissions": "本轮扩展权限",
  "Tool call": "工具调用",
};

export function approvalKindLabel(
  lang: Lang,
  kind: string,
  type?: string,
): string {
  if (type && approvalKindMap[type]) {
    return lang === "zh-CN"
      ? approvalKindMap[type][1]
      : approvalKindMap[type][0];
  }
  return lang === "zh-CN"
    ? approvalKindTextZh[kind] || kind
    : approvalKindTextEn[kind] || kind;
}

const statusVersionsMap: Record<string, [string, string]> = {
  正在检测: ["Detecting...", "正在检测"],
  "Detecting...": ["Detecting...", "正在检测"],
  不可用: ["Unavailable", "不可用"],
  Unavailable: ["Unavailable", "不可用"],
  "Harness CLI 不可用": ["Harness CLI unavailable", "Harness CLI 不可用"],
  "Harness CLI unavailable": ["Harness CLI unavailable", "Harness CLI 不可用"],
  本地服务未启动: ["Local service not running", "本地服务未启动"],
  "Local service not running": ["Local service not running", "本地服务未启动"],
  "API · 仅手动调用": ["API · Manual only", "API · 仅手动调用"],
  "API · Manual only": ["API · Manual only", "API · 仅手动调用"],
  请重新输入本次运行密钥: [
    "Re-enter API key for this run",
    "请重新输入本次运行密钥",
  ],
  "Re-enter API key for this run": [
    "Re-enter API key for this run",
    "请重新输入本次运行密钥",
  ],
};

export function statusVersionLabel(lang: Lang, version: string): string {
  if (!version) return "";
  const match = statusVersionsMap[version];
  if (match) return lang === "zh-CN" ? match[1] : match[0];
  let m: RegExpMatchArray | null;
  if ((m = version.match(/^(?:未找到 |Not found: )(.+)$/)))
    return lang === "zh-CN" ? `未找到 ${m[1]}` : `Not found: ${m[1]}`;
  if ((m = version.match(/^(.+) · (?:待会话验证|Pending session check)$/)))
    return lang === "zh-CN"
      ? `${m[1]} · 待会话验证`
      : `${m[1]} · Pending session check`;
  if (
    (m = version.match(/^(.+) · (?:未确认 ACP 支持|ACP support unconfirmed)$/))
  )
    return lang === "zh-CN"
      ? `${m[1]} · 未确认 ACP 支持`
      : `${m[1]} · ACP support unconfirmed`;
  return version;
}

const contextReasonsMap: Record<string, [string, string]> = {
  历史达到阈值: ["History reached threshold", "历史达到阈值"],
  "History reached threshold": ["History reached threshold", "历史达到阈值"],
  手动压缩: ["Manual compaction", "手动压缩"],
  "Manual compaction": ["Manual compaction", "手动压缩"],
  原生会话保护: ["Native session guard", "原生会话保护"],
  "Native session guard": ["Native session guard", "原生会话保护"],
};

export function contextReasonLabel(lang: Lang, reason: string): string {
  const match = contextReasonsMap[reason];
  if (!match) return reason;
  return lang === "zh-CN" ? match[1] : match[0];
}

const meterSourcesMap: Record<string, [string, string]> = {
  "Codex 最近一次调用": ["Codex latest turn", "Codex 最近一次调用"],
  "Codex latest turn": ["Codex latest turn", "Codex 最近一次调用"],
  "ACP 会话用量": ["ACP session usage", "ACP 会话用量"],
  "ACP session usage": ["ACP session usage", "ACP 会话用量"],
  "Ollama 本次输入与输出": [
    "Ollama current input/output",
    "Ollama 本次输入与输出",
  ],
  "Ollama current input/output": [
    "Ollama current input/output",
    "Ollama 本次输入与输出",
  ],
  "Relay 估算": ["Relay estimate", "Relay 估算"],
  "Relay estimate": ["Relay estimate", "Relay 估算"],
};

export function meterSourceLabel(lang: Lang, source: string): string {
  const match = meterSourcesMap[source];
  if (!match) return source;
  return lang === "zh-CN" ? match[1] : match[0];
}

export function projectNameLabel(lang: Lang, name?: string): string {
  if (!name) return t(lang, "projectFallback");
  if (name === "默认项目" || name === "Default Project")
    return lang === "zh-CN" ? "默认项目" : "Default Project";
  return name;
}

export function chatTitleLabel(lang: Lang, title?: string): string {
  if (!title) return t(lang, "newChatDefault");
  if (title === "新对话" || title === "New Chat")
    return lang === "zh-CN" ? "新对话" : "New Chat";
  return title;
}

const effortLevels: Record<string, [string, string]> = {
  none: ["None", "无"],
  off: ["Off", "关闭"],
  low: ["Low", "低"],
  medium: ["Medium", "中"],
  high: ["High", "高"],
  xhigh: ["Extra High", "很高"],
  max: ["Max", "最高"],
  ultra: ["Ultra", "极高"],
  persistent: ["Persistent", "持续"],
};

export function effortLabel(lang: Lang, level: string): string {
  const entry = effortLevels[level];
  if (!entry) return level;
  return lang === "zh-CN" ? entry[1] : entry[0];
}

export function formatTime(lang: Lang, ms: number): string {
  return new Date(ms).toLocaleTimeString(localeOf(lang), {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatShortDateTime(
  lang: Lang,
  value: number | string,
): string {
  return new Date(value).toLocaleString(localeOf(lang), {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatDateTime(lang: Lang, value: number | string): string {
  return new Date(value).toLocaleString(localeOf(lang));
}

export function formatDuration(lang: Lang, ms: number): string {
  const sec = ms>0&&ms<1000?(ms/1000).toFixed(2):Math.round(ms / 1000);
  return lang === "zh-CN" ? `${sec} 秒` : `${sec}s`;
}

export function formatFilesCount(lang: Lang, count: number): string {
  if (lang === "zh-CN") return `${count} 个文件`;
  return `${count} ${count === 1 ? "file" : "files"}`;
}
