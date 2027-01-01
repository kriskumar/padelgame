// Tactical puzzles: a frozen moment in a point. Pick a shot and a target, and the match engine plays it out.
import { newMatch, stepMatch, IDLE, TICK } from './match.js';
import { createBall } from './physics.js';
import { aiInput } from './ai.js';
import { newRally, onHit } from './rules.js';

// players: you, partner, two opponents, as [x, z]. ball: [x, y, z]. You play towards negative z.
// seed is fixed per puzzle, so its answer never changes.
// Engine-judged goals: 'winner' = they never touch it; 'deep' = they must play it from the back; 'out' = bounces out of the court.
export const CATEGORIES = ['Where to stand', 'Serve and return', 'Defending', 'Attacking'];

// 'stand' puzzles: choose your own position. The ball is with an opponent unless stated.
const stand = (id, category, title, players, ball, brief, hint, lesson, spot, radius = 1.2) =>
  ({ id, category, title, goal: 'stand', players, ball, brief, hint, lesson, radius, solution: { spot: { x: spot[0], z: spot[1] } } });
// 'zone' puzzles: the coach accepts these shots into this area, given as [x from, x to, z from, z to].
const zone = (id, category, title, players, ball, brief, hint, lesson, shots, area, aim) =>
  ({ id, category, title, goal: 'zone', players, ball, brief, hint, lesson, shots, area, solution: { shot: shots[0], aim: { x: aim[0], z: aim[1] } } });
const STAND = 'Where to stand', SERVE = 'Serve and return', DEFEND = 'Defending', ATTACK = 'Attacking';

