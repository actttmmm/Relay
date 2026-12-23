// One independent clock per worker. Only real protocol activity extends the deadline.
export function monitor(step, expire, now = Date.now) {
  let pending = 0,
    closed = false,
    timer;
  const arm = () => {
    clearTimeout(timer);
    if (closed || pending) return;
    step.lastActivity = now();
    step.deadline =
      step.lastActivity + (step.connected ? 60 * 60000 : 2 * 60000);
    timer = setTimeout(() => {
      if (!pending && !closed)
        expire(
          step.connected
            ? "连续 1 小时未收到 CLI 进展，已停止此分支。请检查终端后重试。"
            : "CLI 连接或初始化超过 2 分钟，请检查登录与网络后重试。",
        );
    }, step.deadline - step.lastActivity);
    timer.unref();
  };
  arm();
  return {
    touch(connected = false) {
      if (connected) step.connected = true;
      arm();
    },
    async wait(ask) {
      pending++;
      clearTimeout(timer);
      delete step.deadline;
      try {
        return await ask();
      } finally {
        pending--;
        arm();
      }
    },
    close() {
      closed = true;
      clearTimeout(timer);
      delete step.deadline;
    },
  };
}
