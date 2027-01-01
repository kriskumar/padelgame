import test from 'node:test';
import assert from 'node:assert/strict';
import { newTutorial, stepTutorial, LESSONS } from '../src/tutorial.js';
import { IDLE, hitDistance } from '../src/match.js';

const run = (t, n, input = IDLE) => { const ev = []; for (let i = 0; i < n && !t.done; i++) ev.push(...stepTutorial(t, input)); return ev; };
function walk(t) {
  for (let i = 0; i < 300 && t.lesson === 0 && !t.passed; i++) {
    const p = t.match.players[0];
    stepTutorial(t, { ...IDLE, mx: Math.sign(t.target.x - p.x) * 0.5, mz: Math.sign(t.target.z - p.z) * 0.5 });
  }
}
const toLesson = (t, n) => { for (let i = 0; i < 200 && t.lesson !== n; i++) stepTutorial(t, IDLE); };
// Stands still and releases when the ball is close, after the glass if asked.
function strike(t, needGlass) {
  let glass = false;
  for (let i = 0; i < 600 && !t.passed; i++) {
    const near = hitDistance(t.match.players[0], t.match.ball) <= 0.85 && (!needGlass || glass);
    for (const e of stepTutorial(t, near ? IDLE : { ...IDLE, shot: 'drive' })) if (e.type === 'glass') glass = true;
  }
}

test('lessons run from moving to serving to timing to the glass', () => {
  const t = newTutorial();
  assert.deepEqual(LESSONS, ['move', 'serve', 'timing', 'glass']);
  walk(t); assert.equal(t.passed, true); toLesson(t, 1);
  run(t, 36, { ...IDLE, shot: 'drive' }); run(t, 120);
  toLesson(t, 2); assert.equal(t.lesson, 2);
  strike(t, false); assert.equal(t.passed, true, 'timing'); toLesson(t, 3);
  strike(t, true); assert.equal(t.passed, true, 'glass');
  run(t, 200);
  assert.equal(t.done, true);
});

test('missing a ball explains it and feeds another', () => {
  const t = newTutorial();
  walk(t); toLesson(t, 1); run(t, 36, { ...IDLE, shot: 'drive' }); run(t, 120); toLesson(t, 2);
  run(t, 400);
  assert.equal(t.lesson, 2); assert.equal(t.passed, false);
  assert.ok(t.note);
  strike(t, false);
  assert.equal(t.passed, true);
});

test('hitting before the glass does not pass the glass lesson', () => {
  const t = newTutorial(3);
  let hit = false;
  for (let i = 0; i < 300 && !hit; i++) {
    const d = hitDistance(t.match.players[0], t.match.ball);
    hit = stepTutorial(t, d <= 1.65 ? IDLE : { ...IDLE, shot: 'drive' }).some(e => e.type === 'hit');
  }
  assert.ok(hit && !t.glass);
  assert.equal(t.passed, false);
  assert.match(t.note, /glass/);
});
