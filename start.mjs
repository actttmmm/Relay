import { dataRoot, windows, mac } from "./platform.mjs";
import { spawn, execFileSync } from "node:child_process";
import { existsSync, readdirSync, statSync, readFileSync } from "node:fs";
import path from "node:path";
import net from "node:net";
import { setTimeout as wait } from "node:timers/promises";
const port = Number(process.env.RELAY_PORT || 32741);
const url = "http://127.0.0.1:" + port;
function listening(port) {
  return new Promise((resolve) => {
    const s = net.connect(port, "127.0.0.1", () => {
      s.destroy();
      resolve(true);
    });
    s.on("error", () => resolve(false));
  });
}
function background(exe, args, opts = {}) {
  const child = spawn(exe, args, {
    detached: false,
    stdio: "ignore",
    windowsHide: process.env.RELAY_HIDDEN_HOST !== "1",
    ...opts,
  });
  child.on("error", (e) => console.error(e.message));
  child.unref();
}
const config = path.resolve(dataRoot, "ollama-directory.txt");
const ownOllama = existsSync(config) ? readFileSync(config, "utf8").trim() : "";
process.env.RELAY_OLLAMA_PORT ??= ownOllama ? "11458" : "11434";
const ollamaPort = Number(process.env.RELAY_OLLAMA_PORT);
if (
  windows &&
  ownOllama &&
  path.isAbsolute(ownOllama) &&
  ollamaPort === 11458 &&
  !(await listening(11458))
) {
  const cwd = ownOllama,
    exe = path.join(cwd, "ollama.exe");
  if (existsSync(exe))
    try {
      const check = execFileSync(
        "powershell.exe",
        [
          "-NoProfile",
          "-NonInteractive",
          "-WindowStyle",
          "Hidden",
          "-Command",
          "$s=Get-AuthenticodeSignature -LiteralPath $env:RELAY_CHECK_EXE; ($s.Status -eq 'Valid' -and $s.SignerCertificate.Subject.StartsWith('CN=Ollama Inc.,'))",
        ],
        {
          encoding: "utf8",
          windowsHide: true,
          env: {
            ...process.env,
            RELAY_CHECK_EXE: exe,
            PSModulePath: path.join(
              process.env.SystemRoot,
              "System32/WindowsPowerShell/v1.0/Modules",
            ),
          },
        },
      );
      if (check.trim() === "True") {
        background(exe, ["serve"], {
          cwd,
          env: {
            ...process.env,
            OLLAMA_HOST: "127.0.0.1:11458",
            OLLAMA_NO_CLOUD: "1",
            OLLAMA_MODELS: path.join(cwd, "models"),
            OLLAMA_CONTEXT_LENGTH: "4096",
            OLLAMA_NUM_PARALLEL: "1",
          },
        });
        for (let i = 0; i < 20 && !(await listening(11458)); i++)
          await wait(250);
      }
    } catch (e) {
      console.error("Local model unavailable", e.message);
    }
}
const host = !(await listening(port));
if (host) {
  if (!process.env.RELAY_PACKAGED) {
    const built = existsSync("dist/index.html")
      ? statSync("dist/index.html").mtimeMs
      : 0;
    const inputs = [
      "index.html",
      "tsconfig.json",
      "package.json",
      "package-lock.json",
      ...["src", "public"].flatMap((dir) => [
        dir,
        ...readdirSync(dir, { recursive: true }).map((f) => path.join(dir, f)),
      ]),
    ];
    if (!built || inputs.some((f) => statSync(f).mtimeMs > built)) {
      execFileSync(
        windows ? "cmd.exe" : "npm",
        windows ? ["/d", "/c", "npm.cmd run build"] : ["run", "build"],
        {
          windowsHide: true,
          stdio: "inherit",
        },
      );
    }
  }
  await import("./server.mjs");
}
let ready = false;
for (let i = 0; i < 30; i++) {
  await wait(320);
  try {
    let data = await (
      await fetch(url + "/state", { signal: AbortSignal.timeout(2000) })
    ).json();
    if (data.app !== "Relay") continue;
    console.log("Relay " + url);
    if (!process.env.RELAY_NO_BROWSER)
      execFileSync(
        windows ? "rundll32.exe" : mac ? "open" : "xdg-open",
        windows ? ["url.dll,FileProtocolHandler", url] : [url],
        {
          windowsHide: true,
        },
      );
    ready = true;
    break;
  } catch {}
}
if (!ready) throw Error("Relay startup failed. Check Node.js and port 32741.");
