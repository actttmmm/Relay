import { dataRoot, gitCommand, windows } from "./platform.mjs";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createTwoFilesPatch } from "diff";
import { t } from "./i18n.mjs";
export const data = dataRoot;
const gitOptions = [
  "--no-optional-locks",
  "-c",
  "core.fsmonitor=false",
  ...(windows ? ["-c", "core.longpaths=true"] : []),
];
export function git(dir, ...args) {
  return execFileSync(gitCommand, [...gitOptions, "-C", dir, ...args], {
    windowsHide: true,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    timeout: 15000,
    maxBuffer: 8e6,
  }).trimEnd();
}
export function repo(dir) {
  if (!dir) {
    dir = path.join(data, "projects", crypto.randomUUID());
    fs.mkdirSync(dir, { recursive: true });
    git(dir, "init", "-q");
  }
  if (windows ? !/^[a-z]:[\\/]/i.test(dir) : !path.isAbsolute(dir))
    throw Error(t("absPathRequired"));
  dir = fs.realpathSync(dir);
  if (
    !fs.existsSync(path.join(dir, ".git")) ||
    git(dir, "rev-parse", "--show-prefix")
  )
    throw Error(t("gitRootRequired"));
  return dir;
}
const excluded =
  /(^|\/)(\.git|\.env[^/]*|\.ssh|\.codex|\.claude|\.cursor|\.copilot|\.opencode|\.aws|\.gemini|\.agy|\.npmrc|auth\.json|credentials[^/]*|.*\.(pem|key|pfx)|node_modules|\.data)(\/|$)/i;
function file(root, name) {
  if (
    !name ||
    excluded.test(name) ||
    name.includes("\\") ||
    name.includes(":") ||
    name.split("/").some((x) => !x || /[ .]$/.test(x))
  )
    throw Error(t("disallowedFilePath"));
  let f = root;
  for (const part of name.split("/")) {
    f = path.join(f, part);
    const st = fs.lstatSync(f, { throwIfNoEntry: false });
    if (st?.isSymbolicLink() || (st?.nlink > 1 && st.isFile()))
      throw Error(t("symlinkNotSupported", { name }));
  }
  return f;
}
export function projectFiles(root) {
  repo(root);
  return git(
    root,
    "status",
    "--porcelain=v1",
    "-z",
    "-uall",
    "--no-renames",
    "--ignore-submodules=none",
  )
    .split("\0")
    .filter(Boolean)
    .map((row) => {
      const code = row.slice(0, 2),
        name = row.slice(3);
      const kind =
        code === "??"
          ? "未跟踪"
          : /U|AA|DD/.test(code)
            ? "冲突"
            : code.includes("D")
              ? "删除"
              : code.includes("A")
                ? "新增"
                : "修改";
      return {
        name,
        kind,
        code,
        staged: code[0] !== " " && code !== "??",
        protected: excluded.test(name),
      };
    });
}
export function requireClean(root) {
  const files = projectFiles(root);
  if (files.length)
    throw Error(
      t("uncommittedInRepo", {
        count: files.length,
        sample:
          files
            .slice(0, 2)
            .map((x) => x.name)
            .join(t("listSep")) + (files.length > 2 ? t("etcSuffix") : ""),
      }),
    );
}
export function projectDiff(root, name) {
  const entry = projectFiles(root).find((f) => f.name === name);
  if (!entry || entry.protected) throw Error(t("diffUnavailable"));
  const current = read(file(root, name));
  if (entry.code === "??")
    return createTwoFilesPatch(name, name, "", current ?? "");
  const diff = (...flags) =>
    git(
      root,
      "--literal-pathspecs",
      "diff",
      "--no-ext-diff",
      "--no-textconv",
      "--no-color",
      ...flags,
      "--",
      name,
    );
  const cached = entry.staged ? diff("--cached") : "",
    working = diff();
  return (
    [
      cached && t("stagedLabel") + "\n" + cached,
      working && t("unstagedLabel") + "\n" + working,
    ]
      .filter(Boolean)
      .join("\n\n") || t("noTextDiff")
  );
}
export function matchesFiles(root, files, field) {
  try {
    return (
      files.length > 0 &&
      files.every((f) => read(file(root, f.name)) === f[field])
    );
  } catch {
    return false;
  }
}
export function headOf(root) {
  return git(root, "rev-parse", "--revs-only", "HEAD") || "unborn";
}
export function canCommit(root, task, status) {
  return (
    task.state === "已应用" &&
    !!task.appliedHead &&
    !task.commit &&
    status.length === task.files.length &&
    status.every(
      (x) =>
        !x.staged && !x.protected && task.files.some((f) => f.name === x.name),
    ) &&
    headOf(root) === task.appliedHead &&
    matchesFiles(root, task.files, "after")
  );
}
export function commitWriteback(root, task) {
  if (!canCommit(root, task, projectFiles(root)))
    throw Error(t("commitStateChanged"));
  const names = task.files.map((f) => f.name);
  git(root, "--literal-pathspecs", "add", "-A", "--", ...names);
  const staged = projectFiles(root);
  if (
    staged.length !== names.length ||
    staged.some(
      (x) => !x.staged || x.code[1] !== " " || !names.includes(x.name),
    ) ||
    headOf(root) !== task.appliedHead ||
    !matchesFiles(root, task.files, "after")
  )
    throw Error(t("commitFileChanged"));
  git(
    root,
    "--literal-pathspecs",
    "commit",
    "--only",
    "-m",
    "Relay writeback " + task.id,
    "--",
    ...names,
  );
  return headOf(root);
}
// Only on Relay-owned copies. Includes the exact staged source bytes and file names.
export function snapshotTree(work) {
  return git(work, "write-tree");
}
export function snapshot(root, work, write) {
  if (write) requireClean(root);
  const dirty = !write && projectFiles(root).length > 0;
  fs.mkdirSync(work, { recursive: true });
  git(work, "init", "-q");
  let total = 0;
  for (const n of git(root, "ls-files", "-z").split("\0").filter(Boolean)) {
    if (excluded.test(n)) continue;
    let src = file(root, n);
    if (!fs.existsSync(src)) continue;
    let st = fs.statSync(src);
    if (!st.isFile()) continue;
    if ((total += st.size) > 150e6) throw Error(t("projectOver150MB"));
    const dest = file(work, n);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
  git(work, "-c", "core.autocrlf=false", "add", "-f", ".");
  return dirty ? t("snapshotDirtyReadOnly") : t("snapshotCleanCopy");
}
function read(f) {
  if (!fs.existsSync(f)) return null;
  const stat = fs.statSync(f);
  if (!stat.isFile() || stat.size > 500000) throw Error(t("textLimit500KB"));
  const b = fs.readFileSync(f);
  if (b.includes(0) || !Buffer.from(b.toString()).equals(b))
    throw Error(t("binaryNotSupported"));
  return b.toString();
}
// Rebuild each tool stage from the original snapshot and validated text
// proposals. Never copy worker .git state or unreported files forward.
export function stageWorkspace(base, dest, files) {
  snapshot(base, dest, false);
  for (const { name, before, after } of files) {
    const target = file(dest, name);
    if (after === null || read(target) !== before)
      throw Error(t("parallelConflict", { name }));
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, after, { flag: before === null ? "wx" : "w" });
  }
  if (files.length) git(dest, "-c", "core.autocrlf=false", "add", "-f", ".");
}

