import { describeDbError } from './logSafe.js';

/**
 * Runs the schema bootstrap until it succeeds. After a failure it retries with a capped, doubling
 * delay: on a timer for a long-running server, and on the next request for a short-lived instance.
 * Only one run is in flight at a time. Without `background` there is no timer: a serverless instance
 * may be suspended between requests, so work must only run while a request is waiting for it.
 */
export function createReadiness(init: () => Promise<unknown>, { baseMs = 500, capMs = 60_000, background = true } = {}) {
  let ready = false;
  let running: Promise<void> | null = null;
  let timer: NodeJS.Timeout | undefined;
  let failures = 0;
  let retryAt = 0;

  const attempt = (): Promise<void> => {
    clearTimeout(timer);
    running ??= init()
      .then(
        () => { ready = true; },
        (err: unknown) => {
          const delay = Math.min(capMs, baseMs * 2 ** failures++);
          retryAt = Date.now() + delay;
          console.error(`Database initialization failed, retrying in ${delay} ms:`, describeDbError(err));
          if (!background) return;
          timer = setTimeout(() => void attempt(), delay);
          timer.unref();
        },
      )
      .finally(() => { running = null; });
    return running;
  };

  return async function ensureReady(): Promise<boolean> {
    if (!ready && (running || Date.now() >= retryAt)) await attempt();
    return ready;
  };
}
