import test from 'node:test';
import assert from 'node:assert/strict';
import { epochBoundary, revealedSamples, returnDomain } from '../src/return-chart-model.js';

test('chart bounds include positive, negative, and constant observed returns', () => {
  const domain = returnDomain([{ value: 0 }]);
  assert.ok(domain.low < 0 && domain.high > 0);
  assert.deepEqual(returnDomain([{ value: .4 }, { value: -.5 }], domain), domain);
  const expanded = returnDomain([{ value: 9 }, { value: -7 }], domain);
  assert.ok(expanded.low < -7 && expanded.high > 9);
  assert.equal(epochBoundary(1), 5);
  assert.equal(epochBoundary(1, true), 2);
  assert.equal(epochBoundary(23, true), 23);
});

test('reveal interpolates only the current segment and retains real observations', () => {
  const points = [{ epoch: 1, value: -3 }, { epoch: 2, value: 1 }, { epoch: 3, value: -2 }];
  assert.deepEqual(revealedSamples(points, 0), []);
  assert.deepEqual(revealedSamples(points, 1), points.slice(0, 1));
  assert.deepEqual(revealedSamples(points, 2.5), [...points.slice(0, 2), { epoch: 2.5, value: -.5 }]);
  assert.deepEqual(revealedSamples(points, 3), points);
});
