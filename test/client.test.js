import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readInput, cueFor, landingSpot, timing, GuestView, stickVector, tiltAngles, tiltVector, startTab, cueSound } from '../src/client.js';
import { newMatch, IDLE } from '../src/match.js';
import { createBall } from '../src/physics.js';
import { onHit, onBallEvent } from '../src/rules.js';
import { packState } from '../src/net.js';

const keys = (...k) => new Set(k);
function rally() {
  const m = newMatch(1);
  onHit(m.rally, 0); onBallEvent(m.rally, { type: 'floor', x: -2, y: 0, z: -5 }); onHit(m.rally, 2);
  m.phase = 'rally'; m.ball = createBall({ x: 2.5, y: 1.5, z: -5 }, { x: 0, y: 4, z: 14 });
  Object.assign(m.players[0], { x: 2.4, z: 7 }); Object.assign(m.players[1], { x: -2.4, z: 7 });
  return m;
}

test('keys move the player relative to their own camera', () => {
  const near = readInput(keys('KeyW', 'KeyD'), null, 1);
  assert.deepEqual([near.mx, near.mz], [1, -1]);
  const far = readInput(keys('ArrowUp', 'ArrowRight'), null, -1);
  assert.deepEqual([far.mx, far.mz], [-1, 1]);
});

test('shot keys and mouse buttons select shots; mouse position aims', () => {
  assert.equal(readInput(keys('KeyK'), null, 1).shot, 'lob');
  assert.equal(readInput(keys('Space'), null, 1).shot, 'smash');
  assert.equal(readInput(keys('KeyO'), null, 1).shot, 'bandeja');
  const m = readInput(keys(), { button: 0, aim: { x: 1, z: -5 } }, 1);
  assert.equal(m.shot, 'drive'); assert.deepEqual(m.aim, { x: 1, z: -5 });
  assert.equal(readInput(keys(), { button: 2, aim: null }, 1).shot, 'lob');
  assert.equal(readInput(keys(), null, 1).shot, null);
});

test('mouse aiming is ignored on your own side of the net', () => {
  assert.equal(readInput(keys(), { button: 0, aim: { x: 1, z: 5 } }, 1).aim, null);
});

test('cues tell you whose ball it is', () => {
  const m = rally();
  assert.equal(cueFor(m, 0), 'Your ball'); assert.equal(cueFor(m, 1), "Partner's ball"); assert.equal(cueFor(m, 2), '');
  assert.match(cueFor(newMatch(1), 0), /serve/i);
  assert.equal(cueFor(newMatch(1), 2), 'You receive');
});

test('landing marker shows the next bounce', () => {
  const spot = landingSpot(rally().ball);
  assert.ok(spot.z > 0 && spot.z < 10 && Math.abs(spot.x - 2.5) < 0.3);
});

test('timing ring is only lit when the ball is yours to hit', () => {
  const m = rally();
  assert.equal(timing(m, 0), null);
  m.ball = createBall({ x: 2.6, y: 1, z: 6.7 });
  assert.equal(timing(m, 0), 'perfect');
  m.rally.lastHit = 0;
  assert.equal(timing(m, 0), null);
});

test('guest view fades corrections in instead of snapping', () => {
  const m = rally(), g = new GuestView();
  g.update(packState(m), 0, []);
  const before = g.view.ball.x;
  m.ball.x += 1;
  g.update(packState(m), 0, []);
  assert.ok(Math.abs(g.view.ball.x - before) < 0.4);
  for (let i = 0; i < 40; i++) g.update(packState(m), 0, []);
  assert.ok(Math.abs(g.view.ball.x - m.ball.x) < 0.02);
  assert.ok(IDLE);
});

test('touch stick is analog, has a dead zone, and tops out at full speed', () => {
  assert.deepEqual(stickVector({ x: 100, y: 100 }, { x: 103, y: 100 }), { right: 0, back: 0 });
  const half = stickVector({ x: 100, y: 100 }, { x: 100, y: 75 });
  assert.ok(half.back < -0.3 && half.back > -0.8 && half.right === 0);
  const full = stickVector({ x: 0, y: 0 }, { x: 300, y: 300 });
  assert.ok(Math.abs(Math.hypot(full.right, full.back) - 1) < 1e-9);
});

test('touch moves, aims and shoots relative to your own camera', () => {
  const t = { right: 0.5, back: -1, shot: 'lob' };
  assert.deepEqual(readInput(keys(), null, 1, t), { mx: 0.5, mz: -1, shot: 'lob', aim: null });
  assert.deepEqual(readInput(keys(), null, -1, t), { mx: -0.5, mz: 1, shot: 'lob', aim: null });
});

