# Relay Desktop

English | [简体中文](README.zh-CN.md)

Local multi-agent workbench for Windows and macOS. Conversations, projects, and approvals stay on your machine; anything sent to cloud models goes to the corresponding provider.

Relay defaults to English and includes a live **Language** switcher (**English | 简体中文**) in **Settings**.

## First Run

Fresh installs start with an empty agent sidebar. Open **Agents → Add / Manage** to choose how to connect. Upgrading an existing installation preserves the four legacy channels and their order. Removing a connection never uninstalls CLIs, signs out of official accounts, or deletes chat history. Members can be changed once active tasks and the queue are idle.

- **Account / Local** — Install the official CLI separately and sign in through it first, then add it in Relay (Ollama only needs the local service running). Relay never asks for account passwords. Click refresh after installing or signing in. Discovering a CLI only confirms the executable exists on your machine; login and model availability are verified when requests run.
- **API** — Enter a display name, an OpenAI-compatible Chat Completions base URL, a model ID, and an API key (e.g., LM Studio uses `http://127.0.0.1:1234/v1`). Non-loopback URLs require HTTPS and a key. Keys stay strictly in the running server process memory and must be re-entered under **Set Key** after restart. API connections support Single Model text Q&A only (no Group Chat, handoff, or Auto-Dispatch). Requests include relevant history, project memory, and text attachments; third-party providers may bill you.
- **Web Link** — Save a name and HTTPS URL for a web-based assistant. Clicking opens it in your browser; Relay sends no messages, memory, or attachments. Use a homepage URL without embedded tokens or credentials.

| Channel | Local Tool | Capability & Notes |
| --- | --- | --- |
| Codex, Antigravity, DeepSeek Harness | `codex`, `agy`, `dsh` | Primary coding channels |
| Local Model | Ollama | Local text Q&A |
| Claude Code | `claude-agent-acp` | Requires separate ACP bridge |
| Cursor CLI | `cursor-agent acp` | ACP |
| Gemini CLI | `gemini --acp` | Accepts `--experimental-acp` when confirmed by CLI help |
| OpenCode | `opencode acp` | ACP |
| GitHub Copilot CLI | `copilot --acp --stdio` | ACP |

The five additional ACP adapters passed offline stdio protocol tests; real CLI versions, logins, and platform behavior still need live verification. They use each CLI's default model, start fresh sessions per call, and do not support full access. Install only trusted tools: Relay rejects incoming write requests during read-only steps and checks copy diffs, but cannot restrict out-of-band actions a tool takes outside the protocol.

## macOS Quick Start

1. Install Node.js 26.13.1+ for your architecture and Git. Confirm `node -v` and `git --version` work in Terminal.
2. Extract `Relay-1.2.0-macos.zip` and double-click `Start.command` (or run `zsh Start.command` inside the extracted folder). Relay opens in your default browser; keep the Terminal window open while running. If you use nvm, launch from a terminal with the desired Node version active.
3. Install any CLIs you need and ensure they are on `PATH`. The macOS archive includes prebuilt web assets and the diff bundle; Node.js, Git, and chosen agent CLIs must be installed separately. Data is stored in `~/Library/Application Support/Relay/Data`. Run `zsh Stop.command` when idle to exit safely.
4. From source, run `npm ci`, `npm start`, and `npm stop`. Run `npm run package:mac` to build the macOS browser ZIP. Currently unsigned and unnotarized with no native `.app` bundle. The repo includes a manually triggered Windows/macOS test workflow (`.github/workflows/platforms.yml`) that does not auto-publish.

## Windows Quick Start

1. Install **Git for Windows**. Windows 10/11 x64 requires **.NET Framework 4.8** and the [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/).
2. Extract the full `Relay-1.2.0-win-x64.zip` archive into a writable directory and double-click **Relay.exe**. The portable build bundles a Node.js runtime. Closing the window keeps tasks running in the background; double-click the tray icon to restore, or right-click **Quit Relay** when idle. The executable is unsigned.
3. Configure the agents you want to use via **Add / Manage**. Installed `codex` and `agy` binaries should be discoverable via `PATH`. Optionally install Node.js 26.13.1+ and run **Install-Agents.cmd** to install standalone Codex CLI and DeepSeek Harness packages from the lockfile, then sign in through each official CLI. Antigravity must be installed separately. Start the local Ollama service before using local models. Unconfigured agents appear as offline.
4. For your first run, open an empty project, pick an online agent, and send a read-only question. Enable write permissions only on trusted projects. **Full access for task** immediately allows the current and subsequent requests in development steps, which may access the network and edit files outside the copy; existing CLI sandboxes still apply, and the next task resets back to approval mode. Clicking **Allow once** in the approval modal takes effect immediately, and follow-up requests for the same task remain visible on the right. Writeback and Git commit are authorized separately.

