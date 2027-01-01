// Padel rules as a small referee. Team 0 (players 0, 1) plays z > 0; team 1 (players 2, 3) plays z < 0.
import { COURT } from './physics.js';

const POINTS_TO_WIN = 5;
const SERVE_ORDER = [0, 2, 1, 3];

export const teamOf = player => (player < 2 ? 0 : 1);
export const sideOf = team => (team === 0 ? 1 : -1);
const teamAt = z => (z > 0 ? 0 : 1);

// 'five' = first to five points, 'set' = one tennis-scored set, 'match' = best of three sets.
export const FORMATS = { five: 'First to 5', set: 'One set', match: 'Best of 3 sets' };
const SETS_TO_WIN = { set: 1, match: 2 };

export const newScore = (format = 'five') => ({ format, points: [0, 0], games: [0, 0], sets: [], played: 0, winner: null });

const inTieBreak = s => s.games[0] === 6 && s.games[1] === 6;
const leads = (pair, team, target) => pair[team] >= target && pair[team] - pair[1 - team] >= 2;

/** Adds a point and says the biggest thing it won: 'point', 'game', 'set' or 'match'. */
export function addPoint(s, team) {
  s.points[team]++;
  if (s.format === 'five') {
    if (s.points[team] < POINTS_TO_WIN) return 'point';
    s.winner = team;
    return 'match';
  }
  const tieBreak = inTieBreak(s);
  if (!leads(s.points, team, tieBreak ? 7 : 4)) return 'point';
  s.points = [0, 0];
  s.games[team]++;
  s.played++;
  if (!tieBreak && !leads(s.games, team, 6)) return 'game';
  s.sets.push(s.games);
  s.games = [0, 0];
  if (s.sets.filter(g => g[team] > g[1 - team]).length < SETS_TO_WIN[s.format]) return 'set';
  s.winner = team;
  return 'match';
}

/** Scoreboard text for each team. */
export function scoreLabels(s) {
  return [0, 1].map(t => {
    const mine = s.points[t], theirs = s.points[1 - t];
    let points = String(mine);
    if (s.format !== 'five' && !inTieBreak(s)) {
      points = mine >= 3 && theirs >= 3 ? (mine > theirs ? 'Ad' : '40') : ['0', '15', '30', '40'][mine];
    }
    return { points, games: s.games[t], sets: s.sets.map(g => g[t]) };
  });
}

/** Who serves the next point, and from which side. */
export function serveInfo(s) {
  const n = s.points[0] + s.points[1], odd = n % 2;
  const turn = s.format === 'five' ? Math.floor(n / 2) : s.played + (inTieBreak(s) ? Math.floor((n + 1) / 2) : 0);
  const server = SERVE_ORDER[turn % 4];
  return { server, side: sideOf(teamOf(server)) * (odd ? -1 : 1), odd };
}
export const serverOf = total => SERVE_ORDER[Math.floor(total / 2) % 4];
/** Sign of x the server stands on: right-hand side first, then left. */
export const serveSide = total => sideOf(teamOf(serverOf(total))) * (total % 2 ? -1 : 1);

export const newRally = (server, side) => ({ server, side, serving: true, lastHit: null, bounces: 0, hits: 0 });

export function onHit(rally, player) {
  rally.serving = rally.hits === 0;
  rally.lastHit = teamOf(player);
  rally.bounces = 0;
  rally.hits++;
}

export function canReturn(rally, player, receiver) {
  if (rally.lastHit === null || teamOf(player) === rally.lastHit) return false;
  return !rally.serving || (player === receiver && rally.bounces === 1);
}

/** Feeds one ball contact to the referee: null, { fault } or { winner, reason }. */
export function onBallEvent(rally, event) {
  const hitter = rally.lastHit, other = 1 - hitter;
  const ownSide = teamAt(event.z) === hitter;
  const lose = reason => (rally.serving ? { fault: true } : { winner: other, reason });
  const win = reason => ({ winner: hitter, reason });

  if (event.type === 'floor') {
    if (rally.bounces > 0) return win(ownSide ? 'Came back over the net' : 'Double bounce');
    if (ownSide) return lose('Into the net');
    if (rally.serving && (Math.abs(event.z) > COURT.serviceLine || event.x * rally.side > 0)) return lose();
    rally.bounces = 1;
    return null;
  }
  if (event.type === 'out') return rally.bounces ? win('Out of the court!') : lose('Out');
  if (event.type === 'net' || rally.bounces > 0) {
    return rally.serving && event.type === 'mesh' ? { fault: true } : null;
  }
  if (ownSide && event.type === 'glass' && !rally.serving) return null;
  return lose(ownSide ? 'Own fence' : 'Long');
}
