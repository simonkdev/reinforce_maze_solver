import { trainMaze } from './trainer.js';

let active;
self.addEventListener('message', async ({ data }) => {
  if (!data || !Number.isSafeInteger(data.id) || data.id < 0) return;
  const { id, type, maze } = data;
  if (type === 'cancel') {
    if (active?.id === id) active.controller.abort();
    return;
  }
  if (type !== 'train') return;
  if (active) {
    self.postMessage({ id, type: 'error', message: 'A run is already active.' });
    return;
  }
  const controller = new AbortController();
  active = { id, controller };
  try {
    const result = await trainMaze(maze, {
      signal: controller.signal,
      onProgress: (progress) => self.postMessage({ id, type: 'progress', progress }),
    });
    self.postMessage({ id, type: 'complete', result });
  } catch (error) {
    if (controller.signal.aborted) self.postMessage({ id, type: 'cancelled' });
    else self.postMessage({ id, type: 'error', message: error.message });
  } finally {
    active = undefined;
  }
});
