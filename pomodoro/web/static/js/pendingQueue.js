export function enqueue(queue, entry) {
  return queue.some(item => item.id === entry.id) ? queue : [...queue, entry];
}

export function dequeue(queue, id) {
  return queue.filter(entry => entry.id !== id);
}

export function readQueue(value) {
  if (value === null) return [];
  const queue = JSON.parse(value);
  if (!Array.isArray(queue) || !queue.every(entry =>
    entry && typeof entry.id === 'string' && entry.id !== '' && entry.type === 'work' &&
    Number.isInteger(entry.durationSec) && entry.durationSec > 0 &&
    typeof entry.completedAt === 'string' && Number.isFinite(Date.parse(entry.completedAt)))) {
    throw new Error('Invalid pending session queue');
  }
  return queue;
}
