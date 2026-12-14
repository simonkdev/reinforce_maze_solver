const result = document.querySelector('#result');
const worker = new Worker(new URL('../../src/train-worker.js', import.meta.url), { type: 'module' });
const open = Array.from({ length: 14 }, (_, row) => Array.from({ length: 14 }, (_, col) =>
  row === 0 || col === 0 || row === 13 || col === 13 ? 1 : 0));
const easy = Array.from({ length: 14 }, () => Array(14).fill(1));
easy[7] = [2, ...Array(12).fill(0), 3];
const blocked = open.map((row) => row.slice());
blocked[7][0] = 2;
blocked[7][13] = 3;
blocked[7][1] = 1;
open[7][0] = 2;
open[7][13] = 3;

const timer = setTimeout(() => fail('timeout'), 18000);
function fail(reason) {
  result.textContent = 'FAIL: ' + reason;
  clearTimeout(timer);
  worker.terminate();
}
worker.onerror = () => fail('worker startup error');
let stage = 1;
worker.onmessage = ({ data }) => {
  if (stage !== data.id) return;
  if (data.id === 1 && data.type === 'complete') {
    if (!data.result.greedy.success || data.result.greedy.steps !== 13 || data.result.epochs_run < 1) return fail('train/evaluate did not solve');
    stage = 2;
    worker.postMessage({ id: 2, type: 'train', maze: blocked });
  } else if (data.id === 2 && data.type === 'error') {
    if (!data.message.includes('cannot reach')) return fail(data.message);
    stage = 3;
    worker.postMessage({ id: 3, type: 'train', maze: open });
  } else if (data.id === 3 && data.type === 'progress') {
    worker.postMessage({ id: 3, type: 'cancel' });
  } else if (data.id === 3 && data.type === 'cancelled') {
    clearTimeout(timer);
    worker.terminate();
    result.textContent = 'PASS: trained, evaluated, rejected unreachable maze, and cancelled';
  } else if (data.type !== 'progress') fail(data.type + ': ' + (data.message || 'unexpected result'));
};
worker.postMessage({ id: 1, type: 'train', maze: easy });
