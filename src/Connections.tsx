import { useState } from "react";
import { Check, Trash2 } from "lucide-react";
import { Lang, t, agentLabel, statusVersionLabel } from "./i18n";

type Entry = {
  id: string;
  name: string;
  kind: "account" | "api" | "web";
  url?: string;
  model?: string;
};

export function Connections({
  data,
  run,
  lang = "en",
}: {
  data: any;
  run: (op: string, payload: any) => Promise<void>;
  lang?: Lang;
}) {
  const entries: Entry[] = data.connections || [];
  const available = Object.keys(data.catalog || {}).filter(
    (id) => !data.status[id],
  );
  const [kind, setKind] = useState<Entry["kind"]>("account");
  const [pending, setPending] = useState(false);
  const [unlock, setUnlock] = useState("");
  const [error, setError] = useState("");
  const tabLabel = (id: Entry["kind"]) =>
    id === "account"
      ? t(lang, "connTabAccount")
      : id === "api"
        ? t(lang, "connTabApi")
        : t(lang, "connTabWeb");
  async function submit(op: string, payload: any) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await run(op, payload);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setPending(false);
    }
  }
  const current = entries.find((e) => e.id === unlock);
  return (
    <>
      {entries.length > 0 && <h3>{t(lang, "connAddedHeading")}</h3>}
      {entries.map((e) => {
        const displayName =
          e.kind === "account"
            ? agentLabel(lang, e.id, data.names)
            : e.name;
        const ver = data.status[e.id]?.version
          ? statusVersionLabel(lang, data.status[e.id].version)
          : "";
        return (
          <div className="line connection" key={e.id}>
            <div>
              <b>{displayName}</b>
              <small>{e.url || ver}</small>
              {e.model && (
                <small>
                  {e.model} · {ver}
                </small>
              )}
            </div>
            {e.kind === "api" && (
              <button
                disabled={pending}
                onClick={() => {
                  setUnlock(e.id);
                  setError("");
                }}
              >
                {t(lang, "connSetKey")}
              </button>
            )}
            <button
              title={t(lang, "connRemoveTitle", { name: displayName })}
              disabled={pending}
              onClick={() => {
                if (confirm(t(lang, "connRemoveConfirm", { name: displayName })))
                  submit("removeAgent", { id: e.id });
              }}
            >
              <Trash2 />
            </button>
          </div>
        );
      })}
      {current ? (
        <form
          className="connectForm"
          key={current.id}
          onSubmit={(e) => {
            e.preventDefault();
            submit("apiKey", {
              id: current.id,
              key: new FormData(e.currentTarget).get("key"),
            });
          }}
        >
          <b>{t(lang, "connSetRunKeyTitle", { name: current.name })}</b>
          <small>{t(lang, "connVerifyKeyUrl", { url: current.url || "" })}</small>
          <label>
            {t(lang, "connApiKeyLabel")}
            <input type="password" name="key" autoComplete="off" required />
          </label>
          <button className="primary" disabled={pending}>
            {t(lang, "connConfirmBtn")}
          </button>
          <button type="button" onClick={() => setUnlock("")}>
            {t(lang, "connCancelBtn")}
          </button>
        </form>
      ) : (
        <>
          <h3>{t(lang, "connAddHeading")}</h3>
          <div className="connectTabs">
            {(["account", "api", "web"] as Entry["kind"][]).map((id) => (
              <button
                key={id}
                aria-pressed={id === kind}
                onClick={() => {
                  setKind(id);
                  setError("");
                }}
              >
                {tabLabel(id)}
              </button>
            ))}
          </div>
          {kind === "account" ? (
            <>
              <small>{t(lang, "connAccountHint")}</small>
              {available.some((id) => data.catalog[id].args) && (
                <small>{t(lang, "connAcpWarn")}</small>
              )}
              {available.map((id) => {
                const item = data.catalog[id];
                const displayName = agentLabel(lang, id, data.names);
                return (
                  <div className="line connection" key={id}>
                    <div>
                      <b>{displayName}</b>
                      <small>
                        {item.cli} {item.args?.join(" ")}
                        {item.args && " · ACP"}
                      </small>
                    </div>
                    <button
                      disabled={pending}
                      aria-label={t(lang, "connAddItemAria", {
                        name: displayName,
                      })}
                      onClick={() =>
                        submit("addAgent", { entry: { kind, id } })
                      }
                    >
                      {t(lang, "connAddBtn")}
                    </button>
                  </div>
                );
              })}
              {!available.length && (
                <small>{t(lang, "connAllAdded")}</small>
              )}
            </>
          ) : (
            <form
              key={kind}
              className="connectForm"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                const key = f.get("key");
                submit("addAgent", {
                  entry: {
                    kind,
                    name: f.get("name"),
                    url: f.get("url"),
                    model: f.get("model"),
                    requiresKey: !!key,
                  },
                  key,
                });
              }}
            >
              <label>
                {t(lang, "connDisplayName")}
                <input
                  name="name"
                  maxLength={32}
                  placeholder={
                    kind === "api"
                      ? t(lang, "connModelPlaceholder")
                      : t(lang, "connWebPlaceholder")
                  }
                  required
                />
              </label>
              <label>
                {kind === "api"
                  ? t(lang, "connApiBaseUrl")
                  : t(lang, "connWebUrl")}
                <input
                  type="url"
                  name="url"
                  placeholder={
                    kind === "api" ? "http://127.0.0.1:1234/v1" : "https://…"
                  }
                  required
                />
              </label>
              {kind === "api" ? (
                <>
                  <label>
                    {t(lang, "connModelId")}
                    <input name="model" maxLength={120} required />
                  </label>
                  <label>
                    {t(lang, "connApiKeyLabel")}
                    <input
                      type="password"
                      name="key"
                      autoComplete="off"
                      placeholder={t(lang, "connKeyOptionalLocal")}
                    />
                  </label>
                  <small>{t(lang, "connApiHint1")}</small>
                  <small>{t(lang, "connApiHint2")}</small>
                </>
              ) : (
                <small>{t(lang, "connWebHint")}</small>
              )}
              <button className="primary" disabled={pending}>
                <Check />
                {t(lang, "connAddTypedBtn", { type: tabLabel(kind) })}
              </button>
            </form>
          )}
        </>
      )}
      {error && (
        <small className="bad" role="alert">
          {error}
        </small>
      )}
    </>
  );
}
