export function createTimer(durationMs) {
  return { status: 'idle', durationMs, savedMs: durationMs, endAt: null };
}

export function remainingMs(state, now) {
  return state.status === 'running'
    ? Math.min(state.savedMs, Math.max(0, state.endAt - now))
    : state.savedMs;
}

export function transition(state, event, now) {
  if (event === 'reset') return createTimer(state.durationMs);
  if (event === 'start' && (state.status === 'idle' || state.status === 'paused')) {
    return { ...state, status: 'running', endAt: now + state.savedMs };
  }
  if (state.status !== 'running' || (event !== 'tick' && event !== 'pause')) return state;

  const left = remainingMs(state, now);
  if (left === 0) return { ...state, status: 'completed', savedMs: 0 };
  if (event === 'pause') return { ...state, status: 'paused', savedMs: left, endAt: null };
  return state;
}
