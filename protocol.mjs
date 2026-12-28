import { windows, terminate } from "./platform.mjs";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import path from "node:path";
import fs from "node:fs";
import { t } from "./i18n.mjs";

const pretty = (x) => (typeof x === "string" ? x : JSON.stringify(x, null, 2));
const clientInfo = { name: "relay", version: "1.5.0", title: "Relay" };
function rpc(exe, args, opts, run, notify, request, emit) {
  const child = (run.child = spawn(exe, args, {
    windowsHide: process.env.RELAY_HIDDEN_HOST !== "1",
    detached: !windows,
    stdio: "pipe",
    ...opts,
  }));
  const calls = new Map();
  let seq = 0,
    closed = false,
    err = "",
    rejectClose;
  const lost = new Promise((_, reject) => (rejectClose = reject));
  lost.catch(() => {});
  function close(reason) {
    if (closed) return;
    closed = true;
    for (const call of calls.values()) call.reject(reason);
    calls.clear();
    rejectClose(reason);
  }
  const write = (packet) => {
    if (!closed && child.stdin.writable)
      child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...packet }) + "\n");
  };
  child.on("error", close);
  child.stdin.on("error", close);
  child.on("close", (code) =>
    close(Error(t("cliClosed", { code, err: err.slice(-400) }))),
  );
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (d) => {
    if (/token|bearer|authorization:|secret/i.test(d)) return;
    err = (err + d).slice(-1500);
    if (!d.includes('"level":"WARN"') && /error|failed|denied/i.test(d))
      emit({ log: d.slice(-800) });
  });
  createInterface({ input: child.stdout }).on("line", (line) => {
    let pkt;
    try {
      pkt = JSON.parse(line);
    } catch {
      return;
    }
    const { id, method, params = {}, error, result } = pkt;
    if (method && id != null) {
      run.touch?.();
      Promise.resolve()
        .then(() => request(method, params))
        .then((result) => write({ id, result }))
        .catch((e) =>
          write({ id, error: { code: -32601, message: e.message } }),
        );
    } else if (method) {
      try {
        notify(method, params);
      } catch (e) {
        close(e);
      }
    } else if (calls.has(id)) {
      const c = calls.get(id);
      calls.delete(id);
      run.touch?.();
      if (error) c.reject(Error(error.message || t("rpcFailed")));
      else c.resolve(result);
    }
  });
  return {
    lost,
    send: (method, params) => write({ method, params }),
    call(method, params) {
      if (closed) return lost;
      return new Promise((resolve, reject) => {
        const id = ++seq;
        calls.set(id, { resolve, reject });
        write({ id, method, params });
      });
    },
    end() {
      child.stdin.end();
      const grace = setTimeout(() => {
        if (child.exitCode == null && !child.killed) terminate(child);
      }, 3000);
      grace.unref();
      run.child = null;
    },
  };
}

