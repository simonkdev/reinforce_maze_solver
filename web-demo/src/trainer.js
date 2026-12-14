import * as tf from '@tensorflow/tfjs-core';
import '@tensorflow/tfjs-backend-cpu';
import '@tensorflow/tfjs-core/dist/register_all_gradients.js';
import { DEFAULTS as D, CELL_COUNT, prepareMaze, coords, rollout, sampler, greedyChoice, metrics, batch } from './maze.js';

// TensorFlow.js only auto-registers browser platform hooks on Window, not dedicated workers.
if (!tf.env().platform) {
  tf.env().setPlatform('browser-worker', {
    now: () => performance.now(),
    fetch: () => Promise.reject(new Error('Training does not use the network.')),
    encode: (text) => new TextEncoder().encode(text),
    decode: (bytes, encoding) => new TextDecoder(encoding).decode(bytes),
    isTypedArray: (value) => ArrayBuffer.isView(value) && !(value instanceof DataView),
  });
}

function policyLoss(logits, mask, { states, actions, returns }, temperature) {
  const cells = tf.tensor1d(states, 'int32');
  const selectedMask = tf.gather(mask, cells);
  const gathered = tf.gather(logits, cells);
  const masked = tf.where(selectedMask, tf.fill(gathered.shape, -1e9), gathered);
  const logProbs = tf.logSoftmax(tf.div(masked, temperature));
  const selected = tf.sum(tf.mul(logProbs, tf.oneHot(tf.tensor1d(actions, 'int32'), 4)), 1);
  const rewards = tf.tensor1d(returns);
  const { mean, variance } = tf.moments(rewards);
  const normalized = tf.div(tf.sub(rewards, mean), tf.add(tf.sqrt(variance), D.returnEpsilon));
  return tf.mean(tf.neg(tf.mul(selected, normalized)));
}

// Keras applies the epsilon to sqrt(v), *before* bias correction.
// The stock TensorFlow.js Adam applies epsilon to sqrt(vHat) instead.
function updateAdam(logits, momentum, velocity, gradient, iteration) {
  const alpha = tf.div(
    tf.mul(D.learningRate, tf.sqrt(tf.sub(1, tf.pow(Math.fround(D.beta2), iteration)))),
    tf.sub(1, tf.pow(Math.fround(D.beta1), iteration)),
  );
  momentum.assign(tf.add(momentum, tf.mul(tf.sub(gradient, momentum), 1 - D.beta1)));
  velocity.assign(tf.add(velocity, tf.mul(tf.sub(tf.square(gradient), velocity), 1 - D.beta2)));
  logits.assign(tf.sub(logits, tf.div(tf.mul(momentum, alpha), tf.add(tf.sqrt(velocity), D.adamEpsilon))));
}

function positiveBound(options, key) {
  const value = options[key] ?? D[key];
  if (!Number.isInteger(value) || value <= 0 || value > D[key]) {
    throw new RangeError(`${key} must be between 1 and ${D[key]}.`);
  }
  return value;
}

export async function trainMaze(input, options = {}) {
  const maze = prepareMaze(input);
  const epochs = positiveBound(options, 'epochs');
  const quantity = positiveBound(options, 'samplingQuantity');
  const limit = positiveBound(options, 'episodeLimit');
  const evalCount = positiveBound(options, 'evalEpisodes');
  const { initialLogits, onProgress, onDebug, random = Math.random, signal } = options;
  if (initialLogits !== undefined
    && (initialLogits.length !== CELL_COUNT * 4 || !Array.from(initialLogits).every(Number.isFinite))) {
    throw new TypeError('Expected finite initial logits for each cell and action.');
  }
  await tf.setBackend('cpu');
  await tf.ready();
  signal?.throwIfAborted();
  const shape = [CELL_COUNT, 4];
  const [logits, momentum, velocity, mask] = tf.tidy(() => [
    tf.variable(initialLogits ? tf.tensor2d(initialLogits, shape) : tf.randomNormal(shape, 0, D.initialStddev)),
    tf.variable(tf.zeros(shape), false),
    tf.variable(tf.zeros(shape), false),
    tf.tensor2d(maze.mask, shape, 'bool'),
  ]);
  let temperature = D.initialTemperature;
  const choose = sampler(random);
  const started = performance.now();
  const history = [];
  const probabilities = (temp) => tf.tidy(() => tf.softmax(
    tf.div(tf.where(mask, tf.fill(shape, -1e11), logits), temp),
  ).dataSync());
  const sample = (p, count) => Array.from({ length: count }, () => rollout(maze, p, choose, limit));
  const greedy = () => {
    const { success, steps } = rollout(maze, probabilities(D.evaluationTemperature), greedyChoice, limit);
    return {
      success, steps: steps.length, path: [coords(maze.start), ...steps.map(({ next }) => coords(next))],
      shortest_path: maze.distances[maze.start],
    };
  };
  try {
    for (let epoch = 0; epoch < epochs; epoch++) {
      signal?.throwIfAborted();
      const p = probabilities(temperature);
      const episodes = sample(p, quantity);
      const stats = metrics(episodes);
      const trainingBatch = batch(episodes);
      const diagnostics = tf.tidy(() => {
        const { value, grads } = tf.variableGrads(
          () => policyLoss(logits, mask, trainingBatch, temperature), [logits],
        );
        const gradient = grads[logits.name];
        updateAdam(logits, momentum, velocity, gradient, epoch + 1);
        return {
          loss: value.dataSync()[0],
          ...(onDebug && { gradient: Array.from(gradient.dataSync()), logits: Array.from(logits.dataSync()) }),
        };
      });
      temperature = Math.max(D.minimumTemperature, temperature * (1 - D.temperatureDecay));
      const path = greedy();
      const row = {
        epoch, loss: diagnostics.loss, ...stats, temperature, seconds: (performance.now() - started) / 1000,
        path_success: path.success, path_steps: path.steps, shortest_path: path.shortest_path,
      };
      history.push(row);
      onDebug?.({ ...trainingBatch, ...diagnostics, probabilities: Array.from(p), episodes, greedy: path });
      onProgress?.({
        ...row,
        total_epochs: epochs,
        sampledPath: episodes.at(-1).steps.map(({ next }) => next),
      });
      if (stats.success_rate >= 1) break;
      // Allows the host to cancel between bounded epochs; the UI can additionally terminate the worker.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    signal?.throwIfAborted();
    const final_eval = metrics(sample(probabilities(D.evaluationTemperature), evalCount));
    const path = greedy();
    return {
      maze: maze.matrix, history, final_eval, greedy: path, epochs_run: history.length,
      seconds: (performance.now() - started) / 1000, shortest_path: path.shortest_path,
    };
  } finally {
    tf.dispose([logits, momentum, velocity, mask]);
  }
}
