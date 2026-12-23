import { t, stepTitleLabel, stateLabel } from "./i18n.mjs";

// No transport is created in V1. The implementations must be explicitly replaced.
export class RemoteAccess {
  enabled = false;
  async listen() {
    throw Error(t("remoteDisabled"));
  }
}
export class DriveSync {
  enabled = false;
  async publishSummary() {
    throw Error(t("driveDisabled"));
  }
}
export function report(task) {
  const lines = [
    t("reportHeading"),
    ...task.steps.map(
      (s) => "- " + stepTitleLabel(s.title) + " · " + stateLabel(s.state),
    ),
  ];
  if (task.files.length)
    lines.push(
      t("reportCopyChanges") +
        task.files
          .map((f) => f.name + " (+" + f.plus + " / −" + f.minus + ")")
          .join(t("listSep")),
    );
  if (task.remaining) lines.push(t("reportRemaining") + task.remaining);
  if (task.error) lines.push(t("reportBlocker") + task.error);
  if (!task.steps.some((s) => s.title === "自动化测试" && s.state === "已完成"))
    lines.push(t("reportTestsUnverified"));
  lines.push(t("reportNotWrittenBack"));
  return lines.join("\n\n");
}
