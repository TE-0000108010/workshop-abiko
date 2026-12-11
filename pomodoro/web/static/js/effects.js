import { completionMessage } from './phase.js';

const patterns = {
  enterWarning: [0],
  countdownBeep: [0],
  finishAlarm: [0, 0.15, 0.46, 0.61, 0.92, 1.07],
};

export function createEffects({
  createAudioContext = () => new AudioContext(),
  notification = globalThis.Notification,
  page = globalThis.document,
} = {}) {
  let audio;
  let nextStart = 0;
  const active = new Set();

  return {
    async prepareAudio() {
      audio ??= createAudioContext();
      if (audio.state !== 'running') await audio.resume();
    },
    playCue(name) {
      if (!audio || audio.state !== 'running') return;
      const start = Math.max(audio.currentTime, nextStart);
      for (const offset of patterns[name]) {
        const at = start + offset;
        const tone = audio.createOscillator();
        const volume = audio.createGain();
        tone.frequency.value = 880;
        volume.gain.setValueAtTime(0, at);
        volume.gain.linearRampToValueAtTime(0.12, at + 0.01);
        volume.gain.linearRampToValueAtTime(0, at + 0.08);
        tone.connect(volume);
        volume.connect(audio.destination);
        active.add(tone);
        tone.onended = () => {
          active.delete(tone);
          tone.disconnect();
          volume.disconnect();
        };
        tone.start(at);
        tone.stop(at + 0.08);
        nextStart = at + 0.15;
      }
    },
    stopAudio() {
      for (const tone of active) tone.stop();
      active.clear();
      nextStart = 0;
    },
    updateTitle(view) {
      if (!page) return;
      const warning = view.alert === 'critical' ? '⚠ ' : '';
      const title = `${warning}${view.time} - ${view.phaseLabel} | ポモドーロタイマー`;
      if (page.title !== title) page.title = title;
    },
    requestNotifications() {
      if (!notification) return Promise.resolve('unsupported');
      if (notification.permission !== 'default') return Promise.resolve(notification.permission);
      return notification.requestPermission();
    },
    notifyCompletion(phase) {
      if (page?.hidden && notification?.permission === 'granted') {
        new notification('ポモドーロタイマー', { body: completionMessage(phase) });
      }
    },
  };
}

