export function formatClock(ms) {
  const seconds = Math.ceil(Math.max(0, ms) / 1000);
  return [Math.floor(seconds / 60), seconds % 60].map(value => String(value).padStart(2, '0')).join(':');
}

export function formatFocusTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${minutes}分`;
  return rest ? `${hours}時間${rest}分` : `${hours}時間`;
}

export function ringDashOffset(circumference, progress) {
  return circumference * (1 - Math.min(1, Math.max(0, progress)));
}
