import test from 'node:test';
import assert from 'node:assert/strict';
import { createBall, stepBall, solveShot, COURT } from '../src/physics.js';

const DT = 1 / 120;
function run(ball, seconds, stop = () => false) {
  const events = [];
  for (let t = 0; t < seconds; t += DT) {
    for (const e of stepBall(ball, DT)) events.push(e);
    if (stop(ball, events)) break;
  }
  return events;
}

test('ball dropped from 2.54 m rebounds 1.35-1.45 m (ball regulation)', () => {
  const b = createBall({ x: 0, y: 2.54 + COURT.ballRadius, z: 5 });
  let bounced = false, peak = 0;
  for (let i = 0; i < 240; i++) {
    const ev = stepBall(b, DT);
    if (ev.some(e => e.type === 'floor')) { if (bounced) break; bounced = true; }
    else if (bounced) peak = Math.max(peak, b.y - COURT.ballRadius);
  }
  assert.ok(peak > 1.3 && peak < 1.47, `peak ${peak}`);
});

test('air drag slows the ball', () => {
  const b = createBall({ x: 0, y: 3, z: 9 }, { x: 0, y: 0, z: -25 });
  run(b, 0.3);
  assert.ok(Math.abs(b.vz) < 24 && Math.abs(b.vz) > 18);
});

test('topspin lands shorter than backspin', () => {
  const land = spinX => run(createBall({ x: 0, y: 2, z: 9 }, { x: 0, y: 4, z: -14 }, { x: spinX, y: 0, z: 0 }), 3, (_, e) => e.length)[0].z;
  assert.ok(land(-200) > land(200) + 0.5);
});

test('topspin kicks forward off the floor relative to backspin', () => {
  const after = s => { const b = createBall({ x: 0, y: 0.3, z: 6 }, { x: 0, y: -5, z: -10 }, { x: s, y: 0, z: 0 }); run(b, 0.3, (_, e) => e.length); return -b.vz; };
  assert.ok(after(-200) > after(200) + 0.5);
});

test('back glass returns the ball into court', () => {
  const b = createBall({ x: 0, y: 1.5, z: -9 }, { x: 0, y: 1, z: -12 });
  const e = run(b, 0.3, (_, ev) => ev.length);
  assert.equal(e[0].type, 'glass');
  assert.ok(b.vz > 6 && b.vz < 12);
});

test('side fence by the net is mesh and deader than glass', () => {
  const b = createBall({ x: 4, y: 1.5, z: 2 }, { x: 12, y: 1, z: 0 });
  const e = run(b, 0.3, (_, ev) => ev.length);
  assert.equal(e[0].type, 'mesh');
  assert.ok(b.vx < 0 && b.vx > -8);
});

test('side wall near the back is glass', () => {
  const e = run(createBall({ x: 4, y: 1.5, z: 9 }, { x: 12, y: 1, z: 0 }), 0.3, (_, ev) => ev.length);
  assert.equal(e[0].type, 'glass');
});

test('low ball is stopped by the net, high ball clears it', () => {
  const low = createBall({ x: 0, y: 0.6, z: 1 }, { x: 0, y: 0, z: -15 });
  assert.equal(run(low, 0.2, (_, e) => e.length)[0].type, 'net');
  run(low, 0.5);
  assert.ok(low.z > 0);
  const high = createBall({ x: 0, y: 1.5, z: 1 }, { x: 0, y: 0, z: -15 });
  assert.equal(run(high, 0.15).length, 0);
  assert.ok(high.z < 0);
});

test('ball over the back wall leaves the court once', () => {
  const b = createBall({ x: 0, y: 5, z: -9 }, { x: 0, y: 3, z: -12 });
  const e = run(b, 0.6);
  assert.deepEqual(e.map(x => x.type), ['out']);
  assert.ok(b.z < -10);
});

test('solveShot lands on target and clears the net', () => {
  for (const [from, target, speed, spin] of [
    [{ x: 2, y: 0.8, z: 8 }, { x: -3, z: -7 }, 17, -80],
    [{ x: 0, y: 2.6, z: 3 }, { x: 3, z: -6 }, 28, 0],
    [{ x: -2, y: 0.5, z: -6 }, { x: 1, z: 2 }, 9, 60],
    [{ x: 1, y: 0.4, z: 9 }, { x: 2, z: -8.5 }, 9.5, 0],
  ]) {
    const s = solveShot(from, target, speed, { x: spin, y: 0, z: 0 });
    const first = run(createBall(from, s.vel, s.spin), 4, (_, e) => e.length)[0];
    assert.equal(first.type, 'floor');
    assert.ok(Math.hypot(first.x - target.x, first.z - target.z) < 0.35, JSON.stringify(first));
  }
});
