import { ApiError } from './api.js';
import { dequeue, enqueue, readQueue } from './pendingQueue.js';

const queueKey = 'pomodoro.pendingSessions';

export function createProgress({ api, render, storage, reportError = console.error }) {
  let stats = null;
  let requestID = 0;
  let queue = [];
  let active;
  let statsError = '';
  let sendError = '';
  let storageError = '';
  let rejected = false;

  function show() {
    render(stats, [
      statsError,
      sendError,
      rejected ? '保存できない作業記録がありました。' : '',
      storageError,
    ].filter(Boolean).join(' '));
  }

  try {
    if (storage) queue = readQueue(storage.getItem(queueKey));
  } catch (error) {
    reportError(error);
    storageError = '保留中の作業記録を読み込めませんでした。';
  }

  function persist() {
    if (!storage) return;
    try {
      storage.setItem(queueKey, JSON.stringify(queue));
    } catch (error) {
      reportError(error);
      storageError = '保留中の作業記録をブラウザに保存できませんでした。';
    }
  }

  async function refresh() {
    const id = ++requestID;
    try {
      const result = await api.todayStats();
      if (id === requestID) {
        stats = result;
        statsError = '';
        show();
      }
    } catch (error) {
      reportError(error);
      if (id === requestID) {
        statsError = '今日の進捗を取得できませんでした。';
        show();
      }
    }
  }

  async function drain() {
    let recorded = false;
    while (queue.length) {
      const entry = queue[0];
      try {
        await api.recordSession(entry);
        recorded = true;
      } catch (error) {
        reportError(error);
        if (!(error instanceof ApiError) || error.status >= 500 || error.status === 408 || error.status === 429) {
          sendError = '作業の完了を記録できませんでした。後で再送します。';
          break;
        }
        rejected = true;
      }
      queue = dequeue(queue, entry.id);
      persist();
    }
    if (!queue.length) sendError = '';
    show();
    return recorded;
  }

  function flush() {
    if (!queue.length) return Promise.resolve();
    active ??= drain().then(recorded => {
      active = undefined;
      if (recorded) return refresh();
    }, error => {
      active = undefined;
      reportError(error);
      sendError = '作業記録の再送に失敗しました。';
      show();
    });
    return active;
  }

  function record(entry) {
    queue = enqueue(queue, entry);
    persist();
    return flush();
  }

  return { refresh, record, flush };
}
