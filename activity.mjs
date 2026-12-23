import { t } from "./i18n.mjs";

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
        expire(step.connected ? t("timeoutIdle") : t("timeoutInit"));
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
