import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

const fixture = JSON.parse(gunzipSync(readFileSync(new URL('./python-reference.json.gz', import.meta.url))));
const nodeProcess = globalThis.process;
// Load the browser bundle as a worker would; a bundled Node platform isn't supported.
globalThis.process = undefined;
let trainMaze;
try { ({ trainMaze } = await import('../dist/trainer.js')); }
finally { globalThis.process = nodeProcess; }

function rng(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function near(actual, expected, tolerance, message) {
  const values = Array.isArray(expected) ? expected : [expected];
  const got = Array.isArray(actual) ? actual : [actual];
  assert.equal(got.length, values.length, message);
  for (let i = 0; i < values.length; i++) {
    assert.ok(Math.abs(got[i] - values[i]) <= tolerance, `${message} [${i}] ${got[i]} versus ${values[i]}, tolerance ${tolerance}`);
  }
}

for (const scene of fixture.cases) {
  test(`matches Python TensorFlow ${fixture.tensorflow} on ${scene.name}`, async () => {
    let count = 0;
    const o = scene.options;
    const result = await trainMaze(scene.output.maze, {
      epochs: o.epochs, samplingQuantity: o.sampling_quantity,
      episodeLimit: o.episode_limit, evalEpisodes: o.eval_episodes,
      initialLogits: scene.initialLogits, random: rng(scene.seed),
      onProgress: ({ epoch, sampledPath }) => {
        assert.deepEqual(sampledPath, scene.debug[epoch].episodes.at(-1).steps.map(({ next }) => next));
      },
      onDebug: (actual) => {
        const expected = scene.debug[count++];
        assert.deepEqual(actual.episodes, expected.episodes);
        near(actual.returns, expected.returns, 1e-12, 'discounted returns');
        near(actual.probabilities, expected.probabilities, 2e-6, 'masked sampling probabilities');
        near(actual.gradient, expected.gradient, 2e-6, 'loss gradients');
        near(actual.logits, expected.logits, 3e-6, 'Keras Adam policy update');
      },
    });
    assert.equal(count, scene.debug.length);
    assert.deepEqual(result.greedy, scene.output.greedy);
    for (const key of Object.keys(result.final_eval)) {
      near(result.final_eval[key], scene.output.final_eval[key], 1e-12, key);
    }
    assert.equal(result.epochs_run, scene.output.epochs_run);
    assert.equal(result.shortest_path, scene.output.shortest_path);
    for (const [i, row] of result.history.entries()) {
      const expected = scene.output.history[i];
      near(row.loss, expected.loss, 2e-6, 'loss');
      near(row.avg_return, expected.avg_return, 1e-12, "average return");
      near(row.best_return, expected.best_return, 1e-12, "best return");
      const { loss, seconds, avg_return, best_return, ...metrics } = row;
      const { loss: _, avg_return: _avg, best_return: _best, ...expectedMetrics } = expected;
      assert.deepEqual(metrics, expectedMetrics);
    }
  });
}

test('rejects unreachable, resized, and invalid mazes; honors cancellation', async () => {
  const maze = fixture.cases[0].output.maze;
  const blocked = maze.map((row) => row.slice());
  blocked[7][1] = 1;
  await assert.rejects(trainMaze(blocked), /cannot reach/);
  await assert.rejects(trainMaze(maze.slice(1)), /14 by 14/);
  const illegal = maze.map((row) => row.slice());
  illegal[2][2] = '0';
  await assert.rejects(trainMaze(illegal), /invalid maze cell/i);
  await assert.rejects(trainMaze(maze, { epochs: 121 }), /epochs/);
  const controller = new AbortController();
  let callbacks = 0;
  await assert.rejects(trainMaze(maze, {
    samplingQuantity: 3, episodeLimit: 9, evalEpisodes: 1, signal: controller.signal,
    onProgress: () => { callbacks++; controller.abort(); },
  }), { name: 'AbortError' });
  assert.equal(callbacks, 1);
});
