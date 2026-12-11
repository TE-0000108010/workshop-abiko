export const defaultAlerts = { warningSec: 60, criticalSec: 10, countdownBeepSec: 3 };

export function alertLevel(ms, { warningSec, criticalSec } = defaultAlerts) {
  if (ms <= 0) return 'normal';
  if (ms <= criticalSec * 1000) return 'critical';
  return ms <= warningSec * 1000 ? 'warning' : 'normal';
}

export function alertCues(previousMs, nextMs, { warningSec, countdownBeepSec } = defaultAlerts) {
  const crossed = ms => previousMs > ms && nextMs <= ms;
  if (crossed(0)) return ['finishAlarm'];

  const cues = [];
  if (crossed(warningSec * 1000)) cues.push('enterWarning');
  for (let second = countdownBeepSec; second > 0; second--) {
    if (crossed(second * 1000)) cues.push('countdownBeep');
  }
  return cues;
}
