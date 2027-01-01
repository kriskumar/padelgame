import test from 'node:test';
import assert from 'node:assert/strict';
import { PUZZLES, CATEGORIES, newPuzzle, playShot, standAt, stepPuzzle, solve } from '../src/puzzles.js';
import { SHOTS } from '../src/match.js';

const GAP = PUZZLES.findIndex(p => p.id === 'gap');
const attempt = (i, shot, aim) => { const p = newPuzzle(i); playShot(p, shot, aim); while (!p.result) stepPuzzle(p); return p; };

test('there are plenty of puzzles in every category, each with a brief, a hint and a lesson', () => {
  assert.ok(PUZZLES.length >= 30);
  for (const c of CATEGORIES) assert.ok(PUZZLES.filter(p => p.category === c).length >= 4, c);
  assert.ok(PUZZLES.every(p => CATEGORIES.includes(p.category)));
  assert.equal(new Set(PUZZLES.map(p => p.id)).size, PUZZLES.length);
  for (const p of PUZZLES) for (const k of ['title', 'brief', 'hint', 'lesson']) assert.ok(p[k]?.length > 3, `${p.id}.${k}`);
});

test('the position is frozen until a shot is played', () => {
  const p = newPuzzle(GAP), ball = { ...p.match.ball };
  for (let i = 0; i < 30; i++) stepPuzzle(p);
  assert.deepEqual(p.match.ball, ball);
  assert.equal(p.result, null);
});

const place = (i, spot) => { const p = newPuzzle(i); standAt(p, spot); while (!p.result) stepPuzzle(p); return p; };
for (const [i, puzzle] of PUZZLES.entries()) {
  if (puzzle.goal === 'stand') {
    test(`"${puzzle.title}" accepts the taught position, but not most of the court`, () => {
      const { x, z } = puzzle.solution.spot;
      for (const dx of [-0.5, 0, 0.5]) for (const dz of [-0.5, 0, 0.5]) assert.ok(place(i, { x: x + dx, z: z + dz }).result.solved, `off by ${dx}, ${dz}`);
      let tried = 0, solved = 0;
      for (let a = -4.5; a <= 4.5; a++) for (let b = 1; b <= 9; b++) { tried++; if (place(i, { x: a, z: b }).result.solved) solved++; }
      assert.ok(solved / tried < 0.15, `${solved}/${tried}`);
      const [sx, sz] = puzzle.players[0];
      assert.equal(place(i, { x: sx, z: sz }).result.solved, false, 'staying put should not solve it');
    });
    continue;
  }
  if (puzzle.goal === 'zone') {
    test(`"${puzzle.title}" works in a real point`, () => {
      const p = newPuzzle(i), { shot, aim } = puzzle.solution;
      playShot(p, shot, aim);
      const log = [];
      while (!p.result) log.push(...stepPuzzle(p));
      assert.equal(log.find(e => e.type === 'hit').shot, shot, 'the engine plays the taught shot');
      assert.ok(!log.some(e => e.type === 'net' || e.type === 'out'), 'no error');
      const reply = log.find(e => e.type === 'hit' && e.player >= 2), bounce = log.findIndex(e => e.type === 'floor');
      if (['lob', 'bandeja'].includes(shot)) assert.ok(!reply || (bounce >= 0 && bounce < log.indexOf(reply)), 'they cut it off in the air');
    });
  }
  test(`"${puzzle.title}" is solvable with the taught shot, but not by guessing`, () => {
    let tried = 0, solved = 0, taught = 0;
    for (const shot of Object.keys(SHOTS)) for (const x of [-4, -2, 0, 2, 4]) for (const z of [-2, -4.5, -6.5, -8.5]) {
      tried++;
      if (attempt(i, shot, { x, z }).result.solved) { solved++; if (shot === puzzle.solution.shot) taught++; }
    }
    const s = `${solved}/${tried}, taught ${taught}`;
    if (process.env.STATS) console.log(puzzle.id, s);
    assert.ok(attempt(i, puzzle.solution.shot, puzzle.solution.aim).result.solved, `solution fails (${s})`);
    assert.ok(taught >= 1, s);
    const { shot, aim } = puzzle.solution;
    for (const dx of [-0.6, 0, 0.6]) for (const dz of [-0.5, 0, 0.5]) {
      assert.ok(attempt(i, shot, { x: aim.x + dx, z: aim.z + dz }).result.solved, `too fussy: off by ${dx}, ${dz} fails`);
    }
    assert.ok(solved / tried <= 0.35, s);
  });
}

test('the same answer always gives the same result', () => {
  const a = attempt(GAP, 'drive', { x: 1, z: -6 }), b = attempt(GAP, 'drive', { x: 1, z: -6 });
  assert.deepEqual(a.result, b.result);
});

test('the coach explains what went wrong, and remembers progress safely', () => {
  let failed;
  for (const x of [-4, 0, 4]) { const p = attempt(GAP, 'drop', { x, z: -2 }); if (!p.result.solved) failed = p; }
  assert.ok(failed.result.text.length > 10);
  assert.deepEqual(solve('[]', PUZZLES[0].id), [PUZZLES[0].id]);
  assert.deepEqual(solve(JSON.stringify([PUZZLES[0].id]), PUZZLES[0].id), [PUZZLES[0].id]);
  assert.deepEqual(solve('broken{', PUZZLES[1].id), [PUZZLES[1].id]);
  assert.deepEqual(solve('{"a":1}', null), []);
});