export async function codexDecision(method, p, ask, item) {
  const decide = async (kind, detail, type = kind) =>
    await ask({
      kind,
      type,
      detail: pretty(detail),
      cwd: p.cwd,
      reason: p.reason,
      sensitive:
        !!p.networkApprovalContext ||
        (type !== "command" && type !== "fileChange") ||
        !!p.grantRoot,
    });
  switch (method) {
    case "item/commandExecution/requestApproval":
      return {
        decision: (await decide(
          t("approvalCommand"),
          p.command ||
            p.networkApprovalContext ||
            p.commandActions ||
            item ||
            p.kind,
          "command",
        ))
          ? "accept"
          : "decline",
      };
    case "item/fileChange/requestApproval":
      return {
        decision: (await decide(
          t("approvalFileChange"),
          item?.changes || p.grantRoot || p.itemId,
          "fileChange",
        ))
          ? "accept"
          : "decline",
      };
    case "item/permissions/requestApproval":
      return {
        permissions: (await decide(
          t("approvalTurnPermissions"),
          p.permissions,
          "permissions",
        ))
          ? p.permissions
          : {},
        scope: "turn",
      };
    case "mcpServer/elicitation/request": {
      if (p.mode === "url" || p.requestedSchema?.required?.length)
        return { action: "decline", content: null };
      const allow = await decide(
        "MCP · " + p.serverName,
        p.message || p.serverName,
        "mcp",
      );
      return {
        action: allow ? "accept" : "decline",
        content: allow ? {} : null,
      };
    }
    default:
      throw Error(t("unsupportedRequest", { method }));
  }
}
export function fatalItem(i) {
  return (
    i.status === "failed" &&
    (i.type === "fileChange" ||
      (i.type === "commandExecution" &&
        (i.exitCode == null ||
          /Failed to create (?:unified exec )?process|provisioning service/i.test(
            i.aggregatedOutput || "",
          ))))
  );
}
export function codexOptions(o) {
  return {
    cwd: o.cwd,
    ephemeral: true,
    approvalPolicy: o.full ? "never" : "on-request",
    approvalsReviewer: "user",
    sandbox: o.full
      ? "danger-full-access"
      : o.write
        ? "workspace-write"
        : "read-only",
    ...(o.model ? { model: o.model } : {}),
  };
}
export async function codexTurn(exe, o, run, emit) {
  const items = new Map(),
    parts = new Map();
  let finish,
    usage,
    sid,
    failure = "",
    refused = false;
  const done = new Promise((resolve) => (finish = resolve));
  const prompt = async (detail) => {
    if (!o.write && (detail.type === "fileChange" || detail.kind === "文件变更")) {
      refused = true;
      emit({ log: t("logReadOnlyBlockedFile") });
      return false;
    }
    const yes = await run.ask(detail);
    if (!yes) refused = true;
    return yes;
  };
  const stream = (id, text) => {
    parts.set(id, text);
    emit({ text: [...parts.values()].join("\n\n") });
  };
  // Standalone CLI must not reuse an unrelated desktop app's runtime or IPC handles.
  const env = { ...process.env };
  for (const name of [
    "CODEX_APP_RUNTIME_CLI_PATH",
    "CODEX_APP_TOOLS_PIPE_PATH",
    "CODEX_WINDOWS_REGISTERED_CORE",
    "CODEX_POWERSHELL_PATH",
    "CODEX_MCP_PARENT_BINDING",
    "CODEX_MCP_PARENT_PID",
  ])
    delete env[name];
  const api = rpc(
    exe,
    ["app-server", "--stdio"],
    { cwd: o.cwd, env },
    run,
    (method, p) => {
      if (/^(item|turn)\/|^thread\/tokenUsage/.test(method)) run.touch?.();
      if (method === "thread/tokenUsage/updated") {
        if (Number.isFinite(p.tokenUsage?.last?.totalTokens))
          emit({
            meter: {
              used: p.tokenUsage.last.totalTokens,
              size: p.tokenUsage.modelContextWindow,
              source: t("meterCodexLast"),
            },
          });
        const u = p.tokenUsage?.total ?? p.tokenUsage?.last;
        if (u)
          usage = {
            input_tokens: u.inputTokens,
            output_tokens: u.outputTokens,
            cached_input_tokens: u.cachedInputTokens,
          };
      }
      if (method === "item/agentMessage/delta")
        stream(p.itemId, (parts.get(p.itemId) || "") + p.delta);
      if (method === "item/started" || method === "item/completed") {
        const i = p.item;
        if (!i || i.type === "reasoning") return;
        items.set(i.id, i);
        if (i.type === "agentMessage" && i.text) stream(i.id, i.text);
        else if (i.type !== "userMessage")
          emit({
            log: [
              method,
              i.type,
              i.status,
              i.command || i.tool || "",
              i.aggregatedOutput?.slice(-2400),
            ]
              .filter(Boolean)
              .join(" · "),
          });
        if (i.status === "declined") refused = true;
        if (fatalItem(i))
          failure = i.aggregatedOutput?.slice(-500) || t("codexFatalCommand");
      }
      if (method === "error" && !p.willRetry)
        failure = p.error?.message || t("codexExecFailed");
      if (method === "turn/completed") finish(p.turn);
    },
    (method, p) => codexDecision(method, p, prompt, items.get(p.itemId)),
    emit,
  );
  try {
    await api.call("initialize", { clientInfo });
    api.send("initialized", {});
    const config = codexOptions(o);
    const r = await api.call("thread/start", config);
    if (r.thread?.ephemeral !== true) throw Error(t("codexNoEphemeral"));
    run.touch?.(true);
    sid = r.thread.id;
    if (!o.full && r.sandbox?.type === "dangerFullAccess")
      throw Error(t("codexNoSandbox"));
    emit({
      log: t("codexAppServerLog", { model: r.model, sandbox: config.sandbox }),
    });
    await api.call("turn/start", {
      threadId: sid,
      ...(o.effort ? { effort: o.effort } : {}),
      input: [
        { type: "text", text: o.prompt },
        ...o.images.map((path) => ({ type: "localImage", path })),
      ],
    });
    const turn = await Promise.race([done, api.lost]);
    if (refused) throw Error(t("permissionDeniedNotAuthorized"));
    if (failure || turn.status !== "completed")
      throw Error(turn.error?.message || failure || turn.status);
    const text = [...parts.values()].join("\n\n").trim();
    if (!text) throw Error(t("codexNoText"));
    return { text, usage,toolCalls:[...items.values()].filter(i=>/commandExecution|fileChange|ToolCall|webSearch|imageView|imageGeneration/i.test(i.type)).length };
  } finally {
    api.end();
  }
}

