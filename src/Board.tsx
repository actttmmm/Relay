import { fiveHour } from "./quota";
import React from "react";
import { RefreshCw, ChevronRight } from "lucide-react";
import {
  Lang,
  t,
  effortLabel,
  formatDateTime,
  agentLabel,
  agentShortLabel,
  statusVersionLabel,
} from "./i18n";

const suffix = /-(none|low|medium|high|xhigh|max)$/;
export function selectModel(x: any, k: string, model: string) {
  return {
    ...x,
    models: { ...x.models, [k]: model },
    efforts: { ...x.efforts, [k]: "" },
  };
}
export function Effort({ info, x, k, change, lang = "en" }: any) {
  if (!info.efforts && !["codex", "agy", "deepseek"].includes(k)) return null;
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
      aria-label={
        lang === "zh-CN" ? `${k} 思考强度` : `${k} reasoning effort`
      }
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
          ? t(lang, "effortDefault") +
            (base ? " · " + effortLabel(lang, base) : "")
          : t(lang, "effortNotAdjustable")}
      </option>
      {options.map((v) => (
        <option key={v} value={v}>
          {lang === "zh-CN"
            ? `${effortLabel(lang, v)} · ${v}`
            : effortLabel(lang, v)}
        </option>
      ))}
    </select>
  );
}
function rows(k: string, info: any, lang: Lang) {
  if (k === "codex")
    return (info.windows || []).map((w: any) => ({
      label:
        w.minutes === 10080
          ? t(lang, "weekly")
          : w.minutes
            ? t(lang, "hoursUnit", { n: w.minutes / 60 })
            : t(lang, "windowFallback", { n: "" }).trim(),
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
              ? t(lang, "claudeAndGpt")
              : family) +
          " · " +
          (span.startsWith("Five")
            ? t(lang, "fiveHours")
            : span.startsWith("Weekly")
              ? t(lang, "weekly")
              : span),
        value: parseFloat(pct),
        reset: Date.parse(time),
      },
    ];
  });
}
export function Board({
  data,
  run,
  Avatar,
  labels,
  open,
  lang = "en",
}: any) {
  const x = data.settings;
  const save = (settings: any) => run("settings", { settings });
  return (
    <div className="content board">
      <div className="boardHead">
        <small>{t(lang, "boardHeader")}</small>
        <button
          title={t(lang, "refreshQuotasTitle")}
          disabled={data.detecting}
          onClick={() => run("detect")}
        >
          <RefreshCw className={data.detecting ? "spin" : ""} />
        </button>
      </div>
      {!x.agentOrder?.length && <small>{t(lang, "boardEmptyHint")}</small>}
      {((x.agentOrder || []) as string[]).map((k) => {
        const info = data.status[k],
          limits = rows(k, info, lang),
          reserve = x.reserve?.[k] || 0;
        const model =
          x.models[k] ||
          info.defaultModel ||
          (k === "agy" ? t(lang, "cliDefault") : info.models[0] || t(lang, "cliDefault"));
        const quota = fiveHour(k, info, x.models[k]);
        const name =
          labels?.[k] && k !== "deepseek"
            ? k === "local"
              ? agentLabel(lang, "local")
              : labels[k]
            : agentShortLabel(lang, k, data.names);
        return (
          <div className="boardRow" key={k}>
            <div className="boardLine">
              <button
                title={t(lang, "switchModelTitle", { name: model || name })}
                onClick={() => open(k)}
              >
                <Avatar a={k} size={18} />
                <b>{name}</b>
              </button>
              <Effort k={k} x={x} info={info} change={save} lang={lang} />
              {k === "local" && <small>{t(lang, "localTag")}</small>}
            </div>
            <details>
              <summary title={model}>
                <span>{info.ok ? model : t(lang, "disconnected")}</span>
                <em className={quota !== null && quota <= reserve ? "bad" : ""}>
                  {k === "local"
                    ? t(lang, "noCloudQuota")
                    : quota === null
                      ? ["agy", "codex"].includes(k)
                        ? t(lang, "fiveHourUnknown")
                        : t(lang, "quotaUnknownShort")
                      : t(lang, "fiveHourLeft", { pct: quota })}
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
                      ? lang === "zh-CN"
                        ? `${formatDateTime(lang, w.reset)} 重置`
                        : `${t(lang, "resetsPrefix")}${formatDateTime(lang, w.reset)}`
                      : t(lang, "resetUnavailable")}
                  </small>
                </div>
              ))}
              {["codex", "agy"].includes(k) && (
                <>
                  <label>
                    {t(lang, "reserveOfficialQuota")}
                    <select
                      aria-label={
                        lang === "zh-CN"
                          ? `${k} 额度保留线`
                          : `${k} quota reserve`
                      }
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
                          {v ? v + "%" : t(lang, "off")}
                        </option>
                      ))}
                    </select>
                  </label>
                  <small>
                    {t(lang, "reserveHint")}
                    {k === "agy" ? t(lang, "agyReserveSuffix") : ""}
                  </small>
                </>
              )}
              {info.capabilities?.manual && (
                <small>{t(lang, "apiBoardNote")}</small>
              )}
              {data.catalog?.[k]?.args && (
                <small>
                  {t(lang, "externalAcpBoardNote", {
                    version: statusVersionLabel(lang, info.version),
                  })}
                </small>
              )}
              {k === "deepseek" && (
                <small>{t(lang, "deepseekBoardNote")}</small>
              )}
              {k === "local" && <small>{t(lang, "localBoardNote")}</small>}
            </details>
          </div>
        );
      })}
    </div>
  );
}