// Based on strategy.md.
export const PUZZLES = [
  stand('home', STAND, 'Home base', [[2.5, 8], [-2.5, 3.5], [-2.3, -8.3], [2.3, -8.3]], [-0.2, 1, -8],
    'Your pair has the net and your partner is in place. Where do you belong?', 'Level with your partner, halfway between the net and the service line.',
    'Home base is about 3.5 m from the net: close enough to volley, far enough back to cover a lob.', [2.5, 3.5]),
  stand('defend', STAND, 'Back, but not too far', [[2.5, 4.8], [-2.5, 7.7], [-2.2, -3.2], [2.2, -3.2]], [-2, 1.2, -3],
    'They have taken the net and you are defending. Where do you wait?', 'Leave yourself room to play the ball off the glass.',
    'Defend about a step behind the service line, not pinned against the back glass.', [2.5, 7.7]),
  stand('middle', STAND, 'Mind the middle', [[3, 3.5], [-4.2, 3.5], [-3.6, -8], [1.5, -8]], [-3.4, 1, -7.7],
    'The ball is out on your left and your partner has moved across to cover that line.', 'Where has the gap opened up?',
    'Slide with the ball. The player in front of it covers the line, and the other closes the middle.', [0.9, 3.5]),
  stand('cover', STAND, 'Guard the line', [[1, 3.5], [-1, 3.5], [-1.5, -8], [3.9, -8]], [3.7, 1, -7.7],
    'Now the ball is directly in front of you, near the side glass.', 'Your partner is already covering the middle.',
    'When the ball is on your side, you cover the line.', [3.3, 3.5], 1.1),
  stand('narrow', STAND, 'Squeeze', [[3.8, 3.5], [-1.4, 3.5], [0, -8.3], [3, -7.5]], [0.2, 1, -8],
    'The ball is in the centre of their court. Your partner has already adjusted.', 'How wide can they really hit from there?',
    'With the ball in the middle, both of you narrow towards the centre line.', [1.4, 3.5], 1.1),
  stand('together', STAND, 'Back together', [[2.5, 3.5], [-2.5, 7.8], [-2.3, -5], [2.3, -5]], [-2.3, 3.8, 5],
    'A deep lob has beaten you both. Your partner is running back for it.', 'What happens if you stay up here alone?',
    'Go back together. One up and one back leaves a diagonal gap.', [2.5, 7.7]),
  stand('hold', STAND, 'Hold the net', [[3.6, 3.5], [-2.8, 5.8], [-2.3, -7.5], [2.3, -7.5]], [-2.6, 3.2, 5.6],
    'Your partner has stepped back to play a bandeja they can reach easily.', 'They are coming straight back. What needs covering until then?',
    'If your partner can play the overhead, keep the net and cover the middle until they return.', [1.3, 3.5]),
  stand('nomans', STAND, "No man's land", [[2.5, 5.9], [-2.5, 3.5], [-2.3, -8.8], [2.3, -8.8]], [2.2, 0.8, -8.5],
    'You stopped halfway to the net. They are pinned deep and about to hit.', 'Balls land at your feet here. Finish the journey.',
    "Pass through the area around the service line, but don't stay in it.", [2.5, 3.5]),

  stand('partner', SERVE, 'Your partner is serving', [[-2.4, 7.5], [2.5, 7.6], [2.3, -6.3], [-2.5, -7.8]], [2.8, 0.9, 7.3],
    'Your partner serves from the right. Where do you wait?', 'You are already allowed at the net, in the other half.',
    "The server's partner waits at the net in the other half, clear of the serve.", [-2.4, 3.5]),
  stand('follow', SERVE, 'Serve, then...', [[2.5, 7.6], [-2.4, 3.3], [2.3, -6.3], [-2.5, -7.8]], [-2.3, 1, -7.5],
    'Your serve is in and they are about to return it. Where should you be heading?', 'Join your partner, leaning towards the centre.',
    'Serve, then follow it in to the net. Staying back wastes the advantage.', [2, 3.6]),
  stand('ready', SERVE, 'Ready to return', [[1, 6], [-2.4, 7], [-2.5, -7.6], [2.3, -3.2]], [-2.3, 0.9, -7.3],
    'The serve is coming diagonally to your box on the right. Where do you wait for it?', 'Just behind the service line, with a little room from the side glass.',
    'Return from about a step behind the line and two steps from the side glass.', [3.2, 7.8], 1.1),
  zone('cross', SERVE, 'The safe return', [[3, 8], [-2.4, 7], [-2.5, -5.2], [2.5, -3]], [3.3, 0.9, 7.7],
    "An ordinary serve. The server is running in and their partner covers the line in front of you. Keep the return low.", 'Go away from the net player, and make the server hit up.',
    'Cross-court is the default return. Low at the feet of the incoming server is best of all.', ['slice', 'drop'], [-3.8, -1.2, -5.8, -2.6], [-2.5, -4.2]),
  zone('over', SERVE, 'Too close for comfort', [[3, 8.3], [-2.4, 7], [-2.5, -5.5], [2.4, -1.8]], [3.3, 0.8, 8],
    'A strong serve, and the net player in front of you is almost touching the net.', 'There is a lot of room behind them.',
    'When the net player crowds the net, lob the return over them.', ['lob'], [1, 4.5, -9, -7], [2.8, -8.2]),
  zone('poach', SERVE, 'Caught poaching', [[3, 8], [-2.4, 7], [-2.5, -6], [-0.3, -3]], [3.3, 1, 7.7],
    'The net player has drifted to the middle to pick off your cross-court return.', 'What did they leave behind?',
    'Now and then, go down the line past a net player who drifts. It keeps them honest.', ['drive', 'slice'], [2.4, 4.5, -9, -4], [3.5, -6.5]),
  zone('aussie', SERVE, 'Australian formation', [[3, 8], [-2.4, 7], [-0.6, -7.2], [-2.6, -3]], [3.3, 1, 7.7],
    'Server and partner have lined up on the same side. Return it.', 'Nobody is standing in front of you yet.',
    'Against the Australian formation, the line is open, so use it.', ['drive', 'slice'], [2.2, 4.5, -9, -4], [3.4, -6.5]),

  { id: 'wall', seed: 12, category: 'Defending', title: 'The wall at the net', goal: 'deep', players: [[2, 8], [-2.5, 7], [-2, -2.8], [2, -2.8]], ball: [2.4, 0.9, 7.6],
    brief: 'Both opponents are at the net, waiting to volley. Move them back.', hint: 'You cannot go through them. Go over them.',
    lesson: 'The lob is the most important shot in padel: it takes the net away from them.', solution: { shot: 'lob', aim: { x: 0, z: -8.5 } } },
  zone('diagonal', DEFEND, 'The long way', [[3.4, 8.4], [-2.5, 7.7], [-2.2, -3], [2.2, -3]], [3.7, 0.8, 8.1],
    'They hold the net and you are in the right corner. Which lob gives you the most room?', 'The diagonal of the court is longer than the side.',
    'Lob cross-court: there is more court to land it in.', ['lob'], [-4.5, -1.2, -9, -7], [-2.8, -8.2]),
  zone('weaker', DEFEND, 'Pick your target', [[0.5, 8], [-3, 7.7], [-2.4, -3], [2.4, -3]], [0.8, 0.9, 7.7],
    'The opponent on your right has missed every overhead today. You need a lob.', 'Make the nervous one hit it.',
    'Lob the weaker overhead. Choose who plays the difficult ball.', ['lob'], [1, 4.5, -9, -7], [2.8, -8.2]),
  zone('doubt', DEFEND, 'When in doubt', [[0.5, 7.8], [-3, 7.7], [-2.6, -7.6], [2.6, -7.6]], [0.8, 1, 7.5],
    'Everyone is at the back and there is no opening. Play a safe, solid ball.', 'Which target has the most margin and gives them the fewest angles?',
    'Down the middle is the safest target, and it limits the angles they can hit back.', ['drive', 'slice'], [-1.5, 1.5, -9, -5], [0, -7]),
  zone('chiquita', DEFEND, 'The chiquita', [[1.5, 6.9], [-2.5, 7], [-2.5, -3.9], [2.5, -3.9]], [1.8, 1.1, 6.6],
    'A comfortable ball, and both of them stand a little too far back from the net. Do not lob this time.', 'Make one of them dig it up from their shoelaces.',
    'The chiquita: soft and low at the feet. They must hit up, and you can move in.', ['drop', 'slice'], [-4.2, 4.2, -3.9, -1.8], [-2.5, -2.6]),
  { id: 'gap', seed: 11, category: 'Attacking', title: 'Mind the gap', goal: 'winner', players: [[1.9, 1.3], [-2.5, 3.5], [-4, -9.6], [-2, -9.6]], ball: [2.2, 1.3, 1],
    brief: 'Both opponents are pinned to the back glass. Win the point now.', hint: 'Neither of them is covering the front of the court.',
    lesson: 'When both opponents are deep, a soft ball that dies near the net beats a hard one.', solution: { shot: 'drop', aim: { x: 3, z: -2.5 } } },
  { id: 'behind', seed: 13, category: 'Attacking', title: 'Left behind', goal: 'winner', players: [[0.7, 2.8], [-3, 4], [-4.2, -3], [-3.5, -8]], ball: [1, 1.4, 2.5],
    brief: 'They have both drifted to your left. Finish it.', hint: 'Look at the empty half.',
    lesson: 'Play to the space, not to the player. Pace matters less than the gap.', solution: { shot: 'drive', aim: { x: 2.5, z: -4.5 } } },
  { id: 'overhead', seed: 14, category: 'Attacking', title: 'Short lob', goal: 'winner', players: [[0, 3], [-3, 3.5], [-2.3, -7.5], [2.3, -7.5]], ball: [0.3, 2.4, 2.8],
    brief: 'Their lob is short and the ball is above your head. Put it away.', hint: 'Hit down, hard, away from both of them.',
    lesson: 'A short lob is the one time to hit flat out.', solution: { shot: 'smash', aim: { x: 0, z: -6.5 } } },
  { id: 'out', seed: 15, category: 'Attacking', title: 'Out of here', goal: 'out', players: [[-0.3, 0.9], [-3, 3.5], [-2.3, -7.5], [2.3, -7.5]], ball: [0, 2.89, 0.6],
    brief: 'Smash it so that it bounces and leaves the court.', hint: 'It has to land steeply enough to kick up over the fence.',
    lesson: 'The closer it bounces to you, the higher it kicks.', solution: { shot: 'smash', aim: { x: -2, z: -2 } } },
  { id: 'line', seed: 16, category: 'Attacking', title: 'Down the line', goal: 'winner', players: [[2.2, 3.3], [-2.5, 4], [-1.5, -2.5], [-4, -9]], ball: [2.5, 1.5, 3],
    brief: 'One opponent is waiting at the net, the other is deep on your left.', hint: 'Going cross-court gives the net player a volley. What is straight ahead of you?',
    lesson: 'When the net player shades to the middle, the line is open.', solution: { shot: 'drive', aim: { x: 3.5, z: -3.5 } } },
  zone('deepvolley', ATTACK, 'Keep them there', [[1.8, 3.4], [-2.5, 3.5], [-2.5, -8.2], [2.5, -8.2]], [2.1, 1.4, 3.1],
    'A volley at a comfortable height, with both opponents deep. Keep the pressure on.', 'Do not let them come forward.',
    'Volley deep, past the service line. Slice keeps the bounce low.', ['slice', 'drive'], [-4.5, 4.5, -9, -6.9], [0, -8]),
  zone('between', ATTACK, 'Yours or mine?', [[1, 3.4], [-2.5, 3.5], [-3.9, -7.4], [3.9, -7.4]], [1.3, 1.4, 3.1],
    'They are standing very wide. Play a safe attacking volley.', 'Make them both wonder who should take it.',
    'Above the net, through the middle is the safe volley, and it causes confusion.', ['drive', 'slice'], [-1.5, 1.5, -9, -4.5], [0, -6.5]),
  zone('transition', ATTACK, 'Caught in the middle', [[0.5, 3.3], [-2.5, 3.5], [-2.2, -5.9], [2.4, -8.2]], [0.8, 1.5, 3],
    'One opponent is stuck halfway to the net.', 'The ball is hardest to play at shoelace height.',
    'Volley at the feet of anyone caught in midcourt.', ['drive', 'slice', 'vibora'], [-3.5, -0.9, -6.8, -4.3], [-2.2, -5.5]),
  zone('under', ATTACK, 'Below the tape', [[1.8, 3], [-2.5, 3.5], [-2.4, -7.9], [2.4, -7.9]], [2.1, 0.5, 2.7],
    'The ball has dropped below the net before you can reach it.', 'You cannot hit down from here. Be patient.',
    "Below net height, don't force it. Lift it slowly and deep.", ['slice'], [-4.5, 4.5, -9, -6.9], [0, -8]),
  zone('bandeja', ATTACK, 'Keep the net', [[1.5, 5.4], [-2.5, 4], [-2.4, -7], [2.4, -7]], [1.7, 2.4, 5.2],
    'A good lob has you moving backwards. Keep hold of the net.', 'A smash from here comes back off the glass. You need control and time.',
    'The bandeja: controlled and deep, which gives you time to get back to the net.', ['bandeja'], [-4.5, 4.5, -9, -6.9], [-1.5, -8]),
  zone('vibora', ATTACK, 'The viper', [[1.2, 3.8], [-2.5, 3.5], [-2.6, -8], [0.9, -8]], [1.4, 2.4, 3.6],
    'You can reach this lob comfortably, but it is not short enough to finish. Attack with it.', 'Sidespin does its damage in the corner, where the glass meets.',
    'The víbora: aggressive, with sidespin, deep into the side-glass corner.', ['vibora'], [2.4, 4.5, -9, -6], [3.5, -7.4]),
];

