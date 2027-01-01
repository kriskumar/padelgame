// Computer players. They produce the same inputs a human would, from the same state.
import { stepBall } from './physics.js';
import { onBallEvent, teamOf, sideOf } from './rules.js';
import { hitDistance, REACH, TICK } from './match.js';

const RUN = 5;
const FLAT_FOOTED_TICKS = 40;
// reaction in ticks; pace: lower = easier to beat with a hard shot; timing: higher = sloppier; legs: share of top speed
const LEVELS = {
  easy: { reaction: 24, pace: 16, timing: 1.15, legs: 0.66 },
  normal: { reaction: 16, pace: 30, timing: 1, legs: 0.8 },
  hard: { reaction: 9, pace: 70, timing: 0.72, legs: 0.97 },
};
const LOOKAHEAD = 2.8;
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// Repeatable pseudo-random number tied to this exchange, so a decision holds until the ball is hit.
function dice(m, id, salt) {
  const points = m.score.points[0] * 7 + m.score.points[1] + m.score.played * 61;
  let h = Math.imul(m.rally.hits + 1, 374761393) ^ Math.imul(id + 1, 668265263) ^ Math.imul(salt + points * 31 + 1, 2147483647) ^ Math.imul(m.faults + 3, 1274126177) ^ m.seed;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Follows the ball ahead and picks who on `team` should play it, where and when. */
export function planTeam(m, team) {
  if (m.phase !== 'rally' || m.rally.lastHit === team) return null;
  const ball = { ...m.ball }, rally = { ...m.rally }, s = sideOf(team);
  const ids = (team === 0 ? [0, 1] : [2, 3]).filter(id => !rally.serving || id === m.receiver);
  let best = null;
  for (let t = 0; t < LOOKAHEAD; t += TICK) {
    let dead = false;
    for (let i = 0; i < 2 && !dead; i++) {
      for (const e of stepBall(ball, TICK / 2)) if (onBallEvent(rally, e)) { dead = true; break; }
    }
    if (dead || ball.out) break;
    if (ball.z * s < 0.3 || ball.y > 2.6 || ball.y < 0.25 || (rally.serving && rally.bounces === 0)) continue;
    for (const id of ids) {
      const p = m.players[id];
      const late = Math.max(0, (Math.hypot(ball.x - p.x, ball.z - p.z) - 0.7) / RUN - t);
      const volley = rally.bounces === 0 && ball.z * s > 4.5 ? 0.6 : 0;
      const cost = late * 12 + Math.abs(ball.y - 1.1) * 0.6 + t * 0.5 + volley + Math.hypot(ball.x - p.x, ball.z - p.z) * 0.15;
      if (!best || cost < best.cost) best = { player: id, x: ball.x, y: ball.y, z: ball.z, t, cost };
    }
  }
  return best;
}

function chooseShot(m, id, plan) {
  const team = teamOf(id), s = sideOf(team), b = m.ball;
  const foes = team === 0 ? [m.players[2], m.players[3]] : [m.players[0], m.players[1]];
  const roll = dice(m, id, 1), depth = plan.z * s;
  let shot = 'drive', z = 7;
  if (plan.y > 1.75 && depth < 6.5) { shot = roll < 0.55 ? 'smash' : 'vibora'; z = 6.5; }
  else if (foes.every(f => Math.abs(f.z) < 4.5) && roll < 0.5) { shot = 'lob'; z = 8.3; }
  else if (foes.every(f => Math.abs(f.z) > 6) && depth < 4 && roll < 0.25) { shot = 'drop'; z = 2; }
  else if (roll > 0.75) shot = 'slice';
  // Of a few spots across the court, take the one furthest from both opponents.
  let x = 0, gap = -1;
  for (const cand of [-3.6, -1.5, 0, 1.5, 3.6]) {
    const g = Math.min(...foes.map(f => Math.abs(f.x - cand))) + dice(m, id, 10 + cand) * 2;
    if (g > gap) { gap = g; x = cand; }
  }
  if (shot === 'smash' && b.y < 1.6) shot = 'drive';
  return { shot, aim: { x, z: -s * z } };
}

const towards = (p, x, z, legs) => {
  const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
  const k = d < 0.08 ? 0 : legs * Math.min(1, d / 0.5) / d;
  return { mx: dx * k, mz: dz * k };
};

/** AI on a team with a human plays normally; the chosen level is for all-AI teams. */
export function aiLevel(slots, id, level) {
  const first = teamOf(id) * 2;
  return slots[first] || slots[first + 1] ? 'normal' : level;
}

export function aiInput(m, id, level = 'normal') {
  const skill = LEVELS[level];
  const p = m.players[id], team = teamOf(id), s = sideOf(team);
  const input = { mx: 0, mz: 0, shot: null, aim: null };

  if (m.phase === 'serve') {
    if (id !== m.server) return input;
    // Settle first, then hold for roughly the right time.
    p.wait = p.shot ? p.wait : (p.wait ?? 0) + 1;
    const hold = 0.6 + (dice(m, id, 2) - 0.5) * 0.5;
    if (p.wait > 50 && p.charge < hold) input.shot = 'drive';
    else if (p.shot) p.wait = 0;
    input.aim = { x: -m.rally.side * (1.4 + dice(m, id, 3) * 2.4), z: -s * 5 };
    return input;
  }
  if (m.phase !== 'rally') return input;

  const wrongFooted = dice(m, id, 5) < clamp(((m.rally.pace ?? 0) - 7) / skill.pace, 0.08, 0.6);
  const reaction = skill.reaction + (wrongFooted ? FLAT_FOOTED_TICKS : 0);
  if (m.rally.lastHit !== team && m.tick - m.rally.hitTick < reaction) return input;

  const plan = planTeam(m, team);
  if (plan?.player === id) {
    Object.assign(input, towards(p, plan.x - s * 0.5 * (plan.x > p.x ? s : -s), plan.z + s * 0.3, skill.legs));
    const d = hitDistance(p, m.ball);
    const { shot, aim } = chooseShot(m, id, plan);
    input.aim = aim;
    const sloppy = skill.timing + dice(m, id, 4) * 0.7;
    const now = plan.t <= TICK * 2 || (plan.t < 0.15 && d <= sloppy);
    if (plan.t < 0.5 && !(now && p.shot && d <= REACH)) input.shot = shot;
    return input;
  }
  // Off the ball: hold your half, up at the net when attacking, back when defending.
  const mate = m.players[id ^ 1];
  const half = Math.abs(p.x - mate.x) > 0.6 ? Math.sign(p.x - mate.x) : id % 2 ? -1 : 1;
  const attacking = m.rally.lastHit === team ? !(m.ball.y > 3 && m.ball.vz * s > 0) : Math.abs(plan?.z ?? 9) < 5;
  const shade = clamp(m.ball.x * 0.25, -0.8, 0.8);
  return Object.assign(input, towards(p, half * 2.3 + shade, s * (attacking ? 3.2 : 7), skill.legs));
}
