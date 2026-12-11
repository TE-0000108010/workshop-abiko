import assert from 'node:assert/strict';
import test from 'node:test';
import { createApp, readSoundPreference } from './static/js/main.js';
import { isTimerShortcut } from './static/js/ui.js';

function setup(options = {}) {
  let time = Date.UTC(2026, 11, 11);
  let view;
  let tick;
  const app = createApp({
    now: () => time,
    render: next => { view = next; },
    ticker: {
      start: callback => { tick = callback; },
      stop: () => { tick = undefined; },
    },
    ...options,
  });
  return {
    app,
    view: () => view,
    advance: ms => { time += ms; tick?.(); },
  };
}

test('保存した消音設定を読み、消音でも完了を通知する', () => {
  const calls = [];
  const soundEnabled = readSoundPreference({ getItem: () => 'false' }, assert.fail);
  const { app, advance } = setup({
    durations: { workSec: 1, shortBreakSec: 1 },
    soundEnabled,
    effects: {
      async prepareAudio() { calls.push('prepare'); },
      playCue: cue => calls.push(cue),
      notifyCompletion: phase => calls.push(phase),
      stopAudio() {},
    },
  });
  app.toggle();
  advance(1000);
  assert.deepEqual(calls, ['work']);
  app.setSoundEnabled(true);
  assert.deepEqual(calls, ['work', 'prepare']);
});
test('開始・停止・再開・リセットの操作が残り時間とリングに反映される', () => {
  const { app, view, advance } = setup();
  assert.equal(view().time, '25:00');
  app.toggle();
  advance(15000);
  assert.equal(view().time, '24:45');
  assert.ok(view().ringOffset > 0);
  app.toggle();
  advance(2000);
  assert.equal(view().time, '24:45');
  assert.equal(view().toggleLabel, '再開');
  app.toggle();
  advance(1000);
  assert.equal(view().time, '24:44');
  app.reset();
  advance(1000);
  assert.equal(view().time, '25:00');
  assert.equal(view().ringOffset, 0);
});

test('自動開始のオンとオフで次フェーズの開始方式が変わる', () => {
  const { app, view, advance } = setup({
    durations: { workSec: 2, shortBreakSec: 3 },
  });
  app.setAutoStartEnabled(true);
  app.toggle();
  advance(5000);
  assert.equal(view().phase, 'shortBreak');
  assert.equal(view().toggleLabel, '一時停止');
  assert.equal(view().time, '00:03');
  assert.equal(view().statusMessage, '作業が終了しました。');

  app.setAutoStartEnabled(false);
  advance(3000);
  assert.equal(view().phase, 'work');
  assert.equal(view().toggleLabel, '開始');
  advance(1000);
  assert.equal(view().time, '00:02');
});

test('Space はタイマー操作に使い、リピートやフォーム本来の操作は奪わない', () => {
  assert.equal(isTimerShortcut({ code: 'Space' }), true);
  assert.equal(isTimerShortcut({ code: 'Space', repeat: true }), false);
  assert.equal(isTimerShortcut({ code: 'Space', target: { closest: () => ({}) } }), false);
  assert.equal(isTimerShortcut({ code: 'Space', target: { isContentEditable: true } }), false);
});

test('作業の完了 4 回ごとに長い休憩へ進み、リセットで回数は戻らない', () => {
  const { app, view, advance } = setup();
  for (let work = 1; work <= 4; work++) {
    assert.equal(view().phaseLabel, '作業中');
    app.toggle();
    advance(1500000);
    assert.equal(view().phaseLabel, work === 4 ? '長い休憩' : '短い休憩');
    assert.equal(view().time, work === 4 ? '15:00' : '05:00');
    app.toggle();
    advance(2000);
    app.reset();
    assert.equal(view().toggleLabel, '開始');
    app.toggle();
    advance(work === 4 ? 900000 : 300000);
  }
  assert.equal(view().phaseLabel, '作業中');
  assert.equal(view().time, '25:00');
});

test('作業だけを実際の期限で一度だけ記録し、休憩は記録しない', () => {
  const records = [];
  const { app, advance } = setup({
    durations: { workSec: 1, shortBreakSec: 1 },
    recordSession: entry => records.push(entry),
    makeID: () => 'example',
  });
  app.toggle();
  advance(3500);
  app.toggle();
  advance(2000);
  assert.deepEqual(records, [{
    id: 'example', type: 'work', durationSec: 1, completedAt: '2026-12-11T00:00:01.000Z',
  }]);
});

test('音の再生でエラーが発生しても、作業記録と休憩への移行は続く', () => {
  const errors = [];
  const records = [];
  const { app, view, advance } = setup({
    durations: { workSec: 1, shortBreakSec: 2 },
    effects: {
      async prepareAudio() {},
      playCue() { throw new Error('Audio unavailable'); },
    },
    recordSession: record => records.push(record),
    makeID: () => 'example',
    reportError: error => errors.push(error),
  });
  app.toggle();
  advance(2000);
  assert.equal(errors.length, 1);
  assert.equal(records.length, 1);
  assert.equal(view().phaseLabel, '短い休憩');
});

test('音を操作時に準備し、一時停止とリセットでは鳴らさない', () => {
  const calls = [];
  const { app, advance } = setup({
    durations: { workSec: 61, shortBreakSec: 5 },
    effects: {
      async prepareAudio() { calls.push('prepare'); },
      playCue: cue => calls.push(cue),
      stopAudio: () => calls.push('stop'),
    },
  });
  app.toggle();
  advance(1100);
  app.toggle();
  advance(60000);
  app.toggle();
  advance(56900);
  advance(3100);
  app.reset();
  assert.deepEqual(calls, ['prepare', 'enterWarning', 'stop', 'prepare', 'countdownBeep', 'finishAlarm', 'stop']);
});