export const newPuzzle = index => {
  const spec = PUZZLES[index], m = newMatch(spec.seed ?? 1);
  spec.players.forEach(([x, z], i) => Object.assign(m.players[i], { x, z }));
  m.rally = newRally(2, 1);
  onHit(m.rally, 2); onHit(m.rally, 2);
  m.rally.bounces = spec.ball[1] < 1.8 ? 1 : 0;
  m.phase = 'rally';
  m.ball = createBall({ x: spec.ball[0], y: spec.ball[1], z: spec.ball[2] });
  return { index, spec, match: m, played: false, result: null, ticks: 0, glass: false };
};

export function playShot(p, shot, aim) {
  if (p.played) return;
  p.played = true;
  p.answer = judgeAim(p.spec, shot, aim);
  p.match.players[0].swing = { shot, ticks: 2, input: { ...IDLE, aim } };
}

const inArea = ([x0, x1, z0, z1], { x, z }) => x >= x0 && x <= x1 && z >= z0 && z <= z1;

// For coach-judged puzzles: was it the right idea?
function judgeAim(spec, shot, aim) {
  if (spec.goal !== 'zone') return null;
  const rightShot = spec.shots.includes(shot), rightPlace = inArea(spec.area, aim);
  if (rightShot && rightPlace) return { solved: true, text: spec.lesson };
  const text = rightShot ? 'Right shot, wrong place.' : rightPlace ? 'Good target, but a different shot suits it better.' : 'Think again about the shot and the target.';
  return { solved: false, text };
}

