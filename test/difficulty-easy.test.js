import test from 'node:test';
import assert from 'node:assert/strict';
import { duel } from './duel.js';

test('easy opponents win the right share of points', () => {
  const share = duel('easy');
  assert.ok(share > 0 && share < 0.34, `${share}`);
});
