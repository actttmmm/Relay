import { catalog, capabilities } from "./catalog.mjs";
import { dataRoot, findCLI, windows, terminate } from "./platform.mjs";
import { codexTurn, acpTurn } from "./protocol.mjs";
import { t } from "./i18n.mjs";
import { execFile } from "node:child_process";
import { readCodexInfo } from "./codex-info.mjs";
import { promisify } from "node:util";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { existsSync } from "node:fs";
import path from "node:path";
const run = promisify(execFile);
const opts = {
  windowsHide: process.env.RELAY_HIDDEN_HOST !== "1",
  timeout: 20000,
};
const localPort = Number(
  process.env.RELAY_OLLAMA_PORT ||
    (existsSync(path.resolve(dataRoot, "ollama-directory.txt"))
      ? 11458
      : 11434),
);
const localURL = "http://127.0.0.1:" + localPort + "/api/";
const cliRoot = path.resolve(
  process.env.RELAY_PACKAGED ? "tools/node_modules" : "node_modules",
);
async function locate(name) {
  if (!windows) {
    const bundled = path.join(cliRoot, ".bin", name);
    return existsSync(bundled) ? bundled : findCLI(name)?.exe || "";
  }
  if (name === "codex") {
    const arch = process.arch === "arm64" ? "aarch64" : "x86_64";
    const cli = path.resolve(
      cliRoot,
      "@openai/codex-win32-" + process.arch,
      "vendor",
      arch + "-pc-windows-msvc",
      "bin/codex.exe",
    );
    if (existsSync(cli)) return cli;
  }
  const direct = findCLI(name);
  if (direct && !direct.prefix.length) return direct.exe;
  if (name === "agy")
    return path.join(process.env.LOCALAPPDATA, "agy/bin/agy.exe");
  if (name !== "codex") return "";
  // The Windows app installation directory changes with updates.
  try {
    return (
      (
        await run(
          "powershell.exe",
          [
            "-NoProfile",
            "-NonInteractive",
            "-WindowStyle",
            "Hidden",
            "-Command",
            "(Get-AppxPackage OpenAI.Codex).InstallLocation",
          ],
          opts,
        )
      ).stdout.trim() + "\\app\\resources\\codex.exe"
    );
  } catch {
    return "";
  }
}
export function validate(s, code) {
  if (/auto-denied|permission denied|approval request failed/i.test(s.err))
    throw Error(
      t("permissionBlockedPrefix") +
        s.err
          .split(/\r?\n/)
          .filter((x) =>
            /auto-denied|permission denied|approval request failed/i.test(x),
          )
          .at(-1)
          .split(" Add an allow-rule")[0] +
        " (exit " +
        code +
        ")",
    );
  if (
    code !== 0 ||
    !s.done ||
    s.error ||
    !s.text?.trim() ||
    /approval request failed|审批请求失败|auto-denied|permission (?:denied|rejected)|access denied|not authorized|权限被拒|拒绝访问|没有写入权限|未获授权/i.test(
      s.err || "",
    )
  )
    throw Error(
      String(s.error || s.err || s.text || t("noCompletionOrReply")).slice(
        -900,
      ) +
        " (exit " +
        code +
        ")",
    );
  return s;
}
export class Adapter {
  constructor(id) {
    this.id = id;
    this.status = { ok: false, version: t("detecting"), models: [] };
  }
  create_session() {
    return { sid: "", text: "", err: "" };
  }
  resume_session(sid) {
    return { ...this.create_session(), sid };
  }
  get_status() {
    return { ...this.status, capabilities: this.get_capabilities() };
  }
  get_usage(state) {
    return state.usage || null;
  }
  get_capabilities() {
    return capabilities(this.id);
  }
  async detect() {
    try {
      if (!this.exe || !existsSync(this.exe)) this.exe = await locate(this.id);
      if (!this.exe || !existsSync(this.exe)) throw Error(t("notInstalled"));
      this.status.version = (
        await run(this.exe, ["--version"], opts)
      ).stdout.trim();
      this.status.ok = true;
    } catch (e) {
      this.status = { ok: false, version: t("unavailable"), models: [] };
    }
    return this.status;
  }
  cancel_task(task) {
    task.controller?.abort();
    terminate(task.child);
  }
  async send_message(o, task, emit) {
    return this.stream_events(o, task, emit);
  }
  async stream_events(o, task, emit) {
    if (this.id === "codex") return codexTurn(this.exe, o, task, emit);
    if (this.args || this.id === "deepseek" || this.id === "agy")
      return acpTurn(this, o, task, emit);
    throw Error(t("unknownAgent"));
  }
}
class Codex extends Adapter {
  async details() {
    if (!this.status.ok) return;
    Object.assign(this.status, await readCodexInfo(this.exe));
  }
}
class Antigravity extends Adapter {
  async details() {
    if (!this.status.ok) return;
    await Promise.allSettled([
      run(this.exe, ["models"], opts).then(({ stdout }) => {
        this.status.models = stdout
          .split(/\r?\n/)
          .filter((x) => x.includes("\t"))
          .map((x) => x.split("\t")[0]);
        const levels = ["none", "low", "medium", "high", "xhigh", "max"];
        this.status.efforts = {};
        for (const id of this.status.models) {
          const base = id.replace(/-(none|low|medium|high|xhigh|max)$/, "");
          this.status.efforts[id] = levels.filter((e) =>
            this.status.models.includes(base + "-" + e),
          );
        }
        this.status.efforts.default = levels.filter((e) =>
          Object.values(this.status.efforts).some((list) => list.includes(e)),
        );
      }),
      run(this.exe, ["usage", "--json"], opts).then(({ stdout }) => {
        let r = JSON.parse(stdout);
        if (r.status === "SUCCESS") {
          this.status.quota = r.response;
          this.status.quotaAt = Date.now();
        }
      }),
    ]);
  }
}
class DeepSeek extends Adapter {
  bin = path.join(cliRoot, "@deepseek-ai/dsh/lib/bin.js");
  overlay = path.resolve("dsh-acp.yml");
  async detect() {
    this.exe = process.execPath;
    try {
      if (!windows && !existsSync(this.bin)) {
        this.exe = findCLI("dsh")?.exe;
        if (!this.exe) throw Error(t("dshNotInstalled"));
      }
      const { stdout } = await run(
        this.exe,
        [...(this.exe === process.execPath ? [this.bin] : []), "--version"],
        opts,
      );
      if (!existsSync(this.overlay)) throw Error(t("missingAccountConfig"));
      this.status = {
        ok: true,
        version: "DSH " + stdout.trim(),
        models: ["deepseek-flash"],
        efforts: { "deepseek-flash": ["off", "low", "high", "max"] },
        defaults: { "deepseek-flash": "high" },
      };
    } catch {
      this.status = { ok: false, version: t("harnessUnavailable"), models: [] };
    }
  }
}
class Local extends Adapter {
  async detect() {
    try {
      let r = await fetch(localURL + "tags", {
        signal: AbortSignal.timeout(2000),
        redirect: "error",
      });
      let models = (await r.json()).models
        .map((m) => m.name)
        .filter((n) => !n.includes("cloud"))
        .sort(
          (a, b) => Number(b === "qwen3.5:4b") - Number(a === "qwen3.5:4b"),
        );
      this.status = {
        ok: !!models.length,
        version: "Ollama · " + localPort,
        models,
      };
    } catch {
      this.status = { ok: false, version: t("localServiceDown"), models: [] };
    }
  }
  async send_message(o, task, emit) {
    const controller = (task.controller = new AbortController());
    task.touch?.(true);
    const r = await fetch(localURL + "chat", {
      method: "POST",
      redirect: "error",
      signal: controller.signal,
      body: JSON.stringify({
        model: o.model || this.status.models[0],
        messages: [
          {
            role: "system",
            content: t(o.delegated ? "localWorkerPrompt" : "localSystemPrompt"),
          },
          ...o.history,
          { role: "user", content: o.prompt },
        ],
        think: false,
        stream: true,
        options: { num_ctx: 4096, ...(o.delegated?{temperature:0}:{}) },
      }),
    });
    if (!r.ok) throw Error("Ollama " + r.status);
    return this.stream_events(r.body, this.create_session(), emit);
  }
  async stream_events(body, s, emit) {
    for await (const line of createInterface({
      input: Readable.fromWeb(body),
    })) {
      let e = JSON.parse(line);
      if (e.error) throw Error(e.error);
      s.text += e.message?.content || "";
      emit({ text: s.text });
      if (e.done) {
        s.done = true;
        s.usage = {
          input_tokens: e.prompt_eval_count,
          output_tokens: e.eval_count,
        };
        emit({ log: "Ollama · " + e.done_reason });
        if (e.done_reason === "length") throw Error(t("localMaxTokens"));
      }
    }
    if (s.done && s.text?.trim() && !s.error) {
      const used = s.usage.input_tokens + s.usage.output_tokens;
      if (Number.isFinite(used))
        emit({ meter: { used, size: 4096, source: t("meterOllama") } });
      return s;
    }
    return validate(s, 0);
  }
}

