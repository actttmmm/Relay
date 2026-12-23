// No transport is created in V1. The implementations must be explicitly replaced.
export class RemoteAccess {
  enabled = false;
  async listen() {
    throw Error("远程访问未启用。后续版本需要独立身份认证与 Tailscale 配置。");
  }
}
export class DriveSync {
  enabled = false;
  async publishSummary() {
    throw Error("Google Drive 同步未启用");
  }
}
export function report(task) {
  const lines = [
    "### 协作报告",
    ...task.steps.map((s) => "- " + s.title + " · " + s.state),
  ];
  if (task.files.length)
    lines.push(
      "副本变更：" +
        task.files
          .map((f) => f.name + " (+" + f.plus + " / −" + f.minus + ")")
          .join("，"),
    );
  if (task.remaining) lines.push("仍需处理：" + task.remaining);
  if (task.error) lines.push("阻塞原因：" + task.error);
  if (!task.steps.some((s) => s.title === "自动化测试" && s.state === "已完成"))
    lines.push("自动化测试尚未验证。");
  lines.push("未写入原项目。");
  return lines.join("\n\n");
}