export function changes(work) {
  const names = git(
    work,
    "-c",
    "core.autocrlf=false",
    "ls-files",
    "-z",
    "-m",
    "-o",
    "--exclude-standard",
  )
    .split("\0")
    .filter((n) => n && !excluded.test(n));
  if (names.length > 100) throw Error(t("tooManyChangedFiles"));
  return [...new Set(names)]
    .map((name) => {
      let before = null;
      if (git(work, "ls-files", "--", name))
        before = execFileSync(
          gitCommand,
          [...gitOptions, "-C", work, "show", ":" + name],
          {
            windowsHide: true,
            encoding: "utf8",
            stdio: ["ignore", "pipe", "pipe"],
            maxBuffer: 500000,
          },
        );
      const after = read(file(work, name));
      const patch = createTwoFilesPatch(name, name, before ?? "", after ?? "");
      return {
        name,
        before,
        after,
        kind: before === null ? "新增" : after === null ? "删除" : "修改",
        patch,
        plus: patch
          .split("\n")
          .slice(4)
          .filter((x) => x.startsWith("+")).length,
        minus: patch
          .split("\n")
          .slice(4)
          .filter((x) => x.startsWith("-")).length,
      };
    })
    .filter((x) => x.before !== x.after);
}
export function apply(root, files, undo) {
  repo(root);
  if (undo && git(root, "diff", "--cached", "--name-only"))
    throw Error(t("undoStagedBlocked"));
  if (!undo && git(root, "status", "--porcelain", "-uall"))
    throw Error(t("applyWorkspaceDirty"));
  const ops = files.map((c) => {
    const f = file(root, c.name),
      from = undo ? c.after : c.before,
      to = undo ? c.before : c.after;
    if (undo && to === null && git(root, "ls-files", "--", c.name))
      throw Error(t("undoTrackedBlocked"));
    if (read(f) !== from) throw Error(t("applyFileChanged", { name: c.name }));
    if (!undo && from === null && git(root, "ls-files", "--", c.name))
      throw Error(t("applyOverwriteTracked"));
    return { f, from, to };
  });
  for (const { f, from, to } of ops) {
    if (read(f) !== from) throw Error(t("concurrentEditDetected"));
    if (to === null) fs.unlinkSync(f);
    else {
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, to, { flag: from === null ? "wx" : "w" });
    }
  }
}
export function prepareSession(c, dir, log, move = fs.renameSync) {
  const base = path.join(data, "sessions");
  let root = path.join(base, c.folder || c.id);
  if (fs.existsSync(root)) {
    try {
      if (c.abandoned)
        throw Object.assign(Error(t("previousInterrupted")), { code: "EBUSY" });
      move(root, path.join(dir, "previous"));
    } catch (e) {
      if (!["EPERM", "EACCES", "EBUSY", "ENOTEMPTY", "EEXIST"].includes(e.code))
        throw e;
      c.folder = crypto.randomUUID();
      root = path.join(base, c.folder);
      c.sessions = {};
      c.meters = {};
      log(t("sessionRotated", { code: e.code }));
    }
  } else {
    c.sessions = {};
    c.meters = {};
  }
  c.abandoned = false;
  return root;
}
