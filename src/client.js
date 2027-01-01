// Client logic without any DOM or WebGL: controls, cues and smoothing.
import { stepBall } from './physics.js';
import { canReturn, teamOf } from './rules.js';
import { hitDistance, hitQuality, REACH, TICK } from './match.js';
import { planTeam } from './ai.js';
import { predict, roomFromUrl } from './net.js';

/** Which menu tab to open first. Invited friends need the Join button. */
export const startTab = url => (roomFromUrl(url) ? 'playTab' : 'puzzleTab');

const SHOT_KEYS = { KeyJ: 'drive', KeyK: 'lob', KeyL: 'slice', KeyI: 'vibora', Space: 'smash', KeyU: 'drop', KeyO: 'bandeja' };
const SHOT_BUTTONS = ['drive', 'slice', 'lob'];

const STICK_RADIUS = 55, DEAD_ZONE = 7;
/** Thumb stick: how far the thumb has moved from where it landed, as -1..1. */
export function stickVector(start, now) {
  const dx = now.x - start.x, dy = now.y - start.y, d = Math.hypot(dx, dy);
  if (d < DEAD_ZONE) return { right: 0, back: 0 };
  const k = Math.min(1, d / STICK_RADIUS) / d;
  return { right: dx * k, back: dy * k };
}

const TILT_FULL = 20, TILT_DEAD = 4, RAD = Math.PI / 180;
/** How a phone is held, in degrees on the screen as it is turned now. roll: right edge down. pitch: 0 flat, 90 upright. */
export function tiltAngles({ beta, gamma }, screenAngle) {
  const b = beta * RAD, g = gamma * RAD, a = screenAngle * RAD;
  const x = -Math.cos(b) * Math.sin(g), y = Math.sin(b), z = Math.cos(b) * Math.cos(g); // straight up, as the phone sees it
  const right = x * Math.cos(a) - y * Math.sin(a), top = x * Math.sin(a) + y * Math.cos(a);
  return { roll: -Math.asin(Math.max(-1, Math.min(1, right))) / RAD, pitch: Math.atan2(top, z) / RAD };
}
/** Lean from the resting hold, as -1..1 like the thumb stick. */
export function tiltVector(rest, now) {
  const dx = now.roll - rest.roll, dy = (now.pitch - rest.pitch + 540) % 360 - 180, d = Math.hypot(dx, dy);
  if (d < TILT_DEAD) return { right: 0, back: 0 };
  const k = Math.min(1, d / TILT_FULL) / d;
  return { right: dx * k, back: dy * k };
}

/** side is +1 for the near team and -1 for the far team, whose camera is turned around. */
export function readInput(keys, mouse, side, touch = null) {
  const down = (...codes) => (codes.some(c => keys.has(c)) ? 1 : 0);
  const right = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft') + (touch?.right ?? 0);
  const back = down('KeyS', 'ArrowDown') - down('KeyW', 'ArrowUp') + (touch?.back ?? 0);
  const key = Object.keys(SHOT_KEYS).find(k => keys.has(k));
  const aim = mouse?.aim && mouse.aim.z * side < 0 ? mouse.aim : null;
  return {
    mx: right * side || 0, mz: back * side || 0,
    shot: SHOT_KEYS[key] ?? touch?.shot ?? SHOT_BUTTONS[mouse?.button] ?? null, aim,
  };
}

/** Which feedback sound an event deserves for the player in `slot`, if any. */
export function cueSound(e, slot, server) {
  if (e.type === 'hit' && e.player === slot) return { perfect: 'perfect', scuffed: 'mistake' }[e.quality] ?? null;
  if (e.type === 'fault' && server === slot) return 'mistake';
  if (e.type !== 'point') return null;
  const mine = e.winner === teamOf(slot);
  if (e.won === 'match') return mine ? 'won' : 'lost';
  return !mine ? 'mistake' : e.won === 'point' ? 'point' : 'game';
}

export function cueFor(m, slot) {
  if (m.phase === 'serve') {
    if (m.server === slot) return 'Hold J or click to serve, release in the green';
    return m.receiver === slot ? 'You receive' : '';
  }
  const plan = planTeam(m, teamOf(slot));
  return !plan ? '' : plan.player === slot ? 'Your ball' : "Partner's ball";
}

export function landingSpot(ball) {
  const b = { ...ball };
  for (let t = 0; t < 4; t += TICK / 2) {
    if (stepBall(b, TICK / 2).some(e => e.type === 'floor')) return { x: b.x, z: b.z };
  }
  return null;
}

/** Shot quality if you released right now, or null when the ball is not yours to hit. */
export function timing(m, slot) {
  if (m.phase !== 'rally' || !canReturn(m.rally, slot, m.receiver)) return null;
  const d = hitDistance(m.players[slot], m.ball);
  return d <= REACH ? hitQuality(d) : null;
}

const FADE = 0.85;

/** What a guest sees: the latest snapshot run forward, with corrections blended in. */
export class GuestView {
  view = null;
  offset = { x: 0, y: 0, z: 0 };
  ball = null;
  update(state, slot, pending) {
    const next = predict(state, slot, pending), old = this.view;
    if (old) {
      const expected = { ...this.ball };
      if (old.phase !== 'serve') { stepBall(expected, TICK / 2); stepBall(expected, TICK / 2); }
      for (const k of ['x', 'y', 'z']) this.offset[k] += expected[k] - next.ball[k];
      if (Math.hypot(this.offset.x, this.offset.y, this.offset.z) > 4) this.offset = { x: 0, y: 0, z: 0 };
      next.players.forEach((p, i) => {
        const q = old.players[i];
        if (i === slot || Math.hypot(p.x - q.x, p.z - q.z) > 2) return;
        p.x = q.x + (p.x - q.x) * 0.35; p.z = q.z + (p.z - q.z) * 0.35;
      });
    }
    this.ball = { ...next.ball };
    for (const k of ['x', 'y', 'z']) { this.offset[k] *= FADE; next.ball[k] += this.offset[k]; }
    this.view = next;
  }
}
