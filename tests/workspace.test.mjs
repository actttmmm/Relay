import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  repo,
  git,
  projectFiles,
  projectDiff,
  headOf,
  canCommit,
  commitWriteback,
  requireClean,
  apply,
  matchesFiles,
} from "../workspace.mjs";
function create() {
  const root = repo();
  git(root, "config", "user.name", "Relay Test");
  git(root, "config", "user.email", "relay@example.invalid");
  git(root, "config", "core.autocrlf", "false");
  return root;
}
test("原项目区分暂存、未暂存、中文名和未跟踪，拒绝读取受保护内容", () => {
  const root = create();
  const name = "中文 文件.txt",
    f = path.join(root, name);
  fs.writeFileSync(f, "first\n");
  git(root, "add", "--", name);
  fs.writeFileSync(f, "second\n");
  fs.writeFileSync(path.join(root, ".env"), "test");
  fs.writeFileSync(path.join(root, "new.txt"), "untracked\n");
  const files = projectFiles(root);
  assert.equal(files.length, 3);
  assert.deepEqual(files.find((x) => x.name === name).code, "AM");
  assert.throws(() => requireClean(root), /3 uncommitted/i);
  assert.match(
    projectDiff(root, name),
    /Staged[\s\S]*first[\s\S]*Unstaged[\s\S]*second/,
  );
  assert.match(projectDiff(root, "new.txt"), /\+untracked/);
  assert.throws(() => projectDiff(root, ".env"));
  assert.throws(() => projectDiff(root, "../outside"));
});
test("新仓库写回后可本地提交，阻止额外文件、暂存内容、被编辑的文件和重复提交", () => {
  const root = create();
  const task = {
    state: "已应用",
    appliedHead: headOf(root),
    id: crypto.randomUUID(),
    files: [{ name: "app.txt", before: null, after: "hello\n" }],
  };
  assert.equal(task.appliedHead, "unborn");
  apply(root, task.files, false);
  const ok = () => canCommit(root, task, projectFiles(root));
  assert.ok(ok());
  fs.writeFileSync(path.join(root, "app.txt"), "manual\n");
  assert.throws(() => commitWriteback(root, task));
  fs.writeFileSync(path.join(root, "app.txt"), "hello\n");
  const hash = commitWriteback(root, task);
  assert.equal(hash, git(root, "rev-parse", "HEAD"));
  requireClean(root);
  assert.throws(() => commitWriteback(root, task));
  const next = {
    ...task,
    appliedHead: hash,
    files: [
      { name: "app.txt", before: "hello\n", after: null },
      { name: "new.txt", before: null, after: "next\n" },
    ],
  };
  assert.ok(matchesFiles(root, next.files, "before"));
  apply(root, next.files, false);
  assert.ok(!matchesFiles(root, next.files, "before"));
  assert.notEqual(commitWriteback(root, next), hash);
  requireClean(root);
  const last = { ...task, appliedHead: headOf(root) };
  apply(root, last.files, false);
  fs.writeFileSync(path.join(root, "user.txt"), "keep it\n");
  assert.throws(() => commitWriteback(root, last));
  git(root, "add", "user.txt");
  assert.throws(() => commitWriteback(root, last));
  assert.equal(git(root, "diff", "--cached", "--name-only"), "user.txt");
});
