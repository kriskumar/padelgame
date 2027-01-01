import test from 'node:test';
import assert from 'node:assert/strict';
import { newMatch, stepMatch, cleanInput, hitDistance, SHOTS, TICK, IDLE } from '../src/match.js';
import { createBall } from '../src/physics.js';
import { onHit, onBallEvent } from '../src/rules.js';

const step = (m, n, inputs = {}) => { const ev = []; for (let i = 0; i < n; i++) ev.push(...stepMatch(m, [0, 1, 2, 3].map(p => inputs[p] ?? IDLE))); return ev; };
const hold = (shot, extra = {}) => ({ ...IDLE, shot, ...extra });
function serve(m, ticks = 36) { const a = step(m, ticks, { [m.server]: hold('drive') }); return [...a, ...step(m, 1)]; }
function incoming(pos, vel = { x: 0, y: 0, z: 0 }) {
  const m = newMatch(1);
  onHit(m.rally, 0); onBallEvent(m.rally, { type: 'floor', x: -2, y: 0, z: -5 }); onHit(m.rally, 2);
  m.phase = 'rally'; m.ball = createBall(pos, vel);
  m.players[0].x = 0; m.players[0].z = 7;
  return m;
}

test('match starts with player 0 serving from behind the service line on the right', () => {
  const m = newMatch(1);
  assert.equal(m.phase, 'serve'); assert.equal(m.server, 0);
  assert.ok(m.players[0].z > 6.95 && m.players[0].x > 0);
  assert.ok(m.players[m.receiver].x < 0 && m.receiver >= 2);
});

test('players run at a realistic pace and cannot cross the net', () => {
  const m = newMatch(1);
  const z0 = m.players[1].z, x0 = m.players[1].x;
  step(m, 30, { 1: { ...IDLE, mx: -1 } });
  const d = x0 - m.players[1].x;
  assert.ok(d > 1 && d < 3, `${d}`);
  step(m, 300, { 1: { ...IDLE, mz: -1 } });
  assert.ok(m.players[1].z > 0.3 && m.players[1].z < z0);
});

test('a well-timed serve lands in', () => {
  const m = newMatch(1);
  const ev = serve(m);
  assert.ok(ev.some(e => e.type === 'hit' && e.quality === 'perfect'));
  const after = step(m, 60);
  assert.ok(after.some(e => e.type === 'floor'));
  assert.equal(m.faults, 0);
  assert.equal(m.rally.bounces, 1);
});

test('two faults give the point away', () => {
  const m = newMatch(1);
  for (let i = 0; i < 2; i++) {
    serve(m);
    m.ball = createBall({ x: 2, y: 0.3, z: -4 }, { x: 0, y: -1, z: 0 });
    step(m, 30);
    if (i === 0) { assert.equal(m.faults, 1); step(m, 150); assert.equal(m.phase, 'serve'); }
  }
  assert.deepEqual(m.score.points, [0, 1]);
});

test('releasing a shot with the ball close is a perfect hit', () => {
  const m = incoming({ x: 0.5, y: 1, z: 6.8 });
  step(m, 1, { 0: hold('drive') });
  const ev = step(m, 1);
  assert.equal(ev.find(e => e.type === 'hit')?.quality, 'perfect');
  assert.ok(m.ball.vz < -8);
});

test('releasing early catches the ball late in reach, as a scuff', () => {
  const m = incoming({ x: 0.5, y: 1.2, z: 4.2 }, { x: 0, y: 2, z: 10 });
  step(m, 1, { 0: hold('drive') });
  const ev = step(m, 14);
  assert.equal(ev.find(e => e.type === 'hit')?.quality, 'scuffed');
});

test('releasing far from the ball misses', () => {
  const m = incoming({ x: 4, y: 3, z: 1 });
  step(m, 1, { 0: hold('drive') });
  assert.ok(!step(m, 20).some(e => e.type === 'hit'));
});

test('smash on a low ball turns into a drive; on a high ball it is the fastest shot', () => {
  const low = incoming({ x: 0.5, y: 0.8, z: 6.8 });
  step(low, 1, { 0: hold('smash') });
  assert.equal(step(low, 1).find(e => e.type === 'hit').shot, 'drive');
  const high = incoming({ x: 0.3, y: 2.4, z: 3 }); high.players[0].z = 3.2;
  step(high, 1, { 0: hold('smash') });
  const e = step(high, 1).find(e => e.type === 'hit');
  assert.equal(e.shot, 'smash');
  assert.ok(e.speed > 80, `${e.speed} km/h`);
});

test('aim decides where a perfect shot lands', () => {
  const m = incoming({ x: 0.5, y: 1, z: 6.8 });
  step(m, 1, { 0: hold('drive', { aim: { x: -3, z: -7 } }) });
  const floor = step(m, 120, { 0: { ...IDLE, aim: { x: -3, z: -7 } } }).find(e => e.type === 'floor');
  assert.ok(Math.hypot(floor.x + 3, floor.z + 7) < 0.5, JSON.stringify(floor));
});

test('after a point the next serve is set up, and five points end the match', () => {
  const m = newMatch(1);
  for (let p = 0; p < 5; p++) {
    serve(m);
    m.rally.serving = false; m.rally.bounces = 1;
    m.rally.lastHit = 0;
    m.ball = createBall({ x: 0, y: 0.3, z: -5 }, { x: 0, y: -1, z: 0 });
    step(m, 30); step(m, 200);
  }
  assert.deepEqual(m.score.points, [5, 0]);
  assert.equal(m.phase, 'over');
});

test('same seed and inputs give the same match, through JSON', () => {
  const a = newMatch(7), b = JSON.parse(JSON.stringify(newMatch(7)));
  serve(a, 20); serve(b, 20); step(a, 100); step(b, 100);
  assert.deepEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)));
});

test('input from other browsers is sanitised', () => {
  assert.deepEqual(cleanInput(null), IDLE);
  assert.deepEqual(cleanInput({ mx: 99, mz: 'x', shot: 'constructor', aim: { x: NaN, z: 1 } }), { mx: 1, mz: 0, shot: null, aim: null });
  assert.deepEqual(cleanInput({ mx: 0, mz: -0.5, shot: 'lob', aim: { x: 99, z: -99 } }), { mx: 0, mz: -0.5, shot: 'lob', aim: { x: 4.5, z: -9 } });
  assert.ok(SHOTS.drive && TICK === 1 / 60 && hitDistance);
});

test('mistimed shots carry real risk, well-timed ones do not', () => {
  const errors = z => {
    let bad = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const m = incoming({ x: 0.5, y: 1, z }); m.seed = seed * 7919;
      step(m, 1, { 0: hold('drive') });
      const e = step(m, 120).filter(e => e.type !== 'hit')[0];
      if (e.type !== 'floor' || e.z > 0) bad++;
    }
    return bad;
  };
  assert.equal(errors(6.8), 0);
  const scuffed = errors(5.5);
  assert.ok(scuffed >= 6 && scuffed <= 24, `${scuffed}/40`);
});

test('bandeja is a controlled overhead: slower than a smash, and not played on a low ball', () => {
  const shot = (name, y, z = 3) => { const m = incoming({ x: 0.3, y, z }); m.players[0].z = z + 0.2; step(m, 1, { 0: hold(name) }); return step(m, 1).find(e => e.type === 'hit'); };
  const b = shot('bandeja', 2.4);
  assert.equal(b.shot, 'bandeja');
  assert.ok(b.speed < shot('smash', 2.4).speed * 0.75);
  assert.equal(shot('bandeja', 0.8).shot, 'slice');
});
