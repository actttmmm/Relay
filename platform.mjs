import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";

export const windows = process.platform === "win32";
export const mac = process.platform === "darwin";
export const gitCommand = windows ? "git.exe" : "git";
export const dataRoot = path.resolve(
  process.env.RELAY_DATA ||
    (mac
      ? path.join(os.homedir(), "Library/Application Support/Relay/Data")
      : ".data"),
);

export function findCLI(command, search = process.env.PATH || "") {
  const dirs = search.split(path.delimiter);
  if (mac)
    dirs.push(
      "/opt/homebrew/bin",
      "/usr/local/bin",
      path.join(os.homedir(), ".local/bin"),
      path.join(os.homedir(), ".npm-global/bin"),
      path.join(os.homedir(), ".opencode/bin"),
    );
  for (const dir of dirs.filter((d) => path.isAbsolute(d))) {
    const file = path.join(dir, windows ? command + ".exe" : command);
    try {
      fs.accessSync(file, fs.constants.X_OK);
      if (fs.statSync(file).isFile()) return { exe: file, prefix: [] };
    } catch {}
    if (!windows) continue;
    // Resolve standard npm Node shims without launching a command shell.
    try {
      const shim = fs.readFileSync(path.join(dir, command + ".cmd"), "utf8");
      const entry = shim.match(
        /"%dp0%[\\/](node_modules[\\/][^"%\r\n]+\.([cm]?js))"/i,
      )?.[1];
      if (!entry) continue;
      const script = path.resolve(dir, entry);
      if (
        !path
          .relative(path.join(dir, "node_modules"), script)
          .startsWith("..") &&
        fs.statSync(script).isFile()
      )
        return { exe: process.execPath, prefix: [script] };
    } catch {}
  }
}
export function terminate(child) {
  if (!child?.pid || child.exitCode != null || child.signalCode) return;
  if (windows) {
    execFile(
      "taskkill.exe",
      ["/T", "/F", "/PID", String(child.pid)],
      { windowsHide: true },
      () => {},
    );
    return;
  }
  const signal = (kind) => {
    try {
      process.kill(-child.pid, kind);
    } catch {}
  };
  signal("SIGTERM");
  setTimeout(() => signal("SIGKILL"), 2000).unref();
}
