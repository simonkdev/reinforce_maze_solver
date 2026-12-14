import { clearProgressMotion, clearScoreMotion, progressFeedback, scoreFeedback } from './editor-motion.js';

const TICK_COUNT = 12;

export function createRunStats(root) {
  const byId = (id) => root.querySelector('#' + id);
  const fields = Object.fromEntries(['success', 'seconds', 'average', 'best', 'path', 'stat-epochs'].map((id) => [id, byId(id)]));
  const progress = byId('progress');
  const status = byId('status');
  const outcome = byId('outcome-note');
  const ticks = Array.from({ length: TICK_COUNT }, () => {
    const track = document.createElement('span'), fill = document.createElement('span');
    track.className = 'budget-tick';
    fill.className = 'budget-fill';
    track.append(fill);
    byId('budget-ticks').append(track);
    return fill;
  });
  let clock, startedAt;
  const paintBudget = (value) => {
    ticks.forEach((fill, index) => {
      const fraction = Math.min(1, Math.max(0, value * TICK_COUNT - index));
      fill.style.transform = `scaleX(${fraction})`;
    });
  };
  function setStatus(label, note = '') {
    status.textContent = label;
    status.dataset.state = ({ Idle: 'idle', Training: 'training', Solved: 'solved', Stopped: 'stopped' })[label] ?? 'notice';
    outcome.textContent = note;
    outcome.hidden = !note;
    if (note) status.setAttribute('aria-describedby', outcome.id);
    else status.removeAttribute('aria-describedby');
  }
  function budget(epochs, limit, immediate = false) {
    progress.max = limit;
    progress.value = epochs;
    fields['stat-epochs'].textContent = `${epochs} / ${limit}`;
    progressFeedback(paintBudget, epochs / limit, immediate);
  }
  function updateClock() {
    const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
    if (fields.seconds.textContent !== elapsed) fields.seconds.textContent = elapsed;
  }
  function stopClock() {
    if (clock === undefined) return;
    clearInterval(clock);
    clock = undefined;
    updateClock();
  }
  function startClock() {
    stopClock();
    startedAt = performance.now();
    updateClock();
    clock = setInterval(updateClock, 65);
  }
  function reset(limit) {
    stopClock();
    clearScoreMotion();
    for (const [id, field] of Object.entries(fields)) if (id !== 'stat-epochs') field.textContent = '–';
    budget(0, limit, true);
    setStatus('Idle');
  }
  function update(metrics, steps, shortest, solved) {
    const percent = `${Math.round(metrics.success_rate * 100)}%`;
    if (fields.success.textContent !== percent) {
      fields.success.textContent = percent;
      scoreFeedback(fields.success);
    }
    fields.average.textContent = metrics.avg_return.toFixed(3);
    fields.best.textContent = metrics.best_return.toFixed(3);
    fields.path.textContent = `${solved ? '' : '>'}${steps} / ${shortest}`;
  }
  return { status, setStatus, budget, reset, update, startClock, stopClock, settleBudget: () => clearProgressMotion(true) };
}
