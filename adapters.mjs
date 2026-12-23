import { codexTurn, acpTurn } from "./protocol.mjs";
import { execFile } from "node:child_process";
import { readCodexInfo } from "./codex-info.mjs";
import { promisify } from "node:util";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
const run = promisify(execFile);
const opts = {
  windowsHide: process.env.RELAY_HIDDEN_HOST !== "1",
  timeout: 20000,
};
const localPort = Number(
  process.env.RELAY_OLLAMA_PORT ||
    (existsSync(
      path.resolve(process.env.RELAY_DATA || ".data", "ollama-directory.txt"),
    )
      ? 11458
      : 11434),
);
const localURL = "http://127.0.0.1:" + localPort + "/api/";
const cliRoot = path.resolve(
  process.env.RELAY_PACKAGED ? "tools/node_modules" : "node_modules",
);
async function locate(name) {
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
  try {
    return (await run("where.exe", [name + ".exe"], opts)).stdout
      .trim()
      .split(/\r?\n/)[0];
  } catch {}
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
      "权限受阻 · " +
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
      String(s.error || s.err || s.text || "无成功事件或有效回复").slice(-900) +
        " (exit " +
        code +
        ")",
    );
  return s;
}
export class Adapter {
  constructor(id) {
    this.id = id;
    this.status = { ok: false, version: "正在检测", models: [] };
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
    return {
      images: this.id === "codex",
      native: this.id !== "codex",
      write: true,
    };
  }
  async detect() {
    try {
      if (!this.exe || !existsSync(this.exe)) this.exe = await locate(this.id);
      if (!this.exe || !existsSync(this.exe)) throw Error("未安装");
      this.status.version = (
        await run(this.exe, ["--version"], opts)
      ).stdout.trim();
      this.status.ok = true;
    } catch (e) {
      this.status = { ok: false, version: "不可用", models: [] };
    }
    return this.status;
  }
  cancel_task(task) {
    task.controller?.abort();
    if (task.child?.pid && task.child.exitCode === null)
      execFile(
        "taskkill.exe",
        ["/T", "/F", "/PID", String(task.child.pid)],
        { windowsHide: true },
        () => {},
      );
  }
  async send_message(o, task, emit) {
    return this.stream_events(o, task, emit);
  }
  async stream_events(o, task, emit) {
    if (this.id === "codex") return codexTurn(this.exe, o, task, emit);
    if (this.id === "deepseek" || this.id === "agy")
      return acpTurn(this, o, task, emit);
    throw Error("未知智能体");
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
      const { stdout } = await run(this.exe, [this.bin, "--version"], opts);
      if (!existsSync(this.overlay)) throw Error("缺少账号配置");
      this.status = {
        ok: true,
        version: "DSH " + stdout.trim(),
        models: ["deepseek-flash"],
        efforts: { "deepseek-flash": ["off", "low", "high", "max"] },
        defaults: { "deepseek-flash": "high" },
      };
    } catch {
      this.status = { ok: false, version: "Harness CLI 不可用", models: [] };
    }
  }
}
class Local extends Adapter {
  get_capabilities() {
    return { native: false, write: false, images: false };
  }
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
      this.status = { ok: false, version: "本地服务未启动", models: [] };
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
            content:
              "你是 Relay 群聊中的本地模型，只以本地模型身份回复。无需代答、复述或评价分配给其他成员的指令。请直接回答当前问题。",
          },
          ...o.history,
          { role: "user", content: o.prompt },
        ],
        think: false,
        stream: true,
        options: { num_ctx: 4096 },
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
        if (e.done_reason === "length")
          throw Error("本地模型输出达到 max_tokens 上限，请分步继续");
      }
    }
    if (s.done && s.text?.trim() && !s.error) {
      const used = s.usage.input_tokens + s.usage.output_tokens;
      if (Number.isFinite(used))
        emit({ meter: { used, size: 4096, source: "Ollama 本次输入与输出" } });
      return s;
    }
    return validate(s, 0);
  }
}
export const agents = {
  deepseek: new DeepSeek("deepseek"),
  codex: new Codex("codex"),
  agy: new Antigravity("agy"),
  local: new Local("local"),
};
