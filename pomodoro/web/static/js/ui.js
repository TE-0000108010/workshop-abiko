import { formatFocusTime } from './format.js';

export function isTimerShortcut(event) {
  return event.code === 'Space' && !event.repeat && !event.defaultPrevented &&
    !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
    !event.target?.isContentEditable &&
    !event.target?.closest?.('button, input, select, textarea, a[href], summary, [role="button"]');
}

export function createUI(root) {
  const find = id => root.querySelector(`#${id}`);
  const remaining = find('remaining');
  const phase = find('phase');
  const ring = find('ring');
  const toggle = find('toggle');
  const reset = find('reset');
  const completed = find('completed');
  const focus = find('focus');
  const statsMessage = find('stats-message');
  const warning = find('warning-icon');
  const sound = find('sound');
  const autoStart = find('auto-start');
  const timerStatus = find('timer-status');
  const settingsMessage = find('preferences-message');

  return {
    bind(app) {
      toggle.addEventListener('click', app.toggle);
      reset.addEventListener('click', app.reset);
      root.ownerDocument.addEventListener('keydown', event => {
        if (!toggle.disabled && isTimerShortcut(event)) {
          event.preventDefault();
          app.toggle();
        }
      });
    },
    bindPreferences({ soundEnabled, autoStartEnabled, setSoundEnabled, setAutoStartEnabled, requestNotifications }) {
      sound.checked = soundEnabled;
      autoStart.checked = autoStartEnabled;
      sound.addEventListener('change', () => setSoundEnabled(sound.checked));
      autoStart.addEventListener('change', () => setAutoStartEnabled(autoStart.checked));
      find('notifications').addEventListener('click', requestNotifications);
      find('preferences').hidden = false;
    },
    reportPreferencesMessage(message) {
      settingsMessage.textContent = message;
    },
    renderStats(stats, message) {
      completed.textContent = stats ? stats.completedCount : '—';
      focus.textContent = stats ? formatFocusTime(stats.focusSeconds) : '—';
      statsMessage.textContent = message;
    },
    reportTimerMessage(message) {
      find('timer-message').textContent = message;
    },
    render(view) {
      root.dataset.alert = view.alert;
      root.dataset.phase = view.phase;
      warning.hidden = view.alert !== 'critical';
      if (timerStatus.textContent !== view.statusMessage) timerStatus.textContent = view.statusMessage;
      if (remaining.textContent !== view.time) remaining.textContent = view.time;
      if (phase.textContent !== view.phaseLabel) phase.textContent = view.phaseLabel;
      ring.setAttribute('stroke-dashoffset', view.ringOffset);
      if (toggle.textContent !== view.toggleLabel) toggle.textContent = view.toggleLabel;
      toggle.disabled = view.toggleDisabled;
      reset.disabled = false;
    },
  };
}
