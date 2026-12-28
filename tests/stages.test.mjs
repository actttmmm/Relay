import { mergeStage } from "../stages.mjs";
import {
  repo,
  data,
  snapshot,
  stageWorkspace,
  git,
  changes,
  apply,
} from "../workspace.mjs";
import { draftProposal } from "../planner.mjs";
import path from "node:path";
import fs from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";

test("Staged edits see the preceding baseline, only declared successors can amend one path, cumulative diff applies and rolls back", () => {
  const project = repo();
  const target = path.join(project, "readme.txt");
  fs.writeFileSync(target, "original\n");
  git(project, "add", "readme.txt");
  git(
    project,
    "-c",
    "user.name=Test",
    "-c",
    "user.email=test@example.invalid",
    "-c",
    "commit.gpgsign=false",
    "commit",
    "-m",
    "fixture",
  );
  const dir = path.join(data, "tests", crypto.randomUUID());
  const base = path.join(dir, "base"),
    first = path.join(dir, "first"),
    second = path.join(dir, "second");
  const lineage = new Map(),
    authors = new Map();
  snapshot(project, base, true);
  stageWorkspace(base, first, []);
  fs.writeFileSync(path.join(first, "readme.txt"), "one\n");
  fs.writeFileSync(path.join(first, ".env"), "excluded");
  const a = changes(first);
  const one = mergeStage(
    base,
    [],
    [
      { node: "A", dependsOn: [] },
      { node: "B", dependsOn: [] },
    ],
    [a, [draftProposal("note.md", "note")]],
    lineage,
    authors,
  );
  assert.equal(one.length, 2);
  stageWorkspace(base, second, one);
  assert.equal(fs.existsSync(path.join(second, ".env")), false);
  assert.deepEqual(changes(second), []);
  assert.equal(fs.readFileSync(path.join(second, "note.md"), "utf8"), "note");
  fs.writeFileSync(path.join(second, "readme.txt"), "two\n");
  const b = changes(second);
  assert.equal(b[0].before, "one\n");
  assert.throws(() =>
    mergeStage(
      base,
      one,
      [{ node: "C", dependsOn: ["B"] }],
      [b],
      lineage,
      authors,
    ),
  );
  const two = mergeStage(
    base,
    one,
    [{ node: "C", dependsOn: ["A"] }],
    [b],
    lineage,
    authors,
  );
  assert.equal(two[0].before, "original\n");
  assert.equal(two[0].after, "two\n");
  assert.match(two[0].patch, /-original/);
  assert.equal(fs.readFileSync(target, "utf8"), "original\n");
  apply(project, two, false);
  assert.equal(fs.readFileSync(target, "utf8"), "two\n");
  apply(project, two, true);
  assert.equal(fs.readFileSync(target, "utf8"), "original\n");
});
test("Conflicting branches, deletion and path escapes fail closed", () => {
  const root = repo(),
    s = [
      { node: "A", dependsOn: [] },
      { node: "B", dependsOn: [] },
    ];
  const draft = draftProposal("a.txt", "one");
  const merge = (a, b) => mergeStage(root, [], s, [a, b], new Map(), new Map());
  assert.throws(() => merge([draft], [draftProposal("a.txt", "two")]));
  assert.throws(() => merge([{ ...draft, after: null }], []));
  assert.throws(() => merge([{ ...draft, name: "../escape.txt" }], []));
});
