// Fake only CLI transports for the abrupt-restart integration test.
import assert from "node:assert/strict";
import path from "node:path";
import fs from "node:fs";
const id = process.argv[2];
assert.match(id, /^[a-f0-9-]{36}$/);
process.env.RELAY_DATA = path.resolve(".data/tests", id);
process.env.RELAY_PORT = "32767";
process.env.RELAY_LANG = "zh-CN";
const { agents } = await import("../adapters.mjs");
const first = process.argv[3] === "boot";
const plan = JSON.stringify({
  decision: "重启集成测试 · 模拟模型",
  tasks: [
    {
      id: "A",
      agent: "local",
      type: "draft",
      file: "input.txt",
      dependsOn: [],
      task: "return sample",
    },
    {
      id: "B",
      agent: "deepseek",
      type: "edit",
      dependsOn: ["A"],
      task: "read input and write output",
    },
  ],
});
for (const [id, a] of Object.entries(agents)) {
  a.detect = async () => (a.status = { ok: true, models: ["fixture"] });
  a.details = async () => {};
  a.send_message = async (o, run, emit) => {
    const s = run.step;
    let text;
    if (s.kind === "planner") {
      assert.ok(first);
      text = plan;
    } else if (s.node === "A") {
      assert.ok(first);
      text = "sample";
    } else if (s.node === "B") {
      assert.equal(id, "deepseek");
      assert.equal(o.full, false);
      assert.equal(
        fs.readFileSync(path.join(o.cwd, "input.txt"), "utf8"),
        "sample",
      );
      assert.match(o.prompt, /sample/);
      assert.ok(await run.ask({ kind: "受控模拟写入", access: "edit" }));
      if (first) {
        fs.writeFileSync(path.join(o.cwd, "partial.txt"), "discard on restart");
        process.exit(73); // No shutdown action or opportunity to flush job state.
      }
      assert.equal(fs.existsSync(path.join(o.cwd, "partial.txt")), false);
      fs.writeFileSync(path.join(o.cwd, "output.txt"), "verified");
      text = "B result";
      // Exhaust the simulated planner budget just before final review.
      agents.codex.status.windows = [{ remaining: 0, minutes: 300 }];
      agents.codex.status.quotaAt = Date.now();
    } else {
      assert.equal(s.kind, "finalReview");
      assert.equal(o.write, false);
      assert.equal(
        fs.readFileSync(path.join(o.cwd, "output.txt"), "utf8"),
        "verified",
      );
      assert.match(o.prompt, /B result/);
      text = JSON.stringify({ verdict: "pass", report: "模拟终审通过" });
    }
    emit({ text });
    return { text };
  };
}
await import("../server.mjs");
