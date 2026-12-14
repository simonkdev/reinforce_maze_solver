export const MAZE_SIZE = 14; // Includes the visible outer border, as in Tkinter.
export const ACTIONS = Object.freeze([[0, 1], [0, -1], [-1, 0], [1, 0]].map(Object.freeze));
export const DEFAULTS = Object.freeze({
  epochs: 120, samplingQuantity: 64, episodeLimit: 100, evalEpisodes: 100,
  discount: 0.99, successReward: 10, penalty: -0.01, progressReward: 1,
  learningRate: 0.03, initialTemperature: 1, minimumTemperature: 0.1,
  temperatureDecay: 0.02, evaluationTemperature: 0.05, initialStddev: 0.01,
  returnEpsilon: 1e-11, beta1: 0.9, beta2: 0.999, adamEpsilon: 1e-7,
});
const N = MAZE_SIZE;
export const CELL_COUNT = N * N;
export const coords = (cell) => [Math.floor(cell / N), cell % N];
const inside = (r, c) => r >= 0 && c >= 0 && r < N && c < N;
const border = (r, c) => r === 0 || c === 0 || r === N - 1 || c === N - 1;

export function prepareMaze(input) {
  if (!Array.isArray(input) || input.length !== N || input.some((row) => !Array.isArray(row) || row.length !== N)) {
    throw new TypeError(`Maze must be exactly ${N} by ${N}, including the border.`);
  }
  const matrix = input.map((row) => row.slice());
  let start = -1, end = -1;
  for (let cell = 0; cell < CELL_COUNT; cell++) {
    const [r, c] = coords(cell);
    const value = matrix[r][c];
    if (!Number.isInteger(value) || value < 0 || value > 3) throw new TypeError("Invalid maze cell.");
    if (border(r, c) ? value === 0 : value >= 2) throw new TypeError("Invalid border or endpoint.");
    if (value === 2) {
      if (start !== -1) throw new TypeError("Expected one start.");
      start = cell;
    } else if (value === 3) {
      if (end !== -1) throw new TypeError("Expected one end.");
      end = cell;
    }
  }
  if (start < 0 || end < 0) throw new TypeError("Expected one start and one end.");
  const distances = new Int16Array(CELL_COUNT).fill(-1);
  const next = new Int16Array(CELL_COUNT * 4).fill(-1);
  const mask = new Uint8Array(CELL_COUNT * 4); // 1 means illegal, as in Python.
  for (let cell = 0; cell < CELL_COUNT; cell++) {
    const [r, c] = coords(cell);
    for (const [action, [dr, dc]] of ACTIONS.entries()) {
      const row = r + dr, col = c + dc, slot = cell * 4 + action;
      if (matrix[r][c] === 1 || (inside(row, col) && matrix[row][col] === 1)) mask[slot] = 1;
      // Preserve Python's terminal-row masking: only start has explicit edge masking.
      else if (!inside(row, col)) mask[slot] = Number(cell === start);
      else next[slot] = row * N + col;
    }
  }
  const queue = [end];
  distances[end] = 0;
  for (let i = 0; i < queue.length; i++) {
    const cell = queue[i];
    for (let action = 0; action < 4; action++) {
      const target = next[cell * 4 + action];
      if (target >= 0 && distances[target] < 0) {
        distances[target] = distances[cell] + 1;
        queue.push(target);
      }
    }
  }
  if (distances[start] < 0) throw new RangeError("Start cannot reach the end through open cells.");
  return { matrix, start, end, distances, mask, next };
}

export function rollout(maze, probabilities, choose, limit) {
  let cell = maze.start;
  const steps = [];
  while (cell !== maze.end && steps.length < limit) {
    const options = probabilities.subarray(cell * 4, cell * 4 + 4);
    const action = choose(options);
    const next = maze.next[cell * 4 + action];
    if (!(next >= 0)) throw new Error("Policy selected an illegal move.");
    const reward = DEFAULTS.penalty + DEFAULTS.progressReward * (maze.distances[cell] - maze.distances[next])
      + (next === maze.end ? DEFAULTS.successReward : 0);
    steps.push({ cell, next, action, reward });
    cell = next;
  }
  return { success: cell === maze.end, steps };
}

export function sampler(random) {
  return (probabilities) => {
    const draw = random();
    if (!(draw >= 0 && draw < 1)) throw new RangeError("Expected RNG in [0, 1).");
    let sum = 0, last = 0;
    for (let i = 0; i < probabilities.length; i++) {
      sum += probabilities[i];
      if (probabilities[i] > 0) last = i;
    }
    const threshold = draw * sum;
    let cumulative = 0;
    for (let i = 0; i < probabilities.length; i++) {
      cumulative += probabilities[i];
      if (threshold < cumulative) return i;
    }
    return last;
  };
}

export function greedyChoice(options) {
  let best = 0;
  for (let i = 1; i < options.length; i++) if (options[i] > options[best]) best = i;
  return best;
}

export function metrics(episodes) {
  const returns = episodes.map(({ steps }) => steps.reduce((sum, step) => sum + step.reward, 0));
  return {
    best_return: Math.max(...returns),
    avg_return: returns.reduce((a, b) => a + b, 0) / returns.length,
    success_rate: episodes.filter(({ success }) => success).length / episodes.length,
  };
}

export function batch(episodes) {
  const states = [], actions = [], returns = [];
  for (const { steps } of episodes) {
    let discounted = 0;
    const episodeReturns = new Array(steps.length);
    for (let i = steps.length - 1; i >= 0; i--) {
      discounted = discounted * DEFAULTS.discount + steps[i].reward;
      episodeReturns[i] = discounted;
    }
    for (let i = 0; i < steps.length; i++) {
      states.push(steps[i].cell);
      actions.push(steps[i].action);
      returns.push(episodeReturns[i]);
    }
  }
  return { states, actions, returns };
}
