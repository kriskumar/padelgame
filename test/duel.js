import { aiInput } from '../src/ai.js';
import { newMatch, stepMatch } from '../src/match.js';

// Team 0 always plays at normal; returns the points each side won.
export function duel(level) {
  const pts = [0, 0];
  for (let seed = 1; seed <= 14; seed++) {
    const m = newMatch(seed * 31);
    while (m.phase !== 'over' && m.tick < 18000) stepMatch(m, [0, 1, 2, 3].map(i => aiInput(m, i, i < 2 ? 'normal' : level)));
    pts[0] += m.score.points[0]; pts[1] += m.score.points[1];
  }
  return pts[1] / (pts[0] + pts[1]);
}