From source, double-click `Start.cmd` to open the [web interface](http://127.0.0.1:32741); `Stop.cmd` stops tasks and the server. Run `npm ci`, `npm run build`, and `npm run desktop` to build `desktop/bin/Relay.exe`. Run `npm run package:win` on Windows x64 with officially signed Node.js 26.13.1 to generate the portable archive (fetches a pinned WebView2 SDK from NuGet and verifies its SHA-256). Do not run the source server and portable build simultaneously.

Portable Windows builds store data in `%LOCALAPPDATA%\Relay\Data`; Windows source runs default to `.data`. Do not upload those directories. Relay ships with no sample conversations. The MIT license covers original Relay source code; third-party components and trademarks belong to their respective owners.

## Model Board & Approvals

- Adjust reasoning effort directly in the right-hand **Model Board** (auto-saved for new tasks), or inside the **Select Model** modal (requires saving). Codex lists official model efforts; [Antigravity effort links to model variants](https://antigravity.google/docs/cli/commands/effort/) and re-checks at session start when set to CLI default; DeepSeek uses Harness ACP options. If the current session does not support the chosen level, Relay prompts you to pick another. Local Model does not expose reasoning effort.
- The Model Board summary displays **5h · X% left** (five-hour window only; weekly limits are excluded from the summary, or shows unknown when unavailable). Antigravity matches the selected model's group, or the lowest five-hour value across groups on default. Click any row to expand all quota windows and reset times. Quota reserve limits block new Relay calls across all windows (default off; configurable for Codex and Antigravity). When enabled, stale (>10 min), missing, or at-reserve snapshots pause new calls until refreshed or adjusted. Single requests and external usage can still dip below the reserve line. DeepSeek currently has no official quota snapshot.
- **Pending Approvals** on the right supports per-item and batch decisions; click **Open** to inspect details. Each task pops up the modal once per tab when approvals first arrive, and collapses back to the right panel or top indicator. Batch actions only apply to requests listed at that moment. Task progress counts actual tool requests received and manual approval decisions (batch counts as one). Selecting a historical task updates file diffs and terminal logs.

## Smart split

Auto-Dispatch and Multi-Model default to smart splitting. Write independent work on separate lines or separate it with semicolons. A heading ending in a colon applies to every item. Try this in read-only Auto-Dispatch.

```text
Use one sentence per item:
1. Analyze a concurrency bug in a queue
2. Design an accessible UI button
3. Translate hello world to Chinese
```

- Local rules favor Codex for difficult code, Antigravity for UI, DeepSeek for tests and docs, and Ollama for short text. These are heuristic preferences. Routing checks capabilities, availability, reserve settings and load. Within 10 percentage points of a reserve on a fresh snapshot, another idle channel takes priority.
- Each worker gets its assignment, shared instructions and normal context. History, memory and text attachments may be shared. Each call uses quota. Save mode groups short local work when it fits and skips the optional second opinion on complex tasks. Planning uses no paid API.
- Multi-Model follows sidebar order. Pin each branch with a mention, e.g. `@Codex create a.txt; @Antigravity create b.txt`. When a pinned agent is busy, idle branches start immediately and the busy branch waits its turn. Single Route keeps a request together. Force Parallel adds independent reviewers for unsplit work. @all requests broadcast. Images, full access and detected sequential instructions keep a single writer. Choose Single Route or Cross-Review for implicit dependencies.
- In copy-on-write mode each worker can edit its own copy. Inspect per-branch assignments in Task Progress. Identical changes are deduplicated. Divergent edits to the same path, case aliases, file/directory collisions and failed writers block batch writeback. Workers cannot see sibling edits. Review and test the combined result. Enabling full access mid-task affects all supported development branches in that task.

## Writeback, Commit & Updates

**File Changes** separates original Git status, pending writeback copies across all chats in the project, and files from the selected task. Refreshes on project switch, task status changes, window focus, or manual refresh. Click a file to preview text diffs (protected paths cannot be previewed).

1. After development finishes, review the one-time writeback dialog (re-open from **Pending Writeback** if dismissed). If a file's original contents changed since snapshotting, Relay flags a stale conflict instead of overwriting.
2. After writeback, Git retains uncommitted changes. Only when the entire working tree matches that writeback exactly — with no other edits, staged files, or new commits — does **Original Project** offer **Review & commit writeback**. Confirmation commits locally with Git (no longer reversible via task rollback) and never auto-pushes.
3. Dirty repos block write-mode sends while keeping your draft; switch to read-only to keep chatting.
4. When updating Relay itself, ensure no active tasks or queued items remain, run `Stop.cmd` (or `Stop.command`), then relaunch. Cold startup detects newer frontend sources/configs and rebuilds automatically.

## Work Modes

- **Single Model** — Default mode for new chats. Sending while busy queues items in memory (reorder, pause, start, or cancel; cleared on server restart). Click an agent on the left to target it.
- **Multi-Model** splits independent items in one message and accepts multiple concurrent sends. An agent runs one branch at a time. Queues are reconsidered when a worker finishes.
- **Cross-Review** — Automatically enables copy-on-write dev. Selected planner designs the plan, the next coding agent implements, and the planner reviews. Iterates until `PASS`, stop, failure, or duplicate copy state, then attempts tests and outputs a report.
- **Group Chat** — Without `@` (or with `@all` / `@全部`), dispatches simultaneously to all eligible members (requires at least two). Mention `@Codex`, `@Antigravity`, `@DeepSeek`, `@Local Model`, or any added ACP agent to target specific members. Single Model with `@all` switches back to Group Chat. Only the primary member writes; images require Codex first.
- **Auto-Dispatch** — Picks agents using coding keywords, prompt length, preference, save mode, availability, and available quota. May send to cloud providers. **For local-only material, use a separate project with Single Model → Local Model and do not share summaries with cloud agents.**

## Context & Timeouts

- `≈` shows estimated tokens retained in the current chat. Click the layers button below the composer to view history, compaction timestamp, summary, and last-call usage per agent (separate from subscription remaining quota).
- Auto-compacts around 32,000 tokens (12,000 in save mode; configurable 6,000–128,000 in Settings), or type `/compact`. Summaries are local excerpts and may drop details; keep long-term rules in Project Memory.
- Codex uses ephemeral threads (`thread/start` with `ephemeral=true`). Antigravity and DeepSeek reuse native sessions until ~75% of the known window.
- Connected branches time out only after 1 hour of silence (2 minutes during initialization); timers pause while waiting on approvals. Click **Extend wait** if needed. Occupied or interrupted copy dirs automatically rotate to a new copy on retry while preserving old copies.

## Install & Reproduce

Requires Windows 10/11 (or macOS), Node.js 26.13.1+, npm, and Git. Dependencies pin standalone Codex CLI and DeepSeek Harness; Antigravity CLI and optional ACP CLIs are installed separately.

```powershell
npm.cmd ci
npm.cmd run build
npm.cmd test
.\Start.cmd
```

UI tests additionally require `npx.cmd playwright install chromium`. See `TEST-REPORT.md` for verified checks.

## Ollama

Defaults to `127.0.0.1:11434` (override with `RELAY_OLLAMA_PORT`). On Windows source runs, if `.data/ollama-directory.txt` points to a trusted Ollama folder, port `11458` is used and started only after signature verification. Prefers installed `qwen3.5:4b`. Never auto-downloads models.

## Data & Limitations

SQLite, snapshots, handoff files, and images live in the platform data directory unencrypted without automatic cleanup. Restrict OS account access and avoid public shares or auto-sync folders. Relay exposes no remote access, Drive sync, payment APIs, or brokerage integrations. Never proxy the server to the public internet. See [Architecture & Boundaries](ARCHITECTURE.md) and [Test Report](TEST-REPORT.md).
