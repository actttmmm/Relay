import { createInterface } from "node:readline";
const send = (packet) =>
  console.log(JSON.stringify({ jsonrpc: "2.0", ...packet }));
let prompt;
for await (const line of createInterface({ input: process.stdin })) {
  const { id, method, result } = JSON.parse(line);
  if (method === "initialize") send({ id, result: { protocolVersion: 1 } });
  else if (method === "session/new")
    send({ id, result: { sessionId: "fixture" } });
  else if (method === "session/prompt") {
    prompt = id;
    send({
      id: 99,
      method: "session/request_permission",
      params: {
        toolCall: {
          kind: "edit",
          title: "模拟编辑",
          rawInput: { path: "example.txt" },
        },
        options: [
          { kind: "allow_once", optionId: "yes" },
          { kind: "reject_once", optionId: "no" },
        ],
      },
    });
  } else if (id === 99) {
    send({
      method: "session/update",
      params: {
        update: {
          sessionUpdate: "agent_message_chunk",
          content: { type: "text", text: result.outcome.optionId },
        },
      },
    });
    send({ id: prompt, result: { stopReason: "end_turn" } });
  } else send({ id, error: { code: -32601, message: "unexpected " + method } });
}
