import test from 'node:test';
import assert from 'node:assert/strict';
import { duel } from './duel.js';

test('normal opponents win the right share of points', () => {
  const share = duel('normal');
  assert.ok(share > 0.42 && share < 0.56, `${share}`);
});
