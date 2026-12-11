import assert from 'node:assert/strict';
import test from 'node:test';
import { alertCues, alertLevel } from './static/js/alert.js';

test('警告色は 60 秒と 10 秒に達した時点で切り替わる', () => {
  for (const [ms, level] of [[60001, 'normal'], [60000, 'warning'], [10001, 'warning'], [10000, 'critical'], [1, 'critical'], [0, 'normal']]) {
    assert.equal(alertLevel(ms), level);
  }
});

test('しきい値を飛び越えても通知し、同じ残り時間では重複しない', () => {
  assert.deepEqual(alertCues(60100, 59000), ['enterWarning']);
  assert.deepEqual(alertCues(59000, 59000), []);
  assert.deepEqual(alertCues(3100, 1900), ['countdownBeep', 'countdownBeep']);
  assert.deepEqual(alertCues(1900, 1000), ['countdownBeep']);
  assert.deepEqual(alertCues(3000, 0), ['finishAlarm']);
  assert.deepEqual(alertCues(0, 0), []);
});
