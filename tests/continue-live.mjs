// Opt-in. Explicitly resume a rejected long-live test, never personal data.
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
const [id, tid] = process.argv.slice(2);
for (const value of [id, tid]) assert.match(value, /^[a-f0-9-]{36}$/);
const root = path.resolve(".data/tests", id);
const prev = JSON.parse(fs.readFileSync(path.join(root, "long.json"), "utf8"));
assert.ok(prev.some((x) => x.tid === tid && x.verdict === "changes"));
process.env.RELAY_DATA = root;
process.env.RELAY_PORT = "32766";
await import("../server.mjs");
async function api(body) {
  const r = await fetch(
    "http://127.0.0.1:32766/" + (body ? "action" : "state"),
    body
      ? {
          method: "POST",
          headers: { "x-relay": "1", "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const data = await r.json();
  assert.ok(r.ok, data.error);
  return data;
}
try {
  await wait(500);
  for (let i = 0; i < 120 && (await api()).detecting; i++) await wait(500);
  const state = await api(),
    chat = state.chats.find((c) => c.tasks[0]?.id === tid),
    cid = chat.id;
  const original = chat.tasks[0];
  assert.ok(original.recovery.resumable);
  assert.equal(original.recovery.suggested.length, 1);
  assert.ok(state.projects.every((p) => p.dir.startsWith(root + path.sep)));
  console.log("before", original.recovery);
  const result = await api({ op: "continueTask", tid, cid, confirm: true });
  assert.equal(result.tid, tid);
  let task, after;
  for (let i = 0; i < 900; i++) {
    await wait(500);
    after = await api();
    task = after.chats.find((c) => c.id === cid).tasks[0];
    if (task.end) break;
    assert.equal(after.approvals.length, 0);
  }
  const calls = after.usage
    .filter((u) => u.task === tid && u.step >= original.steps.length)
    .reverse();
  const details = {
    state: task.state,
    verdict: task.verdict,
    reused: task.reused,
    calls,
  };
  console.log(
    details,
    task.error,
    after.chats
      .find((c) => c.id === cid)
      .messages.slice(chat.messages.length)
      .map((m) => m.text.slice(0, 140)),
  );
  fs.writeFileSync(
    path.join(root, "resumed.json"),
    JSON.stringify(details, null, 2),
  );
  assert.equal(task.verdict, "pass");
  assert.equal(task.state, "等待验收");
  assert.ok(calls.every((x) => x.kind !== "planner"));
  assert.deepEqual(
    fs.readdirSync(state.projects.find((p) => p.id === chat.pid).dir),
    [".git"],
  );
} finally {
  await api({ op: "shutdown" });
}
