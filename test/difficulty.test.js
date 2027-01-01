import test from 'node:test';
import assert from 'node:assert/strict';
import { aiLevel } from '../src/ai.js';

test('the chosen level applies to all-AI teams; an AI partner plays normally', () => {
  const h = { id: 'h' };
  assert.equal(aiLevel([h, null, null, null], 1, 'easy'), 'normal');
  assert.equal(aiLevel([h, null, null, null], 2, 'easy'), 'easy');
  assert.equal(aiLevel([h, null, h, null], 3, 'hard'), 'normal');
});
