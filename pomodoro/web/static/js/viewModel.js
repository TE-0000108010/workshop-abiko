import { alertLevel } from './alert.js';
import { formatClock, ringDashOffset } from './format.js';
import { phaseLabels } from './phase.js';
import { remainingMs } from './timer.js';

export function toViewModel(state, now, phase, alerts) {
  const remaining = remainingMs(state, now);
  return {
    time: formatClock(remaining),
    alert: state.status === 'idle' ? 'normal' : alertLevel(remaining, alerts),
    phase,
    phaseLabel: phaseLabels[phase],
    ringOffset: ringDashOffset(100, remaining / state.durationMs),
    toggleLabel: { running: '一時停止', paused: '再開' }[state.status] ?? '開始',
    toggleDisabled: state.status === 'completed',
  };
}
