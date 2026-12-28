import fs from "node:fs";
import path from "node:path";
import { zipSync } from "fflate";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";

const version = JSON.parse(fs.readFileSync("package.json", "utf8")).version;
const output = "release/Relay-" + version + "-macos.zip";
const force = process.argv.includes("--force");
if (fs.existsSync(output)) {
  if (!force) throw Error("Existing output found; move it first or pass --force: " + output);
  fs.unlinkSync(output);
}
const dist = path.resolve("release", "ui-" + crypto.randomUUID());
fs.mkdirSync("release", { recursive: true });
execFileSync(process.execPath, ["desktop/portable.mjs", dist], {
  stdio: "inherit",
});

const files = {};
function add(source, destination = source) {
  const stat = fs.lstatSync(source);
  if (stat.isDirectory()) {
    for (const file of fs.readdirSync(source))
      add(path.join(source, file), destination + "/" + file);
    return;
  }
  if (!stat.isFile()) throw Error("Packaging supports regular files only");
  const executable = destination.endsWith(".command");
  const bytes = executable
    ? Buffer.from(fs.readFileSync(source, "utf8").replaceAll("\r\n", "\n"))
    : fs.readFileSync(source);
  files["Relay/" + destination] = [
    bytes,
    { os: 3, attrs: (executable ? 0o100755 : 0o100644) << 16 },
  ];
}
for (const file of [
  "Start.command",
  "Stop.command",
  "README.md",
  "README.zh-CN.md",
  "ARCHITECTURE.md",
  "ARCHITECTURE.zh-CN.md",
  "TEST-REPORT.md",
  "LICENSE",
  "dsh-acp.yml",
  "activity.mjs",
  "adapters.mjs",
  "approvals.mjs",
  "catalog.mjs",
  "codex-info.mjs",
  "context.mjs",
  "extensions.mjs",
  "i18n.mjs",
  "platform.mjs",
  "protocol.mjs",
  "planner.mjs",
  "stages.mjs",
  "parallel.mjs",
  "routing.mjs",
  "schedule.mjs",
  "server.mjs",
  "start.mjs",
  "stop.mjs",
  "workspace.mjs",
  "node_modules/diff/package.json",
  "node_modules/diff/LICENSE",
  "node_modules/diff/libesm",
])
  add(file);
add(dist, "dist");
const archive = zipSync(files, { level: 6 });
fs.writeFileSync(output, archive, { flag: "wx" });
fs.rmSync(dist, { recursive: true, force: true });
console.log(output, createHash("sha256").update(archive).digest("hex"));