// Only classify structured file tools. A display title alone never authorizes a tool.
export function workspaceAccess(tool, cwd, write) {
  if (!cwd || !["read", "search", "edit"].includes(tool.kind)) return;
  const edit = tool.kind === "edit";
  if (edit && !write) return;
  const input = tool.rawInput;
  if (!input || typeof input !== "object" || Array.isArray(input)) return;
  const pathKeys = [
    "path",
    "file_path",
    "filePath",
    "AbsolutePath",
    "TargetFile",
    "SearchPath",
  ];
  const allowed = edit
    ? [
        "content",
        "old_string",
        "new_string",
        "replace_all",
        "CodeContent",
        "Overwrite",
      ]
    : [
        "offset",
        "limit",
        "StartLine",
        "EndLine",
        "pattern",
        "query",
        "Query",
        "case_sensitive",
      ];
  if (
    !Object.keys(input).every(
      (k) =>
        pathKeys.includes(k) ||
        (allowed.includes(k) &&
          ["boolean", "string", "number"].includes(typeof input[k])),
    )
  )
    return;
  const paths = pathKeys
    .filter((k) => Object.hasOwn(input, k))
    .map((k) => input[k]);
  if (
    !paths.length ||
    !Array.isArray(tool.locations ?? []) ||
    !Array.isArray(tool.content ?? [])
  )
    return;
  for (const x of tool.locations ?? []) paths.push(x?.path);
  for (const x of tool.content ?? []) {
    if (x?.type !== "diff" || x.newText == null) return;
    paths.push(x.path);
  }
  for (const name of paths) {
    if (
      typeof name !== "string" ||
      !name ||
      /[\0*?<>|"~%$]|^[/\\]{2}|(^|[\\/])\.\.([\\/]|$)/.test(name)
    )
      return;
    const relative = path.relative(cwd, path.resolve(cwd, name));
    if (!relative && tool.kind === "search") continue;
    if (!relative || path.isAbsolute(relative) || relative.includes(":"))
      return;
    let current = cwd;
    for (const part of relative.split(path.sep)) {
      if (
        /[. ]$/.test(part) ||
        /^(\.git|\.env.*|\.ssh|\.codex|\.claude|\.cursor|\.copilot|\.opencode|\.aws|\.gemini|\.agy|\.npmrc|auth\.json|credentials.*|.*\.(pem|key|pfx)|\.data|con|prn|aux|nul|com\d|lpt\d)$/i.test(
          part,
        )
      )
        return;
      current = path.join(current, part);
      try {
        const st = fs.lstatSync(current, { throwIfNoEntry: false });
        if (st?.isSymbolicLink() || (st?.isFile() && st.nlink > 1)) return;
      } catch {
        return;
      }
    }
  }
  return edit ? "edit" : "read";
}

export async function acpDecision(p, ask, known = {}) {
  const tool = { ...known, ...p.toolCall };
  const opts = p.options || [];
  const once = opts.find((x) => x.kind === "allow_once");
  const reject = opts.find((x) => x.kind === "reject_once");
  const detail = pretty({
    title: tool.title,
    kind: tool.kind,
    input: tool.rawInput,
    locations: tool.locations,
    content: tool.content,
  });
  const yes =
    once && (await ask({ kind: tool.title || t("approvalToolCall"), detail }));
  const choice = yes ? once : reject;
  return {
    outcome: choice
      ? { outcome: "selected", optionId: choice.optionId }
      : { outcome: "cancelled" },
  };
}

export function acpOptions(adapter, o) {
  if (adapter.args) {
    if (o.full) throw Error(t("acpNoFull"));
    return {
      dsh: false,
      args: adapter.args,
      mode: o.write ? t("acpModeApproval") : t("acpModeReadOnly"),
      opts: { cwd: o.cwd },
    };
  }
  const dsh = adapter.id === "deepseek";
  const args = dsh
    ? [
        ...(adapter.exe && adapter.exe !== process.execPath
          ? []
          : [adapter.bin]),
        "acp",
        "--patch",
        path.resolve("dsh-acp.yml"),
      ]
    : [
        "acp",
        "--stdio",
        ...(o.full ? ["--dangerously-skip-permissions"] : ["--sandbox"]),
      ];
  const mode = o.full
    ? "danger-full-access"
    : o.write
      ? "workspace-write"
      : "read-only";
  const opts = dsh
    ? { cwd: o.cwd, env: { ...process.env, DSH_PERMISSION_MODE: mode } }
    : { cwd: o.cwd };
  return { dsh, args, mode, opts };
}
export async function configureACP(api, s, sessionId, dsh, o) {
  let options = s.configOptions || [];
  const set = async (category, value) => {
    const option = options.find((x) => x.category === category);
    if (!option?.options?.some((x) => x.value === value))
      throw Error(t("acpUnsupportedEffort", { value }));
    const reply = await api.call("session/set_config_option", {
      sessionId,
      configId: option.id,
      value,
    });
    options = reply.configOptions || [];
    if (options.find((x) => x.id === option.id)?.currentValue !== value)
      throw Error(t("acpUnconfirmedSetting", { value }));
  };
  if (!dsh && o.model && o.model !== s.models?.currentModelId) {
    if (o.effort)
      await set(
        "model",
        o.model.replace(/-(none|low|medium|high|xhigh|max)$/, ""),
      );
    else await api.call("session/set_model", { sessionId, modelId: o.model });
  }
  if (o.effort) await set("thought_level", o.effort);
  return options.find((x) => x.category === "thought_level")?.currentValue;
}
export function acpFailures(tools, write) {
  const failures = [...tools.values()].filter((x) => x.status === "failed");
  const fatal = failures.some(
    (x) =>
      ["edit", "delete", "move"].includes(x.kind) ||
      (write && !["read", "search", "think", "fetch"].includes(x.kind)),
  );
  return { fatal, count: failures.length };
}
export async function acpTurn(adapter, o, run, emit) {
  const { dsh, args, mode, opts } = acpOptions(adapter, o);
  const tools = new Map();
  let text = "",
    refused = false,
    live = false,
    usage;
  const api = rpc(
    adapter.exe,
    args,
    opts,
    run,
    (method, p) => {
      if (method !== "session/update" || !live) return;
      const u = p.update;
      if (
        [
          "agent_message_chunk",
          "agent_thought_chunk",
          "tool_call",
          "tool_call_update",
          "plan",
          "usage_update",
        ].includes(u.sessionUpdate)
      )
        run.touch?.();
      if (
        u.sessionUpdate === "usage_update" &&
        Number.isFinite(u.used) &&
        u.size > 0
      )
        emit({ meter: { used: u.used, size: u.size, source: t("meterAcpSession") } });
      if (u.sessionUpdate === "agent_thought_chunk")
        run.account?.(u.content?.text);
      if (
        u.sessionUpdate === "tool_call" ||
        u.sessionUpdate === "tool_call_update"
      )
        run.account?.(JSON.stringify(u));
      if (
        u.sessionUpdate === "agent_message_chunk" &&
        u.content?.type === "text"
      ) {
        text += u.content.text;
        emit({ text });
      }
      if (["tool_call", "tool_call_update"].includes(u.sessionUpdate)) {
        const item = { ...tools.get(u.toolCallId), ...u };
        tools.set(u.toolCallId, item);
        const output = u.content
          ?.filter((x) => x.type === "content" && x.content?.type === "text")
          .map((x) => x.content.text)
          .join("\n");
        emit({
          log: [item.title, item.status, output?.slice(-1600)]
            .filter(Boolean)
            .join(" · "),
        });
      }
    },
    async (method, p) => {
      if (method !== "session/request_permission")
        throw Error(t("unsupportedRequest", { method }));
      const call = { ...tools.get(p.toolCall?.toolCallId), ...p.toolCall };
      const r = await acpDecision(
        p,
        async (detail) => {
          if (
            !o.write &&
            (["edit", "delete", "move"].includes(call.kind) ||
              (adapter.args && workspaceAccess(call, o.cwd, false) !== "read"))
          ) {
            refused = true;
            emit({ log: t("logReadOnlyBlockedWrite") });
            return false;
          }
          const access = workspaceAccess(call, o.cwd, o.write);
          const yes = await run.ask({ ...detail, access, sensitive: !access });
          if (!yes) refused = true;
          return yes;
        },
        tools.get(p.toolCall?.toolCallId),
      );
      if (
        r.outcome.optionId !==
          p.options?.find((x) => x.kind === "allow_once")?.optionId ||
        r.outcome.outcome !== "selected"
      )
        refused = true;
      return r;
    },
    emit,
  );
  try {
    const init = await api.call("initialize", {
      protocolVersion: 1,
      clientInfo,
      clientCapabilities: {},
    });
    if (init.protocolVersion !== 1) throw Error(t("acpUnsupportedVersion"));
    const s = await api.call(o.sid ? "session/resume" : "session/new", {
      cwd: o.cwd,
      mcpServers: [],
      ...(o.sid ? { sessionId: o.sid } : {}),
    });
    const sessionId = s.sessionId || o.sid;
    if (!sessionId) throw Error(t("acpNoSessionId"));
    if (adapter.id === "agy") {
      const modeId = "default";
      if (!o.full && s.modes?.currentModeId !== modeId)
        await api.call("session/set_mode", { sessionId, modeId });
    }
    const selected = await configureACP(api, s, sessionId, dsh, o);
    if (o.effort) emit({ log: t("acpEffortConfirmed", { selected }) });
    emit({
      log:
        "ACP · " +
        (o.effort && !dsh
          ? (o.model || s.models?.currentModelId || t("cliDefault")).replace(
              /-(none|low|medium|high|xhigh|max)$/,
              "",
            ) +
            " · " +
            selected
          : o.model || s.models?.currentModelId || t("cliDefault")) +
        " · " +
        mode,
    });
    live = true;
    run.touch?.(true);
    const r = await api.call("session/prompt", {
      sessionId,
      prompt: [{ type: "text", text: o.prompt }],
    });
    if (r.stopReason === "max_tokens") throw Error(t("acpMaxTokens"));
    if (r.usage)
      usage = {
        input_tokens: r.usage.inputTokens,
        output_tokens: r.usage.outputTokens,
      };
    if (refused) throw Error(t("permissionDeniedNotAuthorized"));
    const failed = acpFailures(tools, o.write);
    if (failed.fatal) throw Error(t("acpFatalTool"));
    if (failed.count)
      emit({
        log: t("acpToolErrorsLog", { count: failed.count }),
        warning: t("acpToolErrorsWarning"),
      });
    if (r.stopReason !== "end_turn" || !text.trim())
      throw Error(t("acpIncomplete", { stopReason: r.stopReason }));
    return { sid: sessionId, text, usage, toolCalls:tools.size };
  } finally {
    api.end();
  }
}
