export function fiveHour(key: string, info: any, model = ""): number | null {
  let values: number[] = [];
  if (key === "codex") {
    values = (info.windows || [])
      .filter((w: any) => w.minutes === 300)
      .map((w: any) => w.remaining);
  } else if (key === "agy") {
    for (const row of (info.quota || "").split(/\r?\n/)) {
      const [family, window, percent] = row.split("\t");
      if (
        window !== "Five Hour Limit Remaining" ||
        !/^\d+(\.\d+)?%$/.test(percent)
      )
        continue;
      if (
        model &&
        !(/claude|gpt/i.test(model) ? /claude|gpt/i : /gemini/i).test(family)
      )
        continue;
      values.push(parseFloat(percent));
    }
  }
  const valid = values.filter((v) => Number.isFinite(v) && v >= 0 && v <= 100);
  return valid.length ? Math.min(...valid) : null;
}
