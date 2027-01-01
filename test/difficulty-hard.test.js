import test from 'node:test';
import assert from 'node:assert/strict';
import { duel } from './duel.js';

test('hard opponents win the right share of points', () => {
  const share = duel('hard');
  assert.ok(share > 0.62 && share < 1, `${share}`);
});
