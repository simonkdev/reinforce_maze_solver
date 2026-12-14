import { MAZE_SIZE as N } from './maze.js';

export const edge = (r, c) => r === 0 || c === 0 || r === N - 1 || c === N - 1;
export function defaultMaze() {
  const maze = Array.from({ length: N }, (_, r) => Array.from({ length: N }, (_, c) => +edge(r, c)));
  maze[N / 2][0] = 2;
  maze[N / 2][N - 1] = 3;
  return maze;
}

export function paint(maze, row, col, brush) {
  if ((brush === 2 || brush === 3) && !edge(row, col)) return 'Start/end must be border cells';
  if (brush === 0 && edge(row, col)) return 'Padding stays walled';
  if (maze[row][col] >= 2 && (brush === 1 || maze[row][col] !== brush)) return 'Move the other endpoint first';
  if (brush === 2 || brush === 3) {
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) if (maze[r][c] === brush) maze[r][c] = 1;
  }
  maze[row][col] = brush;
  return null;
}

export function seeded(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

export function initialPolicy(seed) {
  const random = seeded((seed ^ 0x9e3779b9) >>> 0);
  return Float32Array.from({ length: N * N * 4 }, () =>
    Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random()) * .01);
}

// As in Tkinter, use Kruskal's algorithm to carve a connected random maze.
export function randomMaze(random = Math.random) {
  const maze = Array.from({ length: N }, () => Array(N).fill(1));
  const neighbors = [], parent = Array.from({ length: N * N }, (_, i) => i);
  for (let r = 1; r <= N - 3; r += 2) for (let c = 1; c <= N - 3; c += 2) {
    maze[r][c] = 0;
    for (const [dr, dc] of [[0, 2], [2, 0]]) {
      if (r + dr <= N - 3 && c + dc <= N - 3) neighbors.push([r, c, r + dr, c + dc]);
    }
  }
  const find = (cell) => {
    while (parent[cell] !== cell) {
      parent[cell] = parent[parent[cell]];
      cell = parent[cell];
    }
    return cell;
  };
  while (neighbors.length) {
    const i = Math.floor(random() * neighbors.length);
    const [r, c, rr, cc] = neighbors[i];
    neighbors[i] = neighbors.at(-1);
    neighbors.pop();
    const a = find(r * N + c), b = find(rr * N + cc);
    if (a !== b) {
      parent[a] = b;
      maze[(r + rr) / 2][(c + cc) / 2] = 0;
    }
  }
  maze[1][0] = 2;
  maze[N - 3][N - 2] = 0;
  maze[N - 3][N - 1] = 3;
  return maze;
}
