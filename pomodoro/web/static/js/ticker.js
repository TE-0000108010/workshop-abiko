export function createTicker(set = setInterval, clear = clearInterval) {
  let interval;
  return {
    start(tick) {
      if (interval === undefined) interval = set(tick, 100);
    },
    stop() {
      if (interval === undefined) return;
      clear(interval);
      interval = undefined;
    },
  };
}
