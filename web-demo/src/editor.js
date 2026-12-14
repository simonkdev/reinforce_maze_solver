import './editor.css';
import { MAZE_SIZE as N } from './maze.js';
import { defaultMaze, edge, paint, randomMaze, seeded } from './editor-model.js';
import {
  clearBoardMotion, clearRouteMotion, clearTrainingTrace,
  paintFeedback, refreshFeedback, revealRoute, showTrainingTrace, solvedFeedback,
} from './editor-motion.js';
import { createRunStats } from './run-stats.js';
import { createReturnChart } from './return-chart.js';

const byId = (id) => document.getElementById(id);
const form = byId('tools'), board = byId('board');
const runStats = createRunStats(document.querySelector('.stats'));
const returnChart = createReturnChart(byId('return-chart'));
const controls = ['reset', 'random', 'train', 'brushes', 'options'].map(byId);
const stop = byId('stop');
const options = Object.fromEntries(['epochs', 'batch', 'limit', 'seed'].map((id) => [id, byId(id)]));
const cellNames = ['Open', 'Wall', 'Start', 'End'];
const RUN_TIMEOUT_MS = 45000;
const PROGRESS_INTERVAL_MS = 145;
let maze = defaultMaze(), path = new Set(), run, nextId = 0, pointer = null, focusIndex = 0;

const cells = Array.from({ length: N * N }, (_, index) => {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'cell';
  button.tabIndex = index === 0 ? 0 : -1;
  button.dataset.index = index;
  button.toggleAttribute('data-edge', edge(Math.floor(index / N), index % N));
  return button;
});
board.append(...cells);

function renderBoard() {
  for (const [index, cell] of cells.entries()) {
    const row = Math.floor(index / N), col = index % N, value = maze[row][col];
    cell.dataset.value = value;
    cell.toggleAttribute('data-path', path.has(index));
    cell.setAttribute('aria-label', `${cellNames[value]}, row ${row + 1}, column ${col + 1}`);
  }
}
function setFocus(index) {
  cells[focusIndex].tabIndex = -1;
  focusIndex = index;
  cells[index].tabIndex = 0;
  cells[index].focus({ preventScroll: true });
}
function setBusy(busy) {
  for (const control of controls) control.disabled = busy;
  stop.disabled = !busy;
  board.setAttribute('aria-disabled', String(busy));
}
function currentEpochLimit() {
  return options.epochs.validity.valid ? options.epochs.valueAsNumber : 120;
}
function resetStats() { runStats.reset(currentEpochLimit()); returnChart.reset(); }
function renderProgress(row) {
  runStats.budget(row.epoch + 1, row.total_epochs);
  runStats.update(row, row.path_steps, row.shortest_path, row.path_success);
  const trace = new Set(row.sampledPath.map((index) => cells[index]).filter((cell) => cell.dataset.value === '0'));
  showTrainingTrace(board, trace);
}

function queueProgress(active, row) {
  active.nextProgress = row;
  if (active.progressTimer !== undefined) return;
  const render = () => {
    active.progressTimer = undefined;
    if (run !== active) return;
    active.lastProgressAt = performance.now();
    renderProgress(active.nextProgress);
  };
  const wait = PROGRESS_INTERVAL_MS - (performance.now() - (active.lastProgressAt ?? -Infinity));
  if (wait <= 0) render();
  else active.progressTimer = setTimeout(render, wait);
}

function stopRun(label, history, note) {
  if (!run) return;
  const returnFocus = document.activeElement === stop;
  clearTimeout(run.timer);
  clearTimeout(run.progressTimer);
  clearTrainingTrace();
  runStats.settleBudget();
  runStats.stopClock();
  returnChart.finish(history);
  run.worker.terminate();
  run = null;
  setBusy(false);
  runStats.setStatus(label, note);
  if (returnFocus) byId('train').focus();
}

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (run || !form.reportValidity()) return;
  clearBoardMotion();
  path.clear();
  renderBoard();
  resetStats();
  runStats.setStatus('Training');
  const id = ++nextId;
  let worker;
  try {
    worker = new Worker(new URL('./train-worker.js', import.meta.url), { type: 'module' });
  } catch {
    runStats.setStatus('Could not start training');
    return;
  }
  run = { id, worker, epochLimit: currentEpochLimit(), timer: setTimeout(() => stopRun('Time limit reached'), RUN_TIMEOUT_MS) };
  setBusy(true);
  runStats.startClock();
  stop.focus({ preventScroll: true });
  worker.onerror = () => { if (run?.id === id) stopRun('Could not start training'); };
  worker.onmessage = ({ data }) => {
    if (run?.id !== id || data.id !== id) return;
    if (data.type === 'progress') {
      returnChart.record(data.progress);
      queueProgress(run, data.progress);
    } else if (data.type === 'complete') {
      const result = data.result;
      path = new Set(result.greedy.path.map(([r, c]) => r * N + c));
      runStats.budget(result.epochs_run, run.epochLimit, true);
      runStats.update(result.final_eval, result.greedy.steps, result.shortest_path, result.greedy.success);
      renderBoard();
      if (result.greedy.success) revealRoute([...path].map((index) => cells[index]).filter((cell) => cell.dataset.value === '0'));
      const note = result.greedy.success ? '' : result.final_eval.success_rate > 0
        ? 'Sampled attempts reached the exit, but the final route didn’t.'
        : 'The final route didn’t reach the exit.';
      stopRun(result.greedy.success ? 'Solved' : 'Route incomplete', result.history, note);
      if (result.greedy.success) solvedFeedback(runStats.status);
    } else if (data.type === 'error') stopRun(data.message);
    else if (data.type === 'cancelled') stopRun('Stopped');
  };
  worker.postMessage({
    id, type: 'train', maze,
    options: {
      epochs: options.epochs.valueAsNumber,
      samplingQuantity: options.batch.valueAsNumber,
      episodeLimit: options.limit.valueAsNumber,
      seed: options.seed.value === '' ? undefined : options.seed.valueAsNumber,
    },
  });
});
stop.addEventListener('click', () => stopRun('Stopped'));

