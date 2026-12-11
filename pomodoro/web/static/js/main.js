import { alertCues, defaultAlerts } from './alert.js';
import { createApiClient } from './api.js';
import { createEffects } from './effects.js';
import { completionMessage, defaultDurations, nextPhase } from './phase.js';
import { createProgress } from './progress.js';
import { createTicker } from './ticker.js';
import { createTimer, remainingMs, transition } from './timer.js';
import { createUI } from './ui.js';
import { toViewModel } from './viewModel.js';

export function createApp({
  render, ticker = createTicker(), now = Date.now, durations = defaultDurations,
  alerts = defaultAlerts, effects, reportError = console.error,
  soundEnabled = true, autoStartEnabled = false,
  recordSession,
  makeID = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join(''),
}) {
  let phase = 'work';
  let completedCount = 0;
  let state = createTimer(durations.workSec * 1000);
  let previousMs = state.durationMs + 1;
  let statusMessage = '';

  function show(time) {
    const view = { ...toViewModel(state, time, phase, alerts), statusMessage };
    render(view);
    effects?.updateTitle?.(view);
  }

  function prepareAudio() {
    if (soundEnabled) effects?.prepareAudio().catch(reportError);
  }

  function audioEffect(run) {
    if (!effects) return;
    try {
      run(effects);
    } catch (error) {
      reportError(error);
    }
  }

  function dispatch(event) {
    const time = now();
    const wasRunning = state.status === 'running';
    state = transition(state, event, time);
    if (event !== 'tick') statusMessage = '';
    if (event === 'reset') {
      audioEffect(audio => audio.stopAudio());
      previousMs = state.durationMs + 1;
    } else if (wasRunning) {
      const left = remainingMs(state, time);
      if (soundEnabled && state.status !== 'paused') {
        for (const cue of alertCues(previousMs, left, alerts)) audioEffect(audio => audio.playCue(cue));
      }
      previousMs = Math.min(previousMs, left);
      if (state.status === 'paused') audioEffect(audio => audio.stopAudio());
    }
    if (state.status === 'completed') {
      statusMessage = completionMessage(phase);
      try {
        effects?.notifyCompletion?.(phase);
      } catch (error) {
        reportError(error);
      }
      if (phase === 'work') {
        completedCount++;
        recordSession?.({
          id: makeID(),
          type: 'work',
          durationSec: state.durationMs / 1000,
          completedAt: new Date(state.endAt).toISOString(),
        });
      }
      phase = nextPhase(phase, completedCount);
      state = createTimer(durations[`${phase}Sec`] * 1000);
      previousMs = state.durationMs + 1;
      if (autoStartEnabled) state = transition(state, 'start', time);
    }
    if (state.status === 'running') ticker.start(() => dispatch('tick'));
    else ticker.stop();
    show(time);
  }

  show(now());
  return {
    toggle() {
      if (state.status === 'running') {
        dispatch('pause');
      } else {
        prepareAudio();
        dispatch('start');
      }
    },
    setAutoStartEnabled(enabled) {
      autoStartEnabled = enabled;
    },
    reset: () => dispatch('reset'),
    setSoundEnabled(enabled) {
      soundEnabled = enabled;
      if (enabled) prepareAudio();
      else audioEffect(audio => audio.stopAudio());
    },
  };
}

export async function startBrowserApp(root) {
  const ui = createUI(root);
  const api = createApiClient({ fetch: window.fetch.bind(window) });
  const storage = {
    getItem: key => window.localStorage.getItem(key),
    setItem: (key, value) => window.localStorage.setItem(key, value),
  };
  const progress = createProgress({ api, render: ui.renderStats, storage });
  void progress.refresh();
  void progress.flush();
  const syncProgress = () => {
    void progress.flush();
    void progress.refresh();
  };
  window.addEventListener('online', syncProgress);
  window.setInterval(syncProgress, 30000);
  const settings = await loadTimerSettings(api, ui.reportTimerMessage);
  const effects = createEffects();
  const soundEnabled = readSoundPreference(storage, ui.reportPreferencesMessage);
  const autoStartEnabled = readPreference(
    storage, autoStartKey, false, ui.reportPreferencesMessage, '自動開始の設定を読み込めませんでした。',
  );
  const app = createApp({
    render: ui.render, effects, recordSession: progress.record,
    reportError(error) {
      console.error(error);
      ui.reportPreferencesMessage('音または通知を利用できませんでした。タイマーは動作します。');
    },
    durations: settings, alerts: settings,
    soundEnabled, autoStartEnabled,
  });
  ui.bind(app);
  bindPreferences(ui, app, effects, storage, { soundEnabled, autoStartEnabled });
}

const soundKey = 'pomodoro.soundEnabled';
const autoStartKey = 'pomodoro.autoStart';

export function readSoundPreference(storage, displayMessage, reportError = console.error) {
  return readPreference(storage, soundKey, true, displayMessage, '保存した音の設定を読み込めませんでした。', reportError);
}

function readPreference(storage, key, fallback, displayMessage, message, reportError = console.error) {
  try {
    const stored = storage.getItem(key);
    if (stored === null) return fallback;
    if (stored === 'true' || stored === 'false') return stored === 'true';
    throw new Error(`Invalid stored preference: ${key}`);
  } catch (error) {
    reportError(error);
    displayMessage(message);
    return fallback;
  }
}

function bindPreferences(ui, app, effects, storage, preferences) {
  function save(key, enabled, message) {
    try {
      storage.setItem(key, String(enabled));
    } catch (error) {
      console.error(error);
      ui.reportPreferencesMessage(message);
    }
  }
  ui.bindPreferences({
    ...preferences,
    setSoundEnabled(enabled) {
      app.setSoundEnabled(enabled);
      save(soundKey, enabled, '音の設定を保存できませんでした。');
    },
    setAutoStartEnabled(enabled) {
      app.setAutoStartEnabled(enabled);
      save(autoStartKey, enabled, '自動開始の設定を保存できませんでした。');
    },
    async requestNotifications() {
      try {
        const permission = await effects.requestNotifications();
        ui.reportPreferencesMessage({
          granted: '別のタブを表示中に、完了を通知します。',
          denied: '通知はブラウザでブロックされています。',
          default: '通知はまだ許可されていません。',
          unsupported: 'この環境はデスクトップ通知に対応していません。',
        }[permission]);
      } catch (error) {
        console.error(error);
        ui.reportPreferencesMessage('デスクトップ通知の許可を確認できませんでした。');
      }
    },
  });
}

export async function loadTimerSettings(api, displayMessage, reportError = console.error) {
  try {
    const settings = await api.timerConfig();
    const keys = [...Object.keys(defaultDurations), ...Object.keys(defaultAlerts)];
    if (!settings || !keys.every(key => Number.isInteger(settings[key]) && settings[key] > 0) ||
      settings.countdownBeepSec > 60 || settings.countdownBeepSec > settings.criticalSec ||
      settings.criticalSec >= settings.warningSec || keys.some(key => settings[key] > 86400)) {
      throw new Error('Invalid timer configuration');
    }
    return settings;
  } catch (error) {
    reportError(error);
    displayMessage('タイマー設定を取得できなかったため、初期設定で動作します。');
    return undefined;
  }
}

if (typeof document !== 'undefined') void startBrowserApp(document.getElementById('app'));
