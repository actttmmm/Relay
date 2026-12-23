import { t } from "./i18n.mjs";

const url = "http://127.0.0.1:" + Number(process.env.RELAY_PORT || 32741);
const state = await (await fetch(url + "/state", { redirect: "error" })).json();
if (state.app !== "Relay") throw Error(t("portNotRunningRelay"));
const result = await fetch(url + "/action", {
  method: "POST",
  headers: { "x-relay": "1" },
  redirect: "error",
  body: JSON.stringify({ op: "quitIdle" }),
});
if (!result.ok) throw Error((await result.json()).error);
console.log(t("relayQuitRequested"));