function replaceBoard(value) {
  const changed = cells.filter((_cell, index) => {
    const row = Math.floor(index / N), col = index % N;
    return maze[row][col] !== value[row][col];
  });
  clearBoardMotion();
  maze = value;
  path.clear();
  resetStats();
  renderBoard();
  refreshFeedback(changed);
}
byId('reset').addEventListener('click', () => replaceBoard(defaultMaze()));
byId('random').addEventListener('click', () => {
  if (!options.seed.reportValidity()) return;
  replaceBoard(randomMaze(options.seed.value === '' ? Math.random : seeded(options.seed.valueAsNumber)));
});

function selectedBrush() { return Number(new FormData(form).get('brush')); }
function draw(index, brush, delay = 0) {
  if (run || index < 0 || index >= cells.length) return;
  const row = Math.floor(index / N), col = index % N;
  const previous = maze[row][col];
  const message = paint(maze, row, col, brush);
  if (message) { runStats.setStatus(message); return; }
  clearRouteMotion();
  path.clear();
  resetStats();
  renderBoard();
  if (previous !== brush) paintFeedback(cells[index], delay);
}
function pointerCell(event) {
  const rect = board.getBoundingClientRect();
  const r = Math.floor((event.clientY - rect.top) / rect.height * N);
  const c = Math.floor((event.clientX - rect.left) / rect.width * N);
  return r >= 0 && c >= 0 && r < N && c < N ? r * N + c : -1;
}
board.addEventListener('pointerdown', (event) => {
  if (run || pointer || event.button !== 0 || !event.isPrimary) return;
  const index = pointerCell(event);
  if (index < 0) return;
  event.preventDefault();
  pointer = { id: event.pointerId, last: index, brush: selectedBrush() };
  board.setPointerCapture(event.pointerId);
  setFocus(index);
  draw(index, pointer.brush);
});
board.addEventListener('pointermove', (event) => {
  if (pointer?.id !== event.pointerId) return;
  const index = pointerCell(event), previous = pointer.last;
  if (index < 0 || index === previous) return;
  pointer.last = index;
  const [r0, c0] = [Math.floor(previous / N), previous % N];
  const [r1, c1] = [Math.floor(index / N), index % N];
  const steps = Math.max(Math.abs(r1 - r0), Math.abs(c1 - c0));
  if (pointer.brush >= 2) { draw(index, pointer.brush); return; }
  for (let i = 1; i <= steps; i++) draw(Math.round(r0 + (r1 - r0) * i / steps) * N + Math.round(c0 + (c1 - c0) * i / steps), pointer.brush, Math.min(95, (i - 1) * 14));
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  board.addEventListener(type, (event) => { if (pointer?.id === event.pointerId) pointer = null; });
}
board.addEventListener('click', (event) => {
  const index = Number(event.target.dataset.index);
  if (event.detail === 0 && Number.isInteger(index)) draw(index, selectedBrush());
});
board.addEventListener('keydown', (event) => {
  const delta = ({ ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] })[event.key];
  if (!delta || !event.target.matches('.cell')) return;
  event.preventDefault();
  const index = Number(event.target.dataset.index);
  const limit = (n) => Math.min(N - 1, Math.max(0, n));
  setFocus(limit(Math.floor(index / N) + delta[0]) * N + limit(index % N + delta[1]));
});
renderBoard();
options.epochs.addEventListener('input', () => {
  if (!run && runStats.status.dataset.state === 'idle') runStats.budget(0, currentEpochLimit(), true);
});
resetStats();
