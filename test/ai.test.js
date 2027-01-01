import test from 'node:test';
import assert from 'node:assert/strict';
import { newMatch, stepMatch, IDLE } from '../src/match.js';
import { createBall } from '../src/physics.js';
import { onHit, onBallEvent, teamOf } from '../src/rules.js';
import { aiInput, planTeam } from '../src/ai.js';

const play = (seed, maxTicks = 60 * 60 * 8) => {
  const m = newMatch(seed), log = [];
  while (m.phase !== 'over' && m.tick < maxTicks) log.push(...stepMatch(m, [0, 1, 2, 3].map(i => aiInput(m, i))));
  return { m, log };
};
function toTeam0(pos, vel) {
  const m = newMatch(1);
  onHit(m.rally, 0); onBallEvent(m.rally, { type: 'floor', x: -2, y: 0, z: -5 }); onHit(m.rally, 2);
  m.phase = 'rally'; m.ball = createBall(pos, vel);
  Object.assign(m.players[0], { x: 2.4, z: 7 }); Object.assign(m.players[1], { x: -2.4, z: 7 });
  return m;
}

test('the nearer player is assigned the ball', () => {
  assert.equal(planTeam(toTeam0({ x: 2.5, y: 1.5, z: -5 }, { x: 0, y: 4, z: 14 }), 0).player, 0);
  assert.equal(planTeam(toTeam0({ x: -2.5, y: 1.5, z: -5 }, { x: 0, y: 4, z: 14 }), 0).player, 1);
});

test('no plan when the ball belongs to the other team', () => {
  assert.equal(planTeam(toTeam0({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 5 }), 1), null);
});

test('only the receiver is assigned a serve', () => {
  const m = newMatch(1);
  onHit(m.rally, 0); m.phase = 'rally';
  m.ball = createBall({ x: 2.5, y: 0.85, z: 7 }, { x: -6, y: 3.5, z: -14 });
  assert.equal(planTeam(m, 1).player, m.receiver);
});

test('AI plays a ball after it rebounds off the back glass', () => {
  const m = toTeam0({ x: 2.4, y: 2, z: -4 }, { x: 0, y: 5, z: 15 });
  m.players[0].z = 8.5;
  const log = [];
  for (let i = 0; i < 180 && !log.some(e => e.type === 'hit'); i++) log.push(...stepMatch(m, [0, 1].map(i => aiInput(m, i)).concat(IDLE, IDLE)));
  const hit = log.find(e => e.type === 'hit');
  assert.ok(hit && teamOf(hit.player) === 0);
});

test('AI matches finish with believable rallies and both teams competitive', () => {
  const wins = [0, 0]; let points = 0, hits = 0, glass = 0, doubleFaults = 0; const reasons = {};
  for (let seed = 1; seed <= 20; seed++) {
    const { m, log } = play(seed);
    assert.equal(m.phase, 'over', `seed ${seed} did not finish`);
    wins[m.score.winner]++;
    for (const e of log) {
      if (e.type === 'hit') hits++;
      if (e.type === 'glass') glass++;
      if (e.type === 'point') { points++; reasons[e.reason] = (reasons[e.reason] ?? 0) + 1; if (e.reason === 'Double fault') doubleFaults++; }
    }
  }
  const summary = JSON.stringify({ wins, points, hitsPerPoint: hits / points, glass, reasons });
  if (process.env.STATS) console.log(summary);
  assert.ok(Math.min(...wins) >= 4, summary);
  assert.ok(hits / points > 4 && hits / points < 20, summary);
  assert.ok(glass > points / 2, summary);
  assert.ok(doubleFaults < points * 0.08, summary);
});

test('AI needs a moment to react to an opponents shot', () => {
  const m = toTeam0({ x: -4, y: 1, z: -8 }, { x: 0, y: 5, z: 14 });
  m.rally.hitTick = m.tick;
  const idle = aiInput(m, 1);
  m.tick += 30;
  const moving = aiInput(m, 1);
  assert.equal(Math.hypot(idle.mx, idle.mz), 0);
  assert.ok(Math.hypot(moving.mx, moving.mz) > 0.5);
});

test('hard shots catch the AI flat-footed more often than soft ones', () => {
  const late = pace => {
    let n = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const m = toTeam0({ x: -4, y: 1, z: -8 }, { x: 0, y: 5, z: 14 });
      m.seed = seed * 104729; m.rally.hitTick = m.tick; m.rally.pace = pace; m.tick += 30;
      const i = aiInput(m, 1);
      if (Math.hypot(i.mx, i.mz) === 0) n++;
    }
    return n / 200;
  };
  assert.ok(late(28) > late(10) + 0.2, `${late(28)} vs ${late(10)}`);
  assert.ok(late(10) < 0.25);
});
