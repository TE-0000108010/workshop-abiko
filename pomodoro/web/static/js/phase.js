export const defaultDurations = { workSec: 1500, shortBreakSec: 300, longBreakSec: 900 };

export const phaseLabels = { work: '作業中', shortBreak: '短い休憩', longBreak: '長い休憩' };

const completionMessages = { work: '作業が終了しました。', shortBreak: '短い休憩が終了しました。', longBreak: '長い休憩が終了しました。' };

export function completionMessage(phase) {
  return completionMessages[phase];
}

export function nextPhase(phase, completedCount) {
  if (phase !== 'work') return 'work';
  return completedCount % 4 === 0 ? 'longBreak' : 'shortBreak';
}
