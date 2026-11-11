export type Scheduler = { touch(): void; cancel(): void };

// Revisa tras una pausa de delayMs; si se tipea sin parar, igual revisa cada maxWaitMs.
export function createScheduler(delayMs: number, run: () => void, maxWaitMs = Infinity): Scheduler {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let firstTouch: number | undefined;
  const cancel = () => {
    clearTimeout(timer);
    firstTouch = undefined;
  };
  return {
    touch() {
      clearTimeout(timer);
      const now = Date.now();
      firstTouch ??= now;
      const wait = Math.max(0, Math.min(delayMs, firstTouch + maxWaitMs - now));
      timer = setTimeout(() => {
        firstTouch = undefined;
        try {
          run();
        } catch (err) {
          console.warn('[correctorcillo] revisión fallida', err);
        }
      }, wait);
    },
    cancel,
  };
}
