import assert from 'node:assert/strict';
import test from 'node:test';
import { createEffects } from './static/js/effects.js';

test('音を操作時に初期化し、完了音を 3 組に分けて再生する', async () => {
  const starts = [];
  let resumed = 0;
  const audio = {
    state: 'suspended',
    currentTime: 100,
    async resume() { this.state = 'running'; resumed++; },
    createOscillator() {
      return { frequency: {}, connect() {}, start: at => starts.push(at), stop() {} };
    },
    createGain() {
      return { connect() {}, gain: { setValueAtTime() {}, linearRampToValueAtTime() {} } };
    },
  };
  const effects = createEffects({ createAudioContext: () => audio });
  effects.playCue('finishAlarm');
  assert.equal(starts.length, 0);
  await effects.prepareAudio();
  effects.playCue('finishAlarm');
  assert.equal(resumed, 1);
  assert.deepEqual(starts.map(at => Math.round((at - 100) * 1000)), [0, 150, 460, 610, 920, 1070]);
});

test('通知は許可済みでページが見えないときだけ表示する', async () => {
  const sent = [];
  class Notification {
    static permission = 'default';
    static async requestPermission() {
      Notification.permission = 'granted';
      return Notification.permission;
    }
    constructor(title, { body }) { sent.push([title, body]); }
  }
  const page = { hidden: true };
  const effects = createEffects({ notification: Notification, page });
  effects.notifyCompletion('work');
  assert.deepEqual(sent, []);
  assert.equal(await effects.requestNotifications(), 'granted');
  page.hidden = false;
  effects.notifyCompletion('work');
  assert.deepEqual(sent, []);
  page.hidden = true;
  effects.notifyCompletion('shortBreak');
  assert.deepEqual(sent, [['ポモドーロタイマー', '短い休憩が終了しました。']]);

  effects.updateTitle({ alert: 'critical', time: '00:09', phaseLabel: '作業中' });
  assert.match(page.title, /^⚠ 00:09 - 作業中/);
});
