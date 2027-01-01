// The match simulation. State is plain JSON; the same seed and inputs always give the same match.
import { COURT, createBall, stepBall, solveShot } from './physics.js';
import { newRally, onHit, onBallEvent, canReturn, newScore, addPoint, serveInfo, teamOf, sideOf } from './rules.js';

export const TICK = 1 / 60;
export const IDLE = Object.freeze({ mx: 0, mz: 0, shot: null, aim: null });
export const REACH = 1.7;
const MAX_REACH_HEIGHT = 2.9;
const RUN_SPEED = 5.5, CHARGE_SPEED = 3.8, ACCEL = 24;
const SWING_TICKS = 14, FAULT_TICKS = 90, POINT_TICKS = 150;

// speed m/s, depth = metres past the net, top/side spin rad/s, clearance = metres above the net
export const SHOTS = {
  drive: { speed: 18, depth: 7.5, top: 90, side: 0, clearance: 0.3 },
  lob: { speed: 10, depth: 8.4, top: 0, side: 0, clearance: 3 },
  slice: { speed: 14, depth: 7.5, top: -110, side: 0, clearance: 0.3 },
  vibora: { speed: 20, depth: 7, top: 30, side: 160, clearance: 0.12 },
  bandeja: { speed: 15, depth: 7.8, top: -60, side: 70, clearance: 0.35 },
  smash: { speed: 32, depth: 6.5, top: 40, side: 0, clearance: 0.08 },
  drop: { speed: 8, depth: 2, top: -90, side: 0, clearance: 0.2 },
};
const QUALITY = {
  perfect: { scatter: 0, pace: 1, wild: 0 },
  good: { scatter: 0.6, pace: 0.92, wild: 0.05 },
  scuffed: { scatter: 1.5, pace: 0.75, wild: 0.33 },
};

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const finite = v => (Number.isFinite(v) ? v : 0);

export function cleanInput(raw) {
  if (!raw || typeof raw !== 'object') return { ...IDLE };
  const { aim } = raw;
  return {
    mx: clamp(finite(raw.mx), -1, 1),
    mz: clamp(finite(raw.mz), -1, 1),
    shot: typeof raw.shot === 'string' && Object.hasOwn(SHOTS, raw.shot) ? raw.shot : null,
    aim: aim && Number.isFinite(aim.x) && Number.isFinite(aim.z)
      ? { x: clamp(aim.x, -4.5, 4.5), z: clamp(aim.z, -9, 9) } : null,
  };
}

