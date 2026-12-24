# Architecture, Implementation & Next Steps

English | [简体中文](ARCHITECTURE.zh-CN.md)

## Cross-Platform & Desktop Shells

- **macOS** launches the local server via `Start.command`, opens the UI in the default browser, and stops safely when idle via `Stop.command`. `platform.mjs` unifies CLI discovery, data directory resolution, Git invocation, and process termination (detached process groups with `SIGTERM` followed by `SIGKILL`).
- **Windows** uses WinForms + WebView2 displaying only `127.0.0.1`. `Relay.exe` wakes an existing window via a named event and spawns a standalone Node.js backend process. Closing the window minimizes to the tray; exiting only runs when active tasks, queue, and approvals are empty. Portable builds bundle an explicit manifest including Node.js, WebView2 loaders, and the diff bundle; agent CLIs are installed separately. `desktop/Relay.cs` reads `lang.txt` so native tray menus and dialogs match the selected UI language (`en` default, `zh-CN` switchable).

## Runtime Path

- React 19, TypeScript, Vite, and native CSS render the UI (`src/i18n.ts` and `src/Connections.tsx` handle bilingual copy and agent management). A single Node.js 26 process serves HTTP actions and SSE refresh events using built-in `node:sqlite`, bound strictly to IPv4 loopback with `Host`/origin checks and a custom `x-relay` header. There is no multi-user authentication.
- `i18n.mjs` drives dynamic backend localization (`en` default, `zh-CN` switchable), persisted to `settings.lang` and `lang.txt`.
- `catalog.mjs` defines built-in presets, capabilities, and connection validation. `connections` stores added agents and web links; `agentOrder` holds executable channels only. API keys stay strictly inside private fields on `ChatAPI` (`#key`) — never written to SQLite or returned in API responses. Web links never register execution adapters.
- `adapters.mjs` implements `detect`, `get_status`, `create_session`, `resume_session`, `send_message`, `stream_events`, `cancel_task`, `get_usage`, and `get_capabilities`. Adds `ExternalACP` (Claude Code, Cursor CLI, Gemini CLI, OpenCode, GitHub Copilot CLI) with CLI help-flag confirmation (`acpFlags`) and `ChatAPI` (OpenAI-compatible `/chat/completions`, `redirect: "error"`, manual Single Model only).
- `protocol.mjs` integrates Codex App Server (`thread/start` with `ephemeral=true`), Antigravity ACP, DeepSeek Harness ACP, and external ACP adapters. External ACP adapters run read-only guards rejecting write requests and restrict `session/set_mode` to `agy`. Sensitive directories (`.claude`, `.cursor`, `.copilot`, `.opencode`, `.aws`) are blocked from preview and implicit access.
- `src/Board.tsx` and `src/quota.ts` display **5h · X% left** (excluding weekly limits from summary display while `schedule.mjs` continues enforcing quota reserve limits across all windows) and supported reasoning efforts.
- `src/Changes.tsx` separates original Git status, pending writeback copies across all chats in the project, and selected task files. Commits require `HEAD` to match writeback baseline with exact status and content match; commits run locally with an explicit path list and never auto-push.
- `planner.mjs` selects a read-only planner and validates its JSON decision and work items. Allocation enforces the worker pool, quota, available tools and prompt budgets. No executable model output enters a shell. Drafts become data-only proposals. The server releases the planning slot before reserving execution slots and records each call.
- `routing.mjs` splits requests, estimates difficulty, assigns scarce slots first and groups excess work. `parallel.mjs` prepares separate copies before any worker starts, waits for all branches and rejects conflicting proposals. Only the server can apply a reviewed batch.
- `schedule.mjs` handles all five modes (`Single Model`, `Multi-Model`, `Cross-Review`, `Group Chat`, `Auto-Dispatch`), bilingual `@mentions`/`@all`/`@全部`, and coding keywords. `normalizeAgentOrder` and `extend` strictly match added executable channels.
- `approvals.mjs` holds pending requests in memory only. Batch actions validate all request IDs and task IDs before committing synchronously. `canUpgrade` checks `capabilities(step.agent).full`.
- `activity.mjs` sets independent per-branch silence timers (2 min init, 1 hour execution), paused during approvals.
- `context.mjs` tracks summaries, coverage offsets, and token snapshots (`2,800 B` local, `28,000 B` default, scaling up to `240,000 B` when window >= 100k). Never truncates the current user request.
- `workspace.mjs` manages Git status, temporary indexes, tracked-file snapshots, and copy rotation on Windows `EPERM`.

## Boundaries

1. Multi-model and auto-dispatch run concurrently when agents are idle, each with its own tracked-file copy. Copy isolation does not replace OS sandboxes or CLI permissions. Only use on trusted repositories; never run real financial trading.
2. Copy limit is 150 MB; diffs cover up to 100 UTF-8 text files (~500 KB each). No binaries, symlinks, submodules, or git staging inside copies. Writeback/rollback are pre-checked but not atomic across multiple files.
3. CLI discovery means the executable exists on `PATH`, not verified login or quota. Images (max 3 MB PNG/JPEG/WebP, 8 MB total request) require Codex first. Text attachments max 24 KB.
4. Pause waits for the current stage boundary. Terminal is an event/log viewer (max 28,000 chars), not an interactive shell.
5. State is stored as a single JSON record in SQLite without automatic cleanup.

## Roadmap

Continue refining CLI permission forms and single-branch cancellation, atomic multi-file writeback, optional Git worktrees, structured test parsing, incremental snapshots, pagination, and opt-in cleanup.

## Icons

Relay artwork is original. Third-party agents use text labels only; product names and trademarks belong to their respective owners with no official affiliation.
