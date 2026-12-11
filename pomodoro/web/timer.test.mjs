import assert from 'node:assert/strict';
import test from 'node:test';
import { createTimer, remainingMs, transition } from './static/js/timer.js';

test('一時停止中は残り時間が減らず、再開時に新しい終了時刻を計算する', () => {
  const started = transition(createTimer(5000), 'start', 1000);
  const paused = transition(started, 'pause', 2500);
  assert.equal(paused.status, 'paused');
  assert.equal(remainingMs(paused, 10000), 3500);
  const resumed = transition(paused, 'start', 10000);
  assert.equal(remainingMs(resumed, 11000), 2500);
});

test('長い tick 間隔でも期限で完了し、後続の tick では再度完了しない', () => {
  const started = transition(createTimer(5000), 'start', 1000);
  assert.equal(remainingMs(started, 5999), 1);
  const completed = transition(started, 'tick', 16000);
  assert.equal(completed.status, 'completed');
  assert.equal(completed.endAt, 6000);
  assert.equal(remainingMs(completed, 16000), 0);
  assert.equal(transition(completed, 'tick', 20000), completed);
});

test('リセットは計測済みの時間を破棄して現在フェーズを待機に戻す', () => {
  const started = transition(createTimer(300000), 'start', 1000);
  assert.equal(transition(started, 'start', 5000), started);
  const reset = transition(started, 'reset', 5000);
  assert.equal(reset.status, 'idle');
  assert.equal(remainingMs(reset, 5000), 300000);
  assert.equal(transition(reset, 'tick', 310000), reset);
});
