import assert from 'node:assert/strict';
import test from 'node:test';
import { formatClock, formatFocusTime, ringDashOffset } from './static/js/format.js';

test('カウントダウンは端数秒を切り上げ、終了前に 00:00 を表示しない', () => {
  for (const [ms, label] of [[1500000, '25:00'], [60001, '01:01'], [1, '00:01'], [0, '00:00'], [-1, '00:00']]) {
    assert.equal(formatClock(ms), label);
  }
});

test('集中時間は端数秒を切り捨てて時間と分で表示する', () => {
  for (const [sec, label] of [[59, '0分'], [3599, '59分'], [3600, '1時間'], [6059, '1時間40分']]) {
    assert.equal(formatFocusTime(sec), label);
  }
});

test('リングは満杯から空へ減り、計測範囲を越えない', () => {
  for (const [ratio, offset] of [[1, 0], [0.75, 25], [0, 100], [-0.5, 100], [1.5, 0]]) {
    assert.equal(ringDashOffset(100, ratio), offset);
  }
});
