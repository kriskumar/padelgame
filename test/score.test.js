import test from 'node:test';
import assert from 'node:assert/strict';
import { newScore, addPoint, serveInfo, scoreLabels } from '../src/rules.js';

const give = (s, team, n = 1) => { let r; for (let i = 0; i < n; i++) r = addPoint(s, team); return r; };
const games = (s, team, n) => { let r; for (let i = 0; i < n; i++) r = give(s, team, 4); return r; };
const points = s => scoreLabels(s).map(l => l.points);

test('first to five still works and is the default', () => {
  const s = newScore();
  assert.equal(give(s, 0, 4), 'point');
  assert.equal(give(s, 0), 'match');
  assert.equal(s.winner, 0);
});

test('a game is called 15, 30, 40, then deuce and advantage', () => {
  const s = newScore('set');
  give(s, 0, 2); give(s, 1);
  assert.deepEqual(points(s), ['30', '15']);
  give(s, 0); give(s, 1, 2);
  assert.deepEqual(points(s), ['40', '40']);
  give(s, 1);
  assert.deepEqual(points(s), ['40', 'Ad']);
  give(s, 0);
  assert.deepEqual(points(s), ['40', '40']);
  assert.equal(give(s, 0, 2), 'game');
  assert.deepEqual(s.games, [1, 0]);
  assert.deepEqual(points(s), ['0', '0']);
});

test('a set needs six games and a lead of two', () => {
  const s = newScore('set');
  games(s, 0, 5); games(s, 1, 5); games(s, 0, 1);
  assert.equal(s.winner, null);
  assert.equal(games(s, 0, 1), 'match');
  assert.equal(s.winner, 0);
});

test('six games all goes to a tie-break to seven, by two', () => {
  const s = newScore('set');
  games(s, 0, 5); games(s, 1, 6); games(s, 0, 1);
  give(s, 0, 6); give(s, 1, 6);
  assert.deepEqual(points(s), ['6', '6']);
  give(s, 1);
  assert.equal(s.winner, null);
  assert.equal(give(s, 1), 'match');
  assert.deepEqual(s.sets, [[6, 7]]);
});

test('best of three sets', () => {
  const s = newScore('match');
  assert.equal(games(s, 0, 6), 'set');
  games(s, 1, 6);
  assert.equal(s.winner, null);
  assert.equal(games(s, 1, 6), 'match');
  assert.equal(s.winner, 1);
  assert.deepEqual(s.sets, [[6, 0], [0, 6], [0, 6]]);
});

test('server changes every game and serves alternate sides', () => {
  const s = newScore('match'), servers = [];
  assert.deepEqual(serveInfo(s), { server: 0, side: 1, odd: 0 });
  give(s, 0);
  assert.deepEqual(serveInfo(s), { server: 0, side: -1, odd: 1 });
  give(s, 0, 3);
  for (let i = 0; i < 4; i++) { servers.push(serveInfo(s).server); games(s, i % 2, 1); }
  assert.deepEqual(servers, [2, 1, 3, 0]);
});

test('tie-break serve changes after one point, then every two', () => {
  const s = newScore('set');
  games(s, 0, 5); games(s, 1, 6); games(s, 0, 1);
  const servers = [];
  for (let i = 0; i < 6; i++) { servers.push(serveInfo(s).server); give(s, i % 2); }
  assert.deepEqual(servers, [0, 2, 2, 1, 1, 3]);
});