export function acpFlags(id, help) {
  const has = (flag) =>
    new RegExp("(^|[\\s,\\[])" + flag + "(?=$|[\\s,\\]])", "m").test(help);
  if (id === "gemini" && !has("--acp") && has("--experimental-acp"))
    return ["--experimental-acp"];
  const flags = catalog[id].args;
  if (!flags.every(has)) throw Error(t("acpFlagsUnconfirmed"));
  return flags;
}
export class ExternalACP extends Adapter {
  async detect() {
    const spec = catalog[this.id];
    const tool = findCLI(spec.cli);
    if (!tool) {
      this.status = {
        ok: false,
        models: [],
        version: t("cliNotFound", { cli: spec.cli }),
      };
      return;
    }
    try {
      const { stdout, stderr } = spec.args.length
        ? await run(tool.exe, [...tool.prefix, "--help"], opts)
        : { stdout: "", stderr: "" };
      this.args = [
        ...tool.prefix,
        ...acpFlags(this.id, stdout + "\n" + stderr),
      ];
      this.exe = tool.exe;
      this.status = {
        ok: true,
        models: [],
        version: t("acpPendingVerify", { cli: spec.cli }),
      };
    } catch {
      this.status = {
        ok: false,
        models: [],
        version: t("acpSupportUnconfirmed", { cli: spec.cli }),
      };
    }
  }
}
export class ChatAPI extends Adapter {
  #key = "";
  constructor(entry) {
    super(entry.id);
    this.entry = entry;
    this.configure("");
  }
  configure(key) {
    if (
      typeof key !== "string" ||
      /[^\x21-\x7e]/.test(key) ||
      key.length > 4096
    )
      throw Error(t("invalidApiKeyFormat"));
    this.#key = key;
    const ok = !this.entry.requiresKey || !!key;
    this.status = {
      ok,
      models: [this.entry.model],
      version: ok ? t("apiManualOnlyStatus") : t("apiEnterKeyStatus"),
    };
  }
  async detect() {
    return this.status;
  }
  async send_message(o, task, emit) {
    if (!this.status.ok || o.write || o.full || o.images?.length)
      throw Error(t("apiTextOnlyError"));
    const controller = (task.controller = new AbortController());
    task.touch?.(true);
    const response = await fetch(this.entry.url + "/chat/completions", {
      method: "POST",
      redirect: "error",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(this.#key ? { Authorization: "Bearer " + this.#key } : {}),
      },
      body: JSON.stringify({
        model: this.entry.model,
        stream: false,
        messages: [{ role: "user", content: o.prompt }],
      }),
    });
    if (!response.ok)
      throw Error(t("apiHttpFailed", { status: response.status }));
    const result = await response.json().catch(() => null);
    const choice = result?.choices?.[0],
      text = choice?.message?.content;
    if (
      choice?.finish_reason !== "stop" ||
      typeof text !== "string" ||
      !text.trim()
    )
      throw Error(t("apiIncomplete"));
    if (this.#key && text.includes(this.#key))
      throw Error(t("apiUnexpectedContent"));
    emit({ text });
    const u = result.usage;
    return {
      text,
      usage: u && {
        input_tokens: u.prompt_tokens,
        output_tokens: u.completion_tokens,
      },
    };
  }
}

export const agents = {
  deepseek: new DeepSeek("deepseek"),
  codex: new Codex("codex"),
  agy: new Antigravity("agy"),
  local: new Local("local"),
};
