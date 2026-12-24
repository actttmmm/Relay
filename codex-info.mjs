import { spawn } from "node:child_process";
import { createInterface } from "node:readline";

// Only request model metadata and usage windows over the CLI's own stdio protocol.
export function usageWindows(snapshot) {
  return [snapshot?.primary, snapshot?.secondary]
    .filter((w) => Number.isFinite(w?.usedPercent))
    .map((w) => ({
      remaining: Math.max(0, 100 - w.usedPercent),
      minutes: w.windowDurationMins ?? null,
      resetsAt: Number.isFinite(w.resetsAt) ? w.resetsAt * 1000 : null,
    }));
}
export async function readCodexInfo(exe) {
  const child = spawn(exe, ["app-server", "--stdio"], {
    windowsHide: process.env.RELAY_HIDDEN_HOST !== "1",
    stdio: ["pipe", "pipe", "ignore"],
    timeout: 20000,
  });
  child.on("error", () => {});
  child.stdin.on("error", () => {});
  const write = (method, id, params) =>
    child.stdin.write(JSON.stringify({ method, id, params }) + "\n");
  const result = {
    models: [],
    modelNames: {},
    efforts: {},
    defaults: {},
    defaultModel: "",
    windows: [],
    plan: "",
    quotaAt: null,
  };
  let listed = false,
    limits = false,
    page = 10;
  write("initialize", 1, {
    clientInfo: { name: "relay", title: "Relay", version: "1.3.0" },
  });
  try {
    for await (const line of createInterface({ input: child.stdout })) {
      let packet;
      try {
        packet = JSON.parse(line);
      } catch {
        continue;
      }
      const { id, result: r } = packet;
      if (id === 1) {
        if (!r) break;
        write("initialized");
        write("model/list", page, { includeHidden: false });
        write("account/rateLimits/read", 2, {});
      } else if (id === page) {
        for (const m of r?.data || []) {
          if (m.hidden || !m.model || result.models.includes(m.model)) continue;
          result.models.push(m.model);
          result.modelNames[m.model] = m.displayName || m.model;
          result.efforts[m.model] = (m.supportedReasoningEfforts || []).map(
            (v) => v.reasoningEffort,
          );
          result.defaults[m.model] = m.defaultReasoningEffort;
          if (m.isDefault) result.defaultModel = m.model;
        }
        if (r?.nextCursor && page < 30)
          write("model/list", ++page, {
            includeHidden: false,
            cursor: r.nextCursor,
          });
        else listed = true;
      } else if (id === 2) {
        const quota = r?.rateLimitsByLimitId?.codex ?? r?.rateLimits;
        result.windows = usageWindows(quota);
        result.plan = quota?.planType || "";
        if (result.windows.length) result.quotaAt = Date.now();
        limits = true;
      }
      if (limits && listed) break;
    }
  } finally {
    child.stdin.end();
  }
  return result;
}
