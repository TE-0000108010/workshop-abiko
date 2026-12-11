import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { ApiError, createApiClient } from './static/js/api.js';
import { loadTimerSettings } from './static/js/main.js';
import { createProgress } from './static/js/progress.js';

const fixture = JSON.parse(await readFile(new URL('../testdata/api/session.json', import.meta.url)));

test('設定 API の値を利用し、不正な応答では初期値使用を知らせる', async () => {
  const config = { workSec: 75, shortBreakSec: 5, longBreakSec: 15, warningSec: 20, criticalSec: 10, countdownBeepSec: 3 };
  const calls = [];
  const api = createApiClient({ async fetch(url) {
    assert.equal(url, '/api/config');
    return Response.json(config);
  } });
  const notify = message => calls.push(message);
  assert.deepEqual(await loadTimerSettings(api, notify), config);
  assert.deepEqual(calls, []);
  config.workSec = -1;
  const errors = [];
  assert.equal(await loadTimerSettings(api, notify, error => errors.push(error)), undefined);
  assert.match(calls[0], /初期設定/);
  assert.equal(errors.length, 1);
});

test('共有契約どおりに作業を送信し、記録後に進捗を読み直す', async () => {
  const calls = [];
  const api = createApiClient({ async fetch(url, options) {
    calls.push([url, options]);
    return url.endsWith('/sessions')
      ? new Response(null, { status: 201 })
      : Response.json(fixture.stats);
  } });
  const views = [];
  const progress = createProgress({ api, render: (...items) => views.push(items) });
  await progress.record(fixture.record);
  assert.equal(calls[0][0], '/api/sessions');
  assert.equal(calls[0][1].method, 'POST');
  assert.deepEqual(JSON.parse(calls[0][1].body), fixture.record);
  assert.equal(calls[1][0], '/api/stats/today');
  assert.deepEqual(views.at(-1), [fixture.stats, '']);
});

test('送信結果が不明でも保留を復元し、同じ ID を再送する', async () => {
  const cache = new Map();
  const storage = { getItem: key => cache.get(key) ?? null, setItem: (key, value) => cache.set(key, value) };
  const received = [];
  const errors = [];
  let online = false;
  const api = {
    async recordSession(record) {
      received.push(record.id);
      if (!online) throw new TypeError('connection lost after send');
    },
    async todayStats() { return fixture.stats; },
  };
  const views = [];
  const options = { api, storage, render: (...items) => views.push(items), reportError: error => errors.push(error) };
  await createProgress(options).record(fixture.record);
  assert.match(views.at(-1)[1], /後で再送/);
  assert.equal(errors.length, 1);

  online = true;
  const restored = createProgress(options);
  await Promise.all([restored.flush(), restored.flush()]);
  await createProgress(options).flush();
  assert.deepEqual(received, [fixture.record.id, fixture.record.id]);
  assert.deepEqual(views.at(-1), [fixture.stats, '']);
});

test('再送できない入力はエラー表示して除外し、後続セッションを妨げない', async () => {
  const attempts = [];
  const views = [];
  const progress = createProgress({
    api: {
      async recordSession(record) {
        attempts.push(record.id);
        if (record.id === 'invalid') throw new ApiError(409);
      },
      async todayStats() { return fixture.stats; },
    },
    render: (...items) => views.push(items),
    reportError: () => {},
  });
  await Promise.all([progress.record({ ...fixture.record, id: 'invalid' }), progress.record(fixture.record)]);
  await progress.flush();
  assert.deepEqual(attempts, ['invalid', fixture.record.id]);
  assert.deepEqual(views.at(-1)[0], fixture.stats);
  assert.match(views.at(-1)[1], /保存できない/);
});

test('記録に失敗した場合は前の統計を維持し、失敗を表示する', async () => {
  const api = createApiClient({ async fetch(url) {
    return url.endsWith('/sessions') ? new Response(null, { status: 503 }) : Response.json(fixture.stats);
  } });
  const views = [];
  const errors = [];
  const progress = createProgress({ api, render: (...items) => views.push(items), reportError: error => errors.push(error) });
  await progress.refresh();
  await progress.record(fixture.record);
  assert.deepEqual(views.at(-1)[0], fixture.stats);
  assert.match(views.at(-1)[1], /記録できません/);
  assert.ok(errors[0] instanceof ApiError && errors[0].status === 503);
});