function random(m) {
  m.seed = (m.seed + 0x6d2b79f5) | 0;
  let t = Math.imul(m.seed ^ (m.seed >>> 15), 1 | m.seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function newMatch(seed = 1, format = 'five') {
  const m = {
    tick: 0, seed, score: newScore(format), faults: 0, timer: 0, phase: 'serve',
    players: [0, 1, 2, 3].map(() => ({ x: 0, z: 0, vx: 0, vz: 0, shot: null, charge: 0, swing: null, blocked: false })),
  };
  setUpServe(m);
  return m;
}

function setUpServe(m) {
  const { server, side, odd } = serveInfo(m.score);
  m.server = server;
  const team = teamOf(m.server), s = sideOf(team);
  const receivers = team === 0 ? 2 : 0;
  m.receiver = receivers + odd;
  m.rally = newRally(m.server, side);
  m.phase = 'serve';
  const place = (id, x, z) => {
    const p = m.players[id];
    Object.assign(p, { x, z, vx: 0, vz: 0, blocked: p.blocked || !!p.shot, shot: null, charge: 0, swing: null });
  };
  place(m.server, side * 2.5, s * 7.6);
  place(m.server ^ 1, side * -2.2, s * 3);
  place(m.receiver, side * -2.5, s * -7.8);
  place(m.receiver ^ 1, side * 2.2, s * -6.3);
  holdBall(m);
}

function holdBall(m) {
  const p = m.players[m.server];
  const s = sideOf(teamOf(m.server));
  m.ball = createBall({ x: p.x + s * 0.45, y: 0.85, z: p.z - s * 0.3 });
}

/** How far the ball is from a comfortable contact point. */
export const hitDistance = (p, b) => Math.hypot(b.x - p.x, b.z - p.z, 0.5 * (b.y - 1));
export const hitQuality = d => (d <= 0.85 ? 'perfect' : d <= 1.3 ? 'good' : 'scuffed');
/** Serve timing: hold for about 0.6 s. */
export const serveQuality = charge => {
  const off = Math.abs(charge - 0.6);
  return off <= 0.1 ? 'perfect' : off <= 0.28 ? 'good' : 'scuffed';
};

function launch(m, id, shotName, quality, input, events) {
  const s = sideOf(teamOf(id)), b = m.ball, serving = m.phase === 'serve';
  let name = shotName;
  if (serving && name !== 'slice') name = 'drive';
  if ((name === 'smash' || name === 'vibora') && b.y < 1.6) name = 'drive';
  if (name === 'bandeja' && b.y < 1.6) name = 'slice';
  const shot = SHOTS[name], { scatter, pace, wild } = QUALITY[quality];
  let x, depth, speed = shot.speed;
  if (serving) {
    const centre = -m.rally.side * 2.6;
    x = input.aim ? clamp(input.aim.x, centre - 1.8, centre + 1.8) : centre + input.mx * 1.8;
    depth = 5.2;
    speed = 15;
  } else {
    x = input.aim ? input.aim.x : input.mx * 3.8;
    depth = input.aim ? Math.abs(input.aim.z) : shot.depth;
    depth = name === 'drop' ? clamp(depth, 1.5, 3) : clamp(depth, 2.5, 8.8);
  }
  x += (random(m) - 0.5) * 2 * scatter;
  depth += (random(m) - 0.5) * 2 * scatter;
  const spin = { x: -s * shot.top, y: shot.side * (x > b.x ? 1 : -1), z: 0 };
  const { vel } = solveShot(b, { x, z: -s * depth }, speed * pace, spin, shot.clearance);
  // Mistimed contact: the racket face is off, so height and pace are too.
  const pop = 1 + (random(m) - 0.5) * 2 * wild;
  vel.x *= pop; vel.z *= pop;
  vel.y += (random(m) - 0.5) * 2 * wild * 9;
  m.ball = createBall(b, vel, spin);
  onHit(m.rally, id);
  m.rally.hitTick = m.tick;
  m.rally.pace = Math.hypot(vel.x, vel.y, vel.z);
  m.phase = 'rally';
  m.players[id].swing = null;
  events.push({ type: 'hit', player: id, shot: name, quality, speed: Math.hypot(vel.x, vel.y, vel.z) * 3.6, x: b.x, y: b.y, z: b.z });
}

export function movePlayer(m, id, input) {
  const p = m.players[id];
  const locked = m.phase === 'serve' && id === m.server;
  const len = Math.max(1, Math.hypot(input.mx, input.mz));
  const top = p.shot ? CHARGE_SPEED : RUN_SPEED;
  const tx = locked ? 0 : (input.mx / len) * top, tz = locked ? 0 : (input.mz / len) * top;
  const dvx = tx - p.vx, dvz = tz - p.vz;
  const k = Math.min(1, (ACCEL * TICK) / (Math.hypot(dvx, dvz) || 1));
  p.vx += dvx * k; p.vz += dvz * k;
  const s = sideOf(teamOf(id));
  p.x = clamp(p.x + p.vx * TICK, -COURT.halfWidth + 0.35, COURT.halfWidth - 0.35);
  p.z = s * clamp(s * (p.z + p.vz * TICK), 0.5, COURT.halfLength - 0.35);
}

function swingPlayer(m, id, input, events) {
  const p = m.players[id];
  if (p.blocked) { p.blocked = !!input.shot; return; }
  if (input.shot) {
    if (!p.shot) p.charge = 0;
    p.shot = input.shot;
    p.charge += TICK;
  } else if (p.shot) {
    const shot = p.shot;
    p.shot = null;
    if (m.phase === 'serve') {
      if (id === m.server) launch(m, id, shot, serveQuality(p.charge), input, events);
      return;
    }
    p.swing = { shot, ticks: SWING_TICKS, input };
  }
  if (!p.swing) return;
  const d = hitDistance(p, m.ball);
  if (m.phase === 'rally' && d <= REACH && m.ball.y <= MAX_REACH_HEIGHT && !m.ball.out && canReturn(m.rally, id, m.receiver)) {
    launch(m, id, p.swing.shot, hitQuality(d), p.swing.input, events);
  } else if (--p.swing.ticks <= 0) p.swing = null;
}

function endPoint(m, result, events) {
  if (result.fault && m.faults === 0) {
    m.faults = 1; m.phase = 'fault'; m.timer = FAULT_TICKS;
    events.push({ type: 'fault' });
    return;
  }
  const winner = result.fault ? 1 - m.rally.lastHit : result.winner;
  m.faults = 0;
  const won = addPoint(m.score, winner);
  events.push({ type: 'point', winner, won, reason: result.fault ? 'Double fault' : result.reason });
  m.phase = m.score.winner === null ? 'point' : 'over';
  m.timer = POINT_TICKS;
}

/** Advances one tick. `inputs` has one entry per player. Returns what happened, for sound and HUD. */
export function stepMatch(m, inputs) {
  const events = [];
  m.tick++;
  for (let id = 0; id < 4; id++) movePlayer(m, id, inputs[id]);
  for (let id = 0; id < 4; id++) swingPlayer(m, id, inputs[id], events);
  if (m.phase === 'serve') { holdBall(m); return events; }
  for (let i = 0; i < 2; i++) {
    for (const e of stepBall(m.ball, TICK / 2)) {
      events.push(e);
      const result = m.phase === 'rally' && onBallEvent(m.rally, e);
      if (result) endPoint(m, result, events);
    }
  }
  if ((m.phase === 'fault' || m.phase === 'point') && --m.timer <= 0) setUpServe(m);
  return events;
}
