// Four short lessons on a practice court. Uses the real match engine, so what you learn is what you play.
import { newMatch, stepMatch, IDLE } from './match.js';
import { createBall, solveShot } from './physics.js';
import { newRally, onHit } from './rules.js';

export const LESSONS = ['move', 'serve', 'timing', 'glass'];
const PRAISE_TICKS = 100, RETRY_TICKS = 70;
const SPOT = { x: -2, z: 5 };
const FEEDS = {
  timing: { stand: { x: 1.5, z: 7.5 }, target: { x: 2.0, z: 4.6 }, speed: 10 },
  glass: { stand: { x: 1.5, z: 8 }, target: { x: 2.0, z: 7.4 }, speed: 13 },
};

export function newTutorial(lesson = 0) {
  const t = { lesson, match: null, target: null, passed: false, done: false, wait: 0, note: '', glass: false };
  setUp(t);
  return t;
}

function setUp(t) {
  const name = LESSONS[t.lesson], m = newMatch(t.lesson + 1);
  Object.assign(t, { match: m, passed: false, wait: 0, glass: false, target: name === 'move' ? SPOT : null });
  m.players[1].x = -4; m.players[1].z = 1.5;
  const feed = FEEDS[name];
  if (name === 'move') {
    m.phase = 'point'; m.timer = Infinity; // free movement, nothing in play
    m.ball = createBall({ x: 0, y: 0.04, z: -3 });
  } else if (feed) {
    const from = { x: 1, y: 1.2, z: -6 }, spin = { x: 0, y: 0, z: 0 };
    Object.assign(m.players[0], feed.stand);
    m.rally = newRally(2, 1);
    onHit(m.rally, 2); onHit(m.rally, 2); // the second hit makes this a rally ball, not a serve
    m.phase = 'rally';
    m.ball = createBall(from, solveShot(from, feed.target, feed.speed, spin, 0.4).vel);
  }
}

function judge(t, e) {
  const name = LESSONS[t.lesson];
  const pass = () => { t.passed = true; t.wait = PRAISE_TICKS; t.note = ''; };
  const retry = note => { if (!t.wait) { t.wait = RETRY_TICKS; t.note = note; } };
  if (t.passed) return;
  if (e.type === 'glass' && e.z > 0) t.glass = true;
  if (name === 'serve') {
    if (e.type === 'floor' && t.match.phase === 'rally') pass();
    else if (e.type === 'fault') retry('That one missed the box. Let go in the green.');
  } else if (e.type === 'hit') {
    if (name === 'glass' && !t.glass) retry('Too soon. Let it come off the glass first.');
    else if (e.quality === 'scuffed') retry('Too early. Wait for the ring to turn green.');
    else pass();
  } else if (e.type === 'point') retry('It got past you. Hold the shot, then let go as the ball reaches you.');
}

/** Advances one tick with the learner's input. Returns events, as stepMatch does. */
export function stepTutorial(t, input) {
  if (t.done) return [];
  const events = stepMatch(t.match, [input, IDLE, IDLE, IDLE]);
  for (const e of events) judge(t, e);
  const p = t.match.players[0];
  if (t.target && !t.passed && Math.hypot(p.x - t.target.x, p.z - t.target.z) < 0.8) { t.passed = true; t.wait = PRAISE_TICKS; }
  if (t.wait && --t.wait === 0) {
    if (t.passed && ++t.lesson === LESSONS.length) { t.done = true; return events; }
    const note = t.note, held = !!p.shot || p.blocked;
    setUp(t);
    t.note = note;
    t.match.players[0].blocked = held;
  }
  return events;
}
