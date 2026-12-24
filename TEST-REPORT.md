# Relay Desktop 1.3.0 Test Report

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
