import test from 'node:test';
import assert from 'node:assert/strict';
import { newRally, onHit, onBallEvent, canReturn, newScore, addPoint, serverOf, serveSide, teamOf } from '../src/rules.js';

const floor = (x, z) => ({ type: 'floor', x, y: 0, z });
const at = (type, z = -9) => ({ type, x: 0, y: 1, z });
// Team 0 plays z > 0, team 1 plays z < 0. Server 0 serving from x > 0 must hit the x < 0 box.
function served() { const r = newRally(0, 1); onHit(r, 0); return r; }
function rallying() { const r = served(); onBallEvent(r, floor(-2, -5)); onHit(r, 2); onHit(r, 0); return r; }

test('good serve is in play and only the receiver may return it after the bounce', () => {
  const r = served();
  assert.equal(canReturn(r, 2, 2), false);
  assert.equal(onBallEvent(r, floor(-2, -5)), null);
  assert.equal(canReturn(r, 2, 2), true);
  assert.equal(canReturn(r, 3, 2), false);
  assert.equal(canReturn(r, 0, 2), false);
});

test('serve faults: wrong box, long, net onto own side, mesh after bounce, wall on the full', () => {
  for (const evs of [[floor(2, -5)], [floor(-2, -8)], [at('net', 0), floor(0, 1)], [floor(-2, -5), at('mesh', -3)], [at('glass')]]) {
    const r = served();
    let res = null;
    for (const e of evs) res = onBallEvent(r, e) ?? res;
    assert.deepEqual(res, { fault: true }, JSON.stringify(evs));
  }
});

test('serve may hit the glass after bouncing', () => {
  const r = served();
  onBallEvent(r, floor(-2, -5));
  assert.equal(onBallEvent(r, at('glass')), null);
});

test('two bounces on the opponents side wins the point', () => {
  const r = rallying();
  assert.equal(onBallEvent(r, floor(0, -5)), null);
  assert.equal(onBallEvent(r, at('glass')), null);
  assert.equal(onBallEvent(r, floor(0, -6)).winner, 0);
});

test('hitting opponents glass or mesh on the full loses the point', () => {
  for (const type of ['glass', 'mesh']) assert.equal(onBallEvent(rallying(), at(type)).winner, 1);
});

test('own glass before crossing is legal, own mesh is not', () => {
  assert.equal(onBallEvent(rallying(), at('glass', 9)), null);
  assert.equal(onBallEvent(rallying(), at('mesh', 3)).winner, 1);
});

test('ball landing on hitters own side loses the point', () => {
  const r = rallying();
  onBallEvent(r, at('net', 0));
  assert.equal(onBallEvent(r, floor(0, 1)).winner, 1);
});

test('smash that bounces then leaves the court wins; out on the full loses', () => {
  const r = rallying();
  onBallEvent(r, floor(0, -5));
  assert.equal(onBallEvent(r, at('out', -10)).winner, 0);
  assert.equal(onBallEvent(rallying(), at('out', -10)).winner, 1);
});

test('ball that bounces and returns over the net untouched wins', () => {
  const r = rallying();
  onBallEvent(r, floor(0, -5)); onBallEvent(r, at('glass'));
  assert.equal(onBallEvent(r, floor(0, 2)).winner, 0);
});

test('a team cannot hit twice in a row; volleys are allowed', () => {
  const r = rallying();
  assert.equal(canReturn(r, 1, 2), false);
  assert.equal(canReturn(r, 3, 2), true);
});

test('first to five, no advantage at 4-4', () => {
  const s = newScore();
  for (let i = 0; i < 4; i++) { addPoint(s, 0); addPoint(s, 1); }
  assert.equal(s.winner, null);
  addPoint(s, 1);
  assert.equal(s.winner, 1);
  assert.deepEqual(s.points, [4, 5]);
});

test('serve alternates teams every two points, sides every point', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6, 7, 8].map(serverOf), [0, 0, 2, 2, 1, 1, 3, 3, 0]);
  // Team 0 faces -z so its right is +x; team 1's right is -x.
  assert.equal(serveSide(0), 1); assert.equal(serveSide(1), -1);
  assert.equal(serveSide(2), -1); assert.equal(serveSide(3), 1);
  assert.deepEqual([0, 1, 2, 3].map(teamOf), [0, 0, 1, 1]);
});