test('the menu opens on puzzles, but an invite link opens on play', () => {
  assert.equal(startTab('https://a.github.io/padelgame/'), 'puzzleTab');
  assert.equal(startTab('https://a.github.io/padelgame/?room=XQ4KZ4'), 'playTab');
});
test('the four players are Justin, Erik, Pedro and Martin', () => {
  const names = readFileSync('src/main.js', 'utf8').match(/AI_NAMES = \[(.*?)\]/)[1];
  assert.equal(names, "'Justin', 'Erik', 'Pedro', 'Martin'");
});
test('a solo player who leaves the name blank is Justin', () => {
  assert.match(readFileSync('src/main.js', 'utf8'), /hostSession\(SOLO_ROOM, 'me', \$\('name'\)\.value\.trim\(\) \|\| AI_NAMES\[0\]\)/);
});

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`);
test('tilt reads the same lean in portrait and both landscapes', () => {
  // Held at 45 degrees: portrait, top of the phone to the left, top of the phone to the right.
  for (const [beta, gamma, angle] of [[45, 0, 0], [0, -45, 90], [0, 45, -90], [0, 45, 270]]) {
    const t = tiltAngles({ beta, gamma }, angle);
    near(t.pitch, 45); near(t.roll, 0);
  }
  near(tiltAngles({ beta: 0, gamma: 20 }, 0).roll, 20);
  near(tiltAngles({ beta: -20, gamma: 0 }, 90).roll, -20);
  near(tiltAngles({ beta: 20, gamma: 0 }, -90).roll, -20);
});
test('tilt runs the way you lean from how you were holding the phone', () => {
  const rest = { roll: 2, pitch: 40 };
  assert.deepEqual(tiltVector(rest, { roll: 4, pitch: 41 }), { right: 0, back: 0 });
  const right = tiltVector(rest, { roll: 12, pitch: 40 });
  assert.ok(right.right > 0.3 && right.right < 0.8 && right.back === 0);
  assert.ok(tiltVector(rest, { roll: 2, pitch: 28 }).back < 0, 'top edge away runs to the net');
  const full = tiltVector(rest, { roll: 60, pitch: 80 });
  near(Math.hypot(full.right, full.back), 1);
  assert.ok(tiltVector({ roll: 0, pitch: 175 }, { roll: 0, pitch: -175 }).back > 0, 'no jump past upside down');
});
test('the thumb stick is drawn before it is touched', () => {
  const html = readFileSync('index.html', 'utf8');
  assert.match(html, /<div id="stick" class="rest"><i><\/i>/);
  assert.match(html, /<button id="tilt"[^>]*aria-pressed="false"[^>]*>/);
});
test('play again recentres the tilt', () => {
  const body = readFileSync('src/main.js', 'utf8').match(/function startMatch\(\) \{([\s\S]*?)\n\}/)[1];
  assert.match(body, /tilt\.rest = null;/);
});
test('Space still presses a focused button, such as Play again', () => {
  assert.match(readFileSync('src/main.js', 'utf8'), /if \(!e\.target\.closest\?\.\('button'\) && \(e\.code === 'Space' \|\| e\.code\.startsWith\('Arrow'\)\)\) e\.preventDefault\(\);/);
});
test('sounds tell you what you got right and wrong', () => {
  const hit = (player, quality) => ({ type: 'hit', player, quality }), point = (winner, won = 'point') => ({ type: 'point', winner, won });
  assert.equal(cueSound(hit(0, 'scuffed'), 0, 0), 'mistake');
  assert.equal(cueSound(hit(0, 'perfect'), 0, 0), 'perfect');
  assert.equal(cueSound(hit(0, 'good'), 0, 0), null);
  assert.equal(cueSound(hit(1, 'scuffed'), 0, 0), null);
  assert.equal(cueSound(hit(1, 'perfect'), 0, 0), null);
  assert.equal(cueSound({ type: 'fault' }, 2, 2), 'mistake');
  assert.equal(cueSound({ type: 'fault' }, 2, 0), null);
  assert.equal(cueSound(point(1), 0, 0), 'mistake');
  assert.equal(cueSound(point(1), 2, 0), 'point');
  assert.equal(cueSound(point(0, 'game'), 1, 0), 'game');
  assert.equal(cueSound(point(0, 'set'), 1, 0), 'game');
  assert.equal(cueSound(point(0, 'match'), 1, 0), 'won');
  assert.equal(cueSound(point(1, 'match'), 1, 0), 'lost');
  assert.equal(cueSound({ type: 'floor' }, 0, 0), null);
});
test('on a phone held sideways the shots stack in two columns beside the court', () => {
  const css = readFileSync('style.css', 'utf8').match(/@media \(orientation:landscape\) and \(max-height:480px\) \{([\s\S]*?)\n\}/)?.[1];
  assert.match(css ?? '', /#shots \{[^}]*repeat\(2,/);
});
test('there is one sound button, outside the menu and match screens so it is always there', () => {
  assert.match(readFileSync('index.html', 'utf8'), /<\/section>\n<button id="sound" aria-label="Sound" aria-pressed="true">/);
});
test('the puzzle coach is Coach M, so Martin is only a player', () => {
  const html = readFileSync('index.html', 'utf8');
  assert.match(html, /Coach M freezes a point/);
  assert.doesNotMatch(html + readFileSync('strategy.md', 'utf8'), /Coach Martin/);
});
