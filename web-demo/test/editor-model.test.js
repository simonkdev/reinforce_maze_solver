import test from 'node:test';
import assert from 'node:assert/strict';
import { MAZE_SIZE, prepareMaze } from '../src/maze.js';
import { defaultMaze, initialPolicy, paint, randomMaze, seeded } from '../src/editor-model.js';

test('editor preserves one start, one end and a fixed border', () => {
  const maze = defaultMaze();
  assert.equal(maze.length, MAZE_SIZE);
  assert.match(paint(maze, 5, 5, 2), /border/);
  assert.match(paint(maze, 0, 0, 0), /walled/);
  assert.match(paint(maze, 7, 13, 2), /other endpoint/);
  assert.equal(paint(maze, 6, 0, 2), null);
  assert.equal(maze[7][0], 1);
  assert.equal(maze[6][0], 2);
  assert.doesNotThrow(() => prepareMaze(maze));
});

test('seeded Kruskal mazes are repeatable, connected and have a fixed footprint', () => {
  for (let seed = 0; seed < 32; seed++) {
    const maze = randomMaze(seeded(seed));
    assert.deepEqual(maze, randomMaze(seeded(seed)));
    const model = prepareMaze(maze);
    assert.ok(model.distances[model.start] > 0);
  }
  assert.notDeepEqual(randomMaze(seeded(3)), randomMaze(seeded(4)));
  assert.deepEqual(initialPolicy(71), initialPolicy(71));
  assert.notDeepEqual(initialPolicy(71), initialPolicy(72));
});