/** Answers a 'stand' puzzle: you run to the spot, then hear from the coach. */
export function standAt(p, spot) {
  if (p.played) return;
  const { solution, radius, lesson } = p.spec, dx = spot.x - solution.spot.x, dz = spot.z - solution.spot.z;
  p.played = true;
  p.spot = { x: spot.x, z: spot.z };
  const wrong = Math.abs(dz) > Math.abs(dx) ? (dz < 0 ? 'Too close to the net.' : 'Too deep.') : 'Too far to one side.';
  p.answer = Math.hypot(dx, dz) <= radius ? { solved: true, text: lesson } : { solved: false, text: `${wrong} The ring shows the spot.` };
}

const RUN = 5;
function runToSpot(p) {
  const me = p.match.players[0], dx = p.spot.x - me.x, dz = p.spot.z - me.z, d = Math.hypot(dx, dz);
  if (d <= RUN * TICK) {
    Object.assign(me, { x: p.spot.x, z: p.spot.z, vx: 0, vz: 0 });
    p.result ??= p.answer;
  } else {
    me.vx = (dx / d) * RUN; me.vz = (dz / d) * RUN;
    me.x += me.vx * TICK; me.z += me.vz * TICK;
  }
  return [];
}

function verdict(p, e) {
  if (p.answer) {
    // Let the shot play out as far as the bounce, so you see why.
    const settled = e.type === 'point' || e.type === 'floor' || (e.type === 'hit' && e.player >= 2);
    return settled ? p.answer : null;
  }
  const { goal, lesson } = p.spec, yes = { solved: true, text: lesson }, no = text => ({ solved: false, text });
  if (e.type === 'glass') p.glass = true;
  if (e.type === 'hit' && e.player >= 2) {
    const deep = Math.abs(e.z) > 6.5;
    if (goal === 'deep' && deep && e.y < 2) return yes;
    if (deep) return no(p.glass ? 'They let it come off the glass and had plenty of time.' : 'They were already back there waiting for it.');
    return no(p.match.rally.hits && e.y > 1.8 ? 'Too low over their heads. They cut it off in the air.' : 'They reached it in front of the net. Look for more space.');
  }
  if (e.type !== 'point') return null;
  if (e.winner !== 0) return no(e.reason === 'Into the net' ? 'That went into the net.' : 'That missed the court.');
  if (goal === 'out') return e.reason === 'Out of the court!' ? yes : no('You won the point, but it stayed in the court. Make it kick higher.');
  return yes;
}

/** Advances one tick once a shot has been played. Keeps running after the verdict so the point plays out. */
export function stepPuzzle(p) {
  if (!p.played) return [];
  p.ticks++;
  if (p.spec.goal === 'stand') return runToSpot(p);
  const events = stepMatch(p.match, [0, 1, 2, 3].map(i => aiInput(p.match, i, i < 2 ? 'normal' : 'hard')));
  for (const e of events) p.result ??= verdict(p, e);
  if (p.ticks > 600) p.result ??= { solved: false, text: 'The point got away. Try something more decisive.' };
  return events;
}

/** Adds a puzzle to the saved list of solved ones, tolerating damaged storage. */
export function solve(saved, id) {
  let list = [];
  try { list = JSON.parse(saved); } catch { /* start again */ }
  const ids = new Set(Array.isArray(list) ? list : []);
  if (id) ids.add(id);
  return PUZZLES.map(p => p.id).filter(x => ids.has(x));
}
