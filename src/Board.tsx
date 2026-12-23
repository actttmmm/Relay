import React from "react";
import { RefreshCw, ChevronRight } from "lucide-react";
const levels: Record<string, string> = {
  none: "无",
  off: "关闭",
  low: "低",
  medium: "中",
  high: "高",
  xhigh: "很高",
  max: "最高",
  ultra: "极高",
  persistent: "持续",
};
const keys = ["codex", "agy", "deepseek", "local"];
const suffix = /-(none|low|medium|high|xhigh|max)$/;
export function selectModel(x: any, k: string, model: string) {
  return {
    ...x,
    models: { ...x.models, [k]: model },
    efforts: { ...x.efforts, [k]: "" },
  };
}
export function Effort({ info, x, k, change }: any) {
  if (k === "local") return null;
  const model =
    x.models[k] ||
    info.defaultModel ||
    (k === "agy" ? "default" : info.models[0]);
  const options: string[] = info.efforts?.[model] || [];
  const base =
    info.defaults?.[model] || (k === "agy" && model?.match(suffix)?.[1]);
  return (
    <select
      className="effort"
      aria-label={k + " 思考强度"}
      value={x.efforts?.[k] || ""}
      disabled={!options.length}
      onChange={(e) => {
        const effort = e.target.value;
        const variant =
          k === "agy" && x.models[k] && effort
            ? x.models[k].replace(suffix, "") + "-" + effort
            : null;
        change({
          ...x,
          models: variant ? { ...x.models, [k]: variant } : x.models,
          efforts: { ...x.efforts, [k]: effort },
        });
      }}
    >
      <option value="">
        {options.length
          ? "默认" + (base ? " · " + (levels[base] || base) : "")
          : "不可调节"}
      </option>
      {options.map((v) => (
        <option key={v} value={v}>
          {levels[v] || v} · {v}
        </option>
      ))}
    </select>
  );
}
function rows(k: string, info: any) {
  if (k === "codex")
    return (info.windows || []).map((w: any) => ({
      label:
        w.minutes === 10080
          ? "每周"
          : w.minutes
            ? w.minutes / 60 + " 小时"
            : "窗口",
      value: w.remaining,
      reset: w.resetsAt,
    }));
  if (k !== "agy") return [];
  return (info.quota || "").split(/\r?\n/).flatMap((s: string) => {
    const [family, span, pct, time] = s.split("\t");
    if (!/^\d+(\.\d+)?%$/.test(pct)) return [];
    return [
      {
        label:
          (family.startsWith("Gemini")
            ? "Gemini"
            : family.startsWith("Claude")
              ? "Claude / GPT"
              : family) +
          " · " +
          (span.startsWith("Five")
            ? "5 小时"
            : span.startsWith("Weekly")
              ? "每周"
              : span),
        value: parseFloat(pct),
        reset: Date.parse(time),
      },
    ];
  });
}
export function Board({ data, run, Avatar, labels, open }: any) {
  const x = data.settings;
  const save = (settings: any) => run("settings", { settings });
  return (
    <div className="content board">
      <div className="boardHead">
        <small>思考强度 · 下次任务生效</small>
        <button
          title="刷新官方额度"
          disabled={data.detecting}
          onClick={() => run("detect")}
        >
          <RefreshCw className={data.detecting ? "spin" : ""} />
        </button>
      </div>
      {((x.agentOrder || keys) as string[]).map((k) => {
        const info = data.status[k],
          limits = rows(k, info),
          reserve = x.reserve?.[k] || 0;
        const model =
          x.models[k] ||
          info.defaultModel ||
          (k === "agy" ? "CLI 默认" : info.models[0]);
        const quota = limits.length
          ? Math.min(...limits.map((w: any) => w.value))
          : null;
        const name = k === "deepseek" ? "DeepSeek" : labels[k];
        return (
          <div className="boardRow" key={k}>
            <div className="boardLine">
              <button
                title={"切换模型 · " + (model || name)}
                onClick={() => open(k)}
              >
                <Avatar a={k} size={18} />
                <b>{name}</b>
              </button>
              <Effort k={k} x={x} info={info} change={save} />
              {k === "local" && <small>本地运行</small>}
            </div>
            <details>
              <summary title={model}>
                <span>{info.ok ? model : "未连接"}</span>
                <em className={quota !== null && quota <= reserve ? "bad" : ""}>
                  {k === "local"
                    ? "无云端额度"
                    : quota === null
                      ? "额度暂不可获取"
                      : (limits.length > 1 ? "最低剩余 " : "剩余 ") +
                        quota +
                        "%"}
                </em>
                <ChevronRight />
              </summary>
              {limits.map((w: any, i: number) => (
                <div key={i} className="boardMeter">
                  <div>
                    {w.label}
                    <b>{w.value}%</b>
                  </div>
                  <progress max={100} value={w.value} />
                  <small>
                    {w.reset
                      ? new Date(w.reset).toLocaleString("zh-CN") + " 重置"
                      : "重置时间未提供"}
                  </small>
                </div>
              ))}
              {["codex", "agy"].includes(k) && (
                <>
                  <label>
                    保留官方额度
                    <select
                      aria-label={k + " 额度保留线"}
                      value={reserve}
                      onChange={(e) =>
                        save({
                          ...x,
                          reserve: {
                            ...x.reserve,
                            [k]: Number(e.target.value),
                          },
                        })
                      }
                    >
                      {[
                        0, 5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100,
                      ].map((v) => (
                        <option key={v} value={v}>
                          {v ? v + "%" : "关闭"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <small>
                    达到保留线后暂停新调用，自动调度会跳过。按官方快照判断，单次调用仍可能超过保留线。
                    {k === "agy" ? "CLI 默认模型按全部组最低值判断。" : ""}
                  </small>
                </>
              )}
              {k === "deepseek" && (
                <small>当前 Harness 账号通道没有返回官方剩余额度。</small>
              )}
              {k === "local" && <small>当前仅支持文字问答，思考关闭。</small>}
            </details>
          </div>
        );
      })}
    </div>
  );
}
