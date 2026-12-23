import { t } from "./i18n.mjs";

export const catalog = {
  codex: { name: "Codex", cli: "codex", images: true },
  agy: { name: "Antigravity", cli: "agy" },
  deepseek: {
    name: "DeepSeek Harness",
    cli: "dsh",
    aliases: ["dsh", "deepseek"],
  },
  local: {
    name: "本地模型",
    cli: "Ollama",
    aliases: ["本地", "Local Model", "local", "qwen"],
    textOnly: true,
  },
  claude: { name: "Claude Code", cli: "claude-agent-acp", args: [] },
  cursor: { name: "Cursor CLI", cli: "cursor-agent", args: ["acp"] },
  gemini: { name: "Gemini CLI", cli: "gemini", args: ["--acp"] },
  opencode: { name: "OpenCode", cli: "opencode", args: ["acp"] },
  copilot: {
    name: "GitHub Copilot",
    cli: "copilot",
    args: ["--acp", "--stdio"],
  },
};
export const legacy = ["codex", "agy", "deepseek", "local"];
export const names = Object.fromEntries(
  Object.entries(catalog).map(([id, spec]) => [id, spec.name]),
);
export function capabilities(id) {
  const spec = catalog[id];
  return {
    images: !!spec?.images,
    native: id === "agy" || id === "deepseek",
    write: !!spec && !spec.textOnly,
    manual: !spec,
    full: !!spec && !spec.textOnly && !spec.args,
  };
}
export function connection(input, entries) {
  if (input.kind === "account") {
    if (
      typeof input.id !== "string" ||
      !Object.hasOwn(catalog, input.id) ||
      entries.some((e) => e.id === input.id)
    )
      throw Error(t("selectUnaddedAgent"));
    return { kind: "account", id: input.id, name: catalog[input.id].name };
  }
  if (!["api", "web"].includes(input.kind))
    throw Error(t("invalidConnectionKind"));
  const name = String(input.name || "").trim();
  if (!/^[\p{L}\p{N}][\p{L}\p{N} _.+-]{0,31}$/u.test(name))
    throw Error(t("invalidConnectionName"));
  const reserved = [
    "用户",
    "User",
    "全部",
    "All",
    "Local Model",
    "Relay",
    ...(input.kind === "web"
      ? Object.values(catalog).map((s) => s.name)
      : [
          ...Object.keys(catalog),
          ...Object.values(catalog).flatMap((s) => [
            s.name,
            s.cli,
            ...(s.aliases || []),
          ]),
        ]),
    ...entries.map((e) => e.name),
  ];
  if (reserved.some((v) => name.toLowerCase() === v.toLowerCase()))
    throw Error(t("connectionNameTaken"));
  let url;
  try {
    url = new URL(input.url);
  } catch {
    throw Error(t("invalidFullUrl"));
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (
    url.username ||
    url.password ||
    url.href.length > 1024 ||
    (url.protocol !== "https:" && !(loopback && url.protocol === "http:")) ||
    url.search ||
    url.hash
  )
    throw Error(t("invalidConnectionUrl"));
  const entry = {
    id: input.kind + "_" + crypto.randomUUID(),
    kind: input.kind,
    name,
    url: url.href,
  };
  if (input.kind === "api") {
    if (
      typeof input.model !== "string" ||
      !/^[\w.:/-]{1,120}$/.test(input.model)
    )
      throw Error(t("invalidModelId"));
    entry.model = input.model;
    entry.url = url.href
      .replace(/\/+$/, "")
      .replace(/\/chat\/completions$/, "");
    entry.requiresKey = !loopback || !!input.requiresKey;
  }
  if (
    entries.some(
      (e) =>
        e.kind === entry.kind && e.url === entry.url && e.model === entry.model,
    )
  )
    throw Error(t("duplicateConnection"));
  return entry;
}
