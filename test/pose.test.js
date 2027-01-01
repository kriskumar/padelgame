import test from 'node:test';
import assert from 'node:assert/strict';
import { racketArm } from '../src/pose.js';

// Angles add up along the arm: 0 hangs straight down, PI/2 points forward, PI points straight up.
const LEAN = -0.16;
const forearm = a => a.shoulder + a.elbow + LEAN;
const racket = a => forearm(a) + a.wrist;
const handHeight = a => 1.44 - 0.28 * Math.cos(a.shoulder + LEAN) - 0.27 * Math.cos(forearm(a));
const pose = p => racketArm({ back: 0, through: 0, swing: 1, high: false, ...p });

test('between shots the racket is held up in front of the chest', () => {
  const a = pose({});
  assert.ok(racket(a) > 2.3 && racket(a) < 3.1, `racket angle ${racket(a)}`);
  assert.ok(handHeight(a) > 1.05 && handHeight(a) < 1.45, `hand at ${handHeight(a)} m`);
});
test('the racket stays up while winding up', () => {
  for (const back of [0.25, 0.5, 0.75, 1]) assert.ok(racket(pose({ back })) > Math.PI / 2, `back ${back}`);
});
test('the racket swings down through a low ball, and the motion has no jumps', () => {
  assert.ok(racket(pose({ through: 1, swing: 0.5 })) < 2.2);
  let last = racket(pose({}));
  for (let t = 0; t <= 1; t += 0.05) { const r = racket(pose({ through: t, swing: 0.5 })); assert.ok(Math.abs(r - last) < 0.25); last = r; }
});
test('overheads reach above the head', () => {
  assert.ok(racket(pose({ high: true, back: 1 })) > 2.3);
});
