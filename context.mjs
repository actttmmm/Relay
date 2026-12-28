import { t, authorName } from "./i18n.mjs";

// Local history estimates are separate from provider-reported token usage.
export function estimate(text) {
  let n = 0;
  for (const ch of text)
    n += ch.codePointAt(0) > 127 ? (ch.length > 1 ? 3 : 1.25) : 0.34;
  return Math.ceil(n);
}
function excerpt(text, n) {
  const chars = Array.from(text.trim());
  if (chars.length <= n) return chars.join("");
  if (n < 4) return "";
  const head = Math.ceil((n - 1) * 0.6);
  return (
    chars.slice(0, head).join("") + "…" + chars.slice(head + 1 - n).join("")
  );
}
const lines = (messages) =>
  messages
    .filter((x) => x.text?.trim() && !x.error)
    .map((x) => authorName(x.author) + " · " + x.text.trim());
export function history(c, end = c.messages.length) {
  return [
    c.context?.summary,
    ...lines(c.messages.slice(c.context?.through || 0, end)),
  ]
    .filter(Boolean)
    .join("\n");
}
export const threshold = (settings) =>
  settings.threshold || (settings.save ? 12000 : 32000);
export function contextView(c, settings) {
  const x = c.context || {};
  return {
    ...x,
    used: estimate(history(c)),
    threshold: threshold(settings),
    samples: c.samples || {},
  };
}
// Fold the oldest material into an extractive checkpoint without changing any source message.
export function compact(c, settings, reason = "", end = c.messages.length) {
  if (!reason && estimate(history(c, end)) < threshold(settings)) return false;
  const prev = c.context || {};
  const recent = lines(c.messages.slice(prev.through || 0, end));
  if (!recent.length && !reason) return false;
  const max = Math.min(settings.save ? 1800 : 6000, settings.compress);
  const older =
    prev.summary && recent.length
      ? excerpt(prev.summary, Math.floor(max * 0.22))
      : prev.summary || "";
  const keep = recent.length > 10 ? [recent[0], ...recent.slice(-9)] : recent;
  let left = max - older.length - keep.length;
  const parts = keep.map((line, i) => {
    const part = excerpt(line, Math.floor(left / (keep.length - i)));
    left -= part.length;
    return part;
  });
  const summary = [older, ...parts].filter(Boolean).join("\n").slice(0, max);
  c.context = {
    summary,
    through: end,
    at: Date.now(),
    count: (prev.count || 0) + 1,
    reason: reason || t("compactAutoReason"),
  };
  c.sessions = {};
  c.meters = {};
  return true;
}
// Use byte ceilings for the text that Relay sends. Never truncate the request itself.
export function fitPrompt(instructions, request, sections, local, window = 0) {
  const ceiling = local
    ? 2800
    : window >= 100000
      ? Math.min(240000, Math.floor(window * 0.48))
      : 28000;
  const remaining =
    ceiling - Buffer.byteLength(instructions + "\n\n" + request);
  if (remaining < 0)
    throw Error(
      t("promptTooLong", {
        scope: local ? t("scopeLocalModel") : t("scopeCurrentTask"),
      }),
    );
  const active = sections.filter(([, v]) => v);
  const fullLength = active.reduce(
    (n, [name, text]) =>
      n + Buffer.byteLength(name + t("referenceOnlySuffix") + text + "\n"),
    0,
  );
  let left = remaining,
    shortened = false;
  const background = active
    .map(([name, text], i) => {
      const room =
        fullLength <= remaining ? left : Math.floor(left / (active.length - i));
      const label = name + t("referenceOnlySuffix");
      let body = text;
      if (Buffer.byteLength(label + body + "\n") > room) {
        shortened = true;
        let lo = 0,
          hi = Math.min(room, body.length);
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2);
          if (Buffer.byteLength(label + excerpt(body, mid) + "\n") <= room)
            lo = mid;
          else hi = mid - 1;
        }
        body = excerpt(body, lo);
      }
      const part = body ? label + body + "\n" : "";
      left -= Buffer.byteLength(part);
      return part;
    })
    .join("");
  return {
    prompt: instructions + "\n" + background + "\n" + request,
    shortened,
  };
}
export function pressure(meter, next = 0) {
  if (!meter) return false;
  return meter.used + next >= (meter.size || 16384) * 0.75;
}
export function overflow(error) {
  return /context[_ ](?:length[_ ]exceeded|window|limit)|prompt (?:is )?too long|maximum context|too many input tokens|上下文.{0,8}(?:超限|过长|溢出)|max_tokens/i.test(
    error,
  );
}
